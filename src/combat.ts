/**
 * Fighting in the Realms of the Fifth System system, as the SRD's rules give it:
 *
 * - An attack roll is a d20 plus the attack's bonus against the target's Armor Class; with
 *   Disadvantage, the lower of two d20s. A 20 on the die always hits, a Critical Hit, and a 1 always
 *   misses. A hit on one Unconscious from within 5 feet is a Critical Hit.
 * - Damage is the attack's dice plus what is added, at least 0; a Critical Hit rolls the dice twice.
 *   Damage taken from anything is weighed one way (`takeDamage`), each type's total by itself: what
 *   reduces it first (the Resistance cantrip's die), then immune to the type, none; else resistant,
 *   half, rounded down, and then vulnerable, double ("Order of Application").
 * - At 0 Hit Points a monster dies. A player's character falls Unconscious, unless the damage left
 *   over is at least its Hit Point maximum, which kills it outright. Damage to a character at 0, once
 *   its Temporary Hit Points are spent, is a failed death save, two for a Critical Hit, and kills it if
 *   it is at least its Hit Point maximum.
 * - A character at 0 that is not stable makes a death saving throw as its turn starts: 10 or more
 *   succeeds; a 1 is two failures; a 20 brings it back with 1 Hit Point. Three successes and it is
 *   Stable; three failures and it dies. Stable, or regaining Hit Points, its counts start again. It is
 *   a saving throw, so Bless's and Bane's dice and a Halfling's Luck count.
 * - Conditions (conditions.ts) fail saving throws, make them at Disadvantage, make hits from within 5
 *   feet Critical Hits, and resist all damage, as each says.
 * - Damage taken while concentrating, from anything, calls for a Constitution saving throw against 10
 *   or half the damage, up to 30, to keep it; down or dead, concentration ends.
 * - Exhaustion takes 2 a level off its attack rolls, saving throws and death saves (checks.ts).
 * - An Unarmed Strike hits for 1 plus the Strength modifier, Bludgeoning, at the Strength modifier
 *   plus the Proficiency Bonus.
 */
import type { FighterStatus } from '@crit-fumble/core-engine/types/actions'
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import type { TokenBar } from '@crit-fumble/core-engine/types/creation'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import { againFormula, armorDisadvantage, d20, edgeText, exhaustionPenalty, NO_EDGE, rerollOne, signed, test, type Edge } from './checks.ts'
import { criticalWithin5, failsSave, resistsAll, saveDisadvantages, type ConditionId } from './conditions.ts'
import { chooses } from './prompts.ts'
import { heroicReroll, relentless, speciesSaveEdge } from './species.ts'
import { inspiration, rageResists, raging } from './features.ts'
import { martialArtsNow } from './gear.ts'
import { interruptRest } from './rests.ts'
import type { Ability } from './types/sources.ts'
import type { Attack, Effect, State } from './state.ts'

const DEATH_SAVE_DC = 10
const CONCENTRATION_LEAST_DC = 10
const CONCENTRATION_MOST_DC = 30
const DEATH_SAVES_TO_END = 3
const D20 = 20


/** The Unarmed Strike everyone may make. */
export function unarmedStrike(state: State): Attack {
  // Martial Arts: its Dexterity if better, and its Martial Arts die in place of the 1.
  if (martialArtsNow(state)) {
    const mod = Math.max(state.strength, state.dexterity)
    return {
      id: 'unarmed-strike', name: 'Unarmed Strike', bonus: mod + state.proficiencyBonus, reach: 5,
      damage: [{ dice: state.columns?.['Martial Arts'] ?? '1d6', flat: mod, type: 'Bludgeoning' }],
      weapon: { ability: mod === state.strength ? 'Strength' : 'Dexterity', mod, finesseOrRanged: false, mastery: null },
    }
  }
  return {
    id: 'unarmed-strike', name: 'Unarmed Strike', bonus: state.strength + state.proficiencyBonus, reach: 5,
    damage: [{ dice: null, flat: 1 + state.strength, type: 'Bludgeoning' }],
  }
}

/** Whether it is up, down at 0 Hit Points, or dead. */
export const statusOf = (state: State): FighterStatus => (state.dead ? 'dead' : state.hp.value <= 0 ? 'down' : 'up')

/** The bars its token shows: its Hit Points, and its Armor Class. */
export const barsOf = (state: State): TokenBar[] => [
  { label: 'Hit Points', short: 'HP', kind: 'pool', value: Math.max(0, state.hp.value), max: state.hp.max },
  ...(state.tempHp ? [{ label: 'Temporary Hit Points', short: 'Temp', kind: 'value' as const, value: state.tempHp }] : []),
  { label: 'Armor Class', short: 'AC', kind: 'value', value: state.ac },
]

/** Damage of a type as it is taken: none for an immunity; else half for a resistance, and then double for a vulnerability. */
function resisted(target: State, dealt: number, type: string): number {
  if (target.immunities.includes(type)) return 0
  const halved = target.resistances.includes(type) || resistsAll(target) || rageResists(target, type) ? Math.floor(dealt / 2) : dealt
  return target.vulnerabilities.includes(type) ? halved * 2 : halved
}

/** The damage a hit deals, each part rolled (twice the dice for a Critical Hit): each part's amount and type, and the roll. */
function damageOf(attack: Attack, critical: boolean, rng: Rng, savage = false): { parts: Dealt[]; types: string[]; roll: RollView } {
  const faces: number[] = []
  const formula: string[] = []
  const parts: Dealt[] = []
  for (const [index, part] of attack.damage.entries()) {
    const roll = () => rollKnown(part.dice ? `${part.dice}${signed(part.flat)}` : String(part.flat), rng, { critical })
    const first = roll()
    const second = savage && index === 0 && part.dice ? roll() : null
    const rolled = second && second.total > first.total ? second : first
    faces.push(...first.faces, ...(second?.faces ?? []))
    formula.push(second ? `${rolled.formula} (better of two)` : rolled.formula)
    parts.push({ amount: Math.max(0, rolled.total), type: part.type })
  }
  const types = [...new Set(attack.damage.map(part => part.type))]
  return { parts, types, roll: { label: `${attack.name} damage`, formula: formula.join(' + '), faces, total: 0 } }
}

/** The dice spells add to, or take from, a creature's attack rolls and saving throws (Bless, Bane), every one of them, as one formula. */
const d20Die = (state: State): string | undefined => {
  const dice = state.effects.flatMap(effect => effect.d20 ?? [])
  return dice.length ? dice.map((die, index) => (index === 0 || die.startsWith('-') ? die : `+${die}`)).join('') : undefined
}

/** Damage of a type dealt to one. */
type Dealt = { amount: number; type: string }

/** What damage taken came to: how much, after its defenses; what followed, each in words to follow its name; and the rolls it took. */
export type Taken = { taken: number; after: string[]; rolls: RollView[] }

/**
 * Takes damage, as the rules weigh it ("Order of Application"): each type's total by itself, the Resistance cantrip's die off
 * it first, then its immunity, Resistance and Vulnerability; then what that comes to (falling, dying) and a Concentration save.
 */
export function takeDamage(state: State, dealt: readonly Dealt[], rng: Rng, critical = false): Taken {
  const byType = new Map<string, number>()
  for (const { amount, type } of dealt) byType.set(type, (byType.get(type) ?? 0) + Math.max(0, amount))
  const rolls: RollView[] = []
  // Resistance, the cantrip: its die off the first type's damage, before Resistance.
  const reduce = state.effects.find(effect => effect.reduce)?.reduce
  const [first] = [...byType].find(([, amount]) => amount > 0) ?? []
  if (reduce && first !== undefined) {
    const cut = rollKnown(reduce, rng)
    rolls.push({ label: 'Resistance', ...cut })
    byType.set(first, Math.max(0, byType.get(first)! - cut.total))
  }
  const taken = [...byType].reduce((sum, [type, amount]) => sum + resisted(state, amount, type), 0)
  const after = [harm(state, taken, critical)]
  const held = concentrationAfter(state, taken, rng)
  after.push(held?.text ?? '')
  rolls.push(...(held?.rolls ?? []))
  // Sleep ends as it is hurt; Hideous Laughter calls its saving throw again, at Advantage.
  for (const effect of taken > 0 && statusOf(state) !== 'dead' ? [...state.effects] : []) {
    if (effect.onDamage === 'ends') {
      state.effects = state.effects.filter(each => each !== effect)
      after.push(`is roused from ${effect.name}`)
    } else if (effect.onDamage === 'save' && effect.repeatSave) {
      for (const line of saveAgain(state, effect, rng, { advantage: ['damage'], disadvantage: [] })) {
        after.push(line.text.replace(/\.$/, ''))
        rolls.push(...(line.rolls ?? []))
      }
    }
  }
  return { taken, after: after.filter(Boolean), rolls }
}

/** What followed damage taken, as sentences that begin with the one hurt's name. */
export const followed = (name: string, { after }: Taken): string[] => after.map(more => `${name} ${more}.`)

/** Takes damage as it comes, weighed already: what it comes to, in words to follow the one hurt's name ("dies"), or nothing to add. */
export function harm(state: State, amount: number, critical: boolean): string {
  if (state.dead || amount <= 0) return ''
  // Taking any damage interrupts a rest.
  const said = interruptRest(state)
  const stopped = said ? `stops resting: ${said}` : ''
  const after = hurt(state, amount, critical)
  return after && stopped ? `${after}, and ${stopped}` : after || stopped
}

/** Takes damage, as harm does, once a rest is seen to: Temporary Hit Points first, at 0 Hit Points too. */
function hurt(state: State, dealt: number, critical: boolean): string {
  const buffer = Math.min(state.tempHp ?? 0, dealt)
  if (buffer) state.tempHp = (state.tempHp ?? 0) - buffer
  const amount = dealt - buffer
  if (amount <= 0) return ''
  if (state.hp.value <= 0) {
    if (state.monster) return ''
    state.stable = false
    if (amount >= state.hp.max) {
      state.dead = true
      return 'dies'
    }
    state.deathSaves.failures += critical ? 2 : 1
    if (state.deathSaves.failures < DEATH_SAVES_TO_END) return `fails a death save (${state.deathSaves.failures} of 3)`
    state.dead = true
    return 'dies'
  }
  state.hp.value -= amount
  if (state.hp.value > 0) return ''
  const over = -state.hp.value
  state.hp.value = 0
  if (state.monster || over >= state.hp.max) {
    state.dead = true
    return 'dies'
  }
  if (relentless(state)) return 'drops to 1 Hit Point instead, by its Relentless Endurance'
  state.deathSaves = { successes: 0, failures: 0 }
  state.stable = false
  // Unconscious, it is Prone too, and lies there until it stands up.
  state.prone = true
  return 'falls Unconscious'
}

/**
 * One attack roll by a creature on a target so many squares away, with Advantage or Disadvantage as its edge says, against its AC
 * and what its cover adds (cover.ts), and its damage on a hit, which the target takes.
 */
export function attackWith(
  attack: Attack, by: State, target: { name: string; state: State; cover?: { name: string; bonus: number } | null }, squares: number, rng: Rng,
  edge: Edge = NO_EDGE, struck?: { critical: boolean },
): Logged {
  const ac = target.state.ac + (target.cover?.bonus ?? 0)
  const rolled = d20(rng, edge, by)
  let face = rolled.face
  const penalty = exhaustionPenalty(by)
  // Bless's and Bane's die on its attack rolls.
  const blessing = d20Die(by)
  const added = blessing ? rollKnown(blessing, rng) : null
  if (added) rolled.faces.push(...added.faces)
  const plus = added?.total ?? 0
  const written = added ? `${blessing!.startsWith('-') ? '' : '+'}${blessing}` : ''
  let total = face + attack.bonus - penalty + plus
  let formula = `${rolled.formula}${signed(attack.bonus)}${signed(-penalty)}${written}`
  // Heroic Inspiration, held, rolls one d20 of a miss again (the lower of two); the new roll is used.
  const again = face !== D20 && (face === 1 || total < ac) ? heroicReroll(by, rng) : null
  if (again !== null) {
    face = rerollOne(rolled, again)
    total = face + attack.bonus - penalty + plus
    formula = `${againFormula(rolled.formula)}${signed(attack.bonus)}${signed(-penalty)}${written}`
    rolled.faces.push(again)
  }
  // A Bardic Inspiration die held is rolled and added to an attack roll that misses; a 1 misses whatever is added.
  const inspired = face !== 1 && face !== D20 && total < ac ? inspiration(by, rng) : null
  if (inspired) {
    total += inspired.face
    formula += `+1${inspired.die}`
    rolled.faces.push(inspired.face)
  }
  const hits = face === D20 || (face !== 1 && total >= ac)
  // Paralyzed or Unconscious (conditions.ts), a hit from within 5 feet is a Critical Hit.
  const critical = face === D20 || (hits && criticalWithin5(target.state) && squares <= 1)
  if (struck) struck.critical = critical
  const attackRoll: RollView = { label: `${attack.name} attack`, formula, faces: rolled.faces, total, success: hits }
  const behind = target.cover ? ` behind ${target.cover.name}` : ''
  const at = `attacks ${target.name}${behind} with ${attack.name === 'Unarmed Strike' ? 'an Unarmed Strike' : attack.name}${edgeText(edge)}`
  if (!hits) return { text: `${at} and misses.`, rolls: [attackRoll] }
  // Savage Attacker, once a turn: a weapon's damage dice rolled twice, the higher used, as its player chooses.
  const savage = Boolean(attack.weapon && by.features.includes('Savage Attacker') && !by.savageUsed && chooses(by, 'savage'))
  if (savage) by.savageUsed = true
  const { parts, types, roll } = damageOf(attack, critical, rng, savage)
  const took = takeDamage(target.state, parts, rng, critical)
  const hit = `${at}${critical ? ', a Critical Hit,' : ''} and hits for ${took.taken} ${types.join(' and ')} damage.`
  return { text: [hit, ...followed(target.name, took)].join(' '), rolls: [attackRoll, { ...roll, total: took.taken }, ...took.rolls] }
}

/**
 * Concentration after damage taken: down or dead, it ends; else a Constitution saving throw against 10 or half the damage,
 * whichever is higher, up to 30, or it ends. What came of it, in words to follow its name, and the roll; null for nothing held.
 */
function concentrationAfter(state: State, taken: number, rng: Rng): { text: string; rolls: RollView[] } | null {
  const held = state.effects.find(effect => effect.concentration)
  if (!held || taken <= 0) return null
  const ended = (why: string, rolls: RollView[]): { text: string; rolls: RollView[] } => {
    state.effects = state.effects.filter(effect => effect !== held)
    return { text: `${why} ${held.name}`, rolls }
  }
  if (statusOf(state) !== 'up') return ended('stops concentrating on', [])
  const dc = Math.min(CONCENTRATION_MOST_DC, Math.max(CONCENTRATION_LEAST_DC, Math.floor(taken / 2)))
  // Eldritch Mind: Advantage on the saving throw to keep Concentration.
  const edge = state.features.includes('Eldritch Mind') ? { advantage: ['Eldritch Mind'], disadvantage: [] } : NO_EDGE
  const save = savingThrow(state, 'Constitution', dc, rng, edge)
  return save.success ? { text: `keeps concentrating on ${held.name}`, rolls: save.rolls } : ended('loses concentration on', save.rolls)
}

/**
 * A saving throw against a DC, its rolls for the game log: one whose condition fails it (Unconscious, Paralyzed, Stunned,
 * Petrified: Strength and Dexterity) fails without rolling, and one Restrained makes a Dexterity one at Disadvantage. `bonus`
 * is what is added to it besides (cover, to a Dexterity one: cover.ts).
 */
export function savingThrow(
  on: State, ability: Ability, dc: number, rng: Rng, edge: Edge = NO_EDGE, against?: ConditionId, bonus = 0,
): { success: boolean; rolls: RollView[] } {
  if (failsSave(on, ability)) return { success: false, rolls: [] }
  const hindered = [...saveDisadvantages(on, ability), ...armorDisadvantage(on, ability)]
  // Raging: Advantage on Strength saving throws.
  const rage = [...(ability === 'Strength' && raging(on) ? ['Rage'] : []), ...speciesSaveEdge(on, ability, against)]
  // Bless's and Bane's die on its saving throws.
  const edges = { advantage: [...edge.advantage, ...rage], disadvantage: [...edge.disadvantage, ...hindered] }
  const { success, roll } = test(on, `${ability} save`, on.saves[ability] + bonus, dc, rng, edges, d20Die(on))
  return { success, rolls: [roll] }
}

/**
 * Its saving throw again against an effect on it: made, the effect ends; failed with Sleep's, it sleeps (Unconscious), and
 * saves no more.
 */
export function saveAgain(state: State, effect: Effect, rng: Rng, edge: Edge): Logged[] {
  const { ability, dc, then } = effect.repeatSave!
  const saved = savingThrow(state, ability, dc, rng, edge)
  if (saved.success) {
    state.effects = state.effects.filter(each => each !== effect)
    return [{ text: `makes a ${ability} save, and is free of ${effect.name}.`, rolls: saved.rolls }]
  }
  if (!then) return [{ text: `fails a ${ability} save against ${effect.name}.`, rolls: saved.rolls }]
  effect.conditions = then
  delete effect.repeatSave
  return [{ text: `fails a ${ability} save, and falls Unconscious under ${effect.name}.`, rolls: saved.rolls }]
}

/** One at 0 Hit Points becomes Stable: it makes no more death saves, and their counts start again. */
export function stabilize(state: State): void {
  state.stable = true
  state.deathSaves = { successes: 0, failures: 0 }
}

/** Hit Points regained, up to the most: one at 0 is up again, its death saves gone. Returns how many it regained. */
export function heal(state: State, amount: number): number {
  // Chill Touch: it cannot regain Hit Points.
  if (state.dead || state.effects.some(effect => effect.noHealing)) return 0
  const before = Math.max(0, state.hp.value)
  state.hp.value = Math.min(state.hp.max, before + amount)
  if (before === 0 && state.hp.value > 0) {
    state.deathSaves = { successes: 0, failures: 0 }
    state.stable = false
  }
  return state.hp.value - before
}

/** A character at 0 Hit Points, not Stable, makes its death saving throw as its turn starts: Luck and Bless's die count. */
export function deathSave(state: State, rng: Rng): Logged | null {
  if (state.monster || state.dead || state.stable || state.hp.value > 0) return null
  const { face } = d20(rng, NO_EDGE, state)
  const penalty = exhaustionPenalty(state)
  const blessing = d20Die(state)
  const added = blessing ? rollKnown(blessing, rng) : null
  const total = face - penalty + (added?.total ?? 0)
  const success = total >= DEATH_SAVE_DC
  const formula = `1d20${signed(-penalty)}${added ? `${blessing!.startsWith('-') ? '' : '+'}${blessing}` : ''}`
  const roll: RollView = { label: 'Death save', formula, faces: [face, ...(added?.faces ?? [])], total, dc: DEATH_SAVE_DC, success }
  if (face === D20) {
    state.hp.value = 1
    state.deathSaves = { successes: 0, failures: 0 }
    return { text: 'rolls a 20 on a death save and regains 1 Hit Point.', rolls: [roll] }
  }
  const saves = state.deathSaves
  if (success) saves.successes += 1
  else saves.failures += face === 1 ? 2 : 1
  // A 1 counts as two failures, and the log says so, or a death after one failure reads wrong.
  const two = face === 1 ? 'rolls a 1 on a death save, two failures' : null
  if (saves.failures >= DEATH_SAVES_TO_END) {
    state.dead = true
    return { text: two ? `${two}, and dies.` : 'fails a third death save and dies.', rolls: [roll] }
  }
  if (saves.successes >= DEATH_SAVES_TO_END) {
    stabilize(state)
    return { text: 'succeeds on a third death save and is Stable.', rolls: [roll] }
  }
  const failed = two ? `${two} (${saves.failures} of 3)` : `fails a death save (${saves.failures} of 3)`
  const told = success ? `succeeds on a death save (${saves.successes} of 3)` : failed
  return { text: `${told}.`, rolls: [roll] }
}
