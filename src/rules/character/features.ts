/**
 * The level-1 class features that act in play, in the Realms of the Fifth System system, as the SRD's classes give
 * them; their numbers are the class table's at the character's level (`state.columns`).
 *
 * - Rage (Barbarian, a Bonus Action, its Rages a Long Rest, one back after a Short Rest; not in Heavy
 *   armor): Resistance to Bludgeoning, Piercing and Slashing damage, its Rage Damage on attacks made
 *   with Strength, Advantage on Strength checks and saving throws, and no spells or Concentration. It
 *   lasts to the end of its next turn, kept going by an attack roll on an enemy, a saving throw it
 *   forces, or a Bonus Action; up to 10 minutes, and it ends with Heavy armor or Incapacitated.
 * - Bardic Inspiration (Bard, a Bonus Action, its Charisma modifier a Long Rest, on another within 60
 *   feet): the other holds its die, rolled and added the next time it fails a D20 Test.
 * - Second Wind (Fighter, a Bonus Action, twice a Long Rest, one back after a Short Rest): 1d10 and its
 *   Fighter level in Hit Points.
 * - Martial Arts (Monk, unarmored and with no Shield): an Unarmed Strike as a Bonus Action; its
 *   Unarmed Strike and Monk weapons (Simple Melee, and Martial Melee that are Light) with Dexterity if
 *   better, and its Martial Arts die if bigger (rules/equipment/gear.ts).
 * - Lay On Hands (Paladin, a Bonus Action, on itself or another it touches): Hit Points from a pool of
 *   five times its level, each chosen (the verb's options), or 5 of them to end the Poisoned condition.
 * - Favored Enemy (Ranger): Hunter's Mark, cast without a slot as often as its table says a Long Rest
 *   (then with a slot): a Bonus Action, on one within 90 feet, by Concentration for an hour; its weapon
 *   hits on the one marked deal 1d6 Force damage more.
 * - Sneak Attack (Rogue, once a turn): its dice more on a hit with a Finesse or Ranged weapon, with
 *   Advantage, or with an ally beside the target and no Disadvantage.
 * - Innate Sorcery (Sorcerer, a Bonus Action, twice a Long Rest): for a minute, its spell save DC 1
 *   higher and Advantage on its spell attack rolls.
 * - Arcane Recovery (Wizard, once a Long Rest): finishing a Short Rest, a spell slot back, of levels up
 *   to half its Wizard level, rounded up.
 * - Eldritch Mind (an Invocation): Advantage on Constitution saves to keep Concentration (rules/combat/combat.ts).
 * - The Fighting Styles: Archery (+2 to ranged weapon attack rolls) and Great Weapon Fighting (1s and
 *   2s on a two-handed melee weapon's damage dice count as 3s) in rules/equipment/gear.ts, Defense (+1 Armor Class in
 *   armor), and Two-Weapon Fighting.
 *
 * Not played yet, and in the coverage ledger: Ritual Adept, and the Pact Invocations' boons.
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import type { Aimed, Logged, Outcome } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { Edge } from '../../types/combat.ts'
import type { Attack, State } from '../../types/state.ts'
import { leaning, signed } from '../combat/checks.ts'
import { heal, statusOf } from '../combat/combat.ts'
import { incapacitated } from '../combat/conditions.ts'
import { armorStopsSpells, martialArtsNow, worn } from '../equipment/gear.ts'
import { chooses } from '../combat/prompts.ts'
import { interruptRest } from './rests.ts'

const RAGE = 'rage'
const SECOND_WIND = 'second-wind'
const INSPIRE = 'bardic-inspiration'
const LAY_ON_HANDS = 'lay-on-hands'
const INNATE_SORCERY = 'innate-sorcery'
const HUNTERS_MARK = 'hunters-mark'
export const MARTIAL_ARTS_STRIKE = 'martial-arts-strike'
const HUNTERS_MARK_NAME = 'Hunter\'s Mark'
/** The spells its features cast, by the verb's id, as the SRD names them: Hunter's Mark has a Verbal component, giving one hidden away. */
export const FEATURE_SPELLS: Readonly<Record<string, string>> = { [HUNTERS_MARK]: 'Hunter’s Mark' }
const RAGE_ROUNDS = 100
const INNATE_SORCERY_ROUNDS = 10
const HUNTERS_MARK_ROUNDS = 600
const SIXTY_FEET = 12
const NINETY_FEET = 18
const CURE_POISON = 5
const RAGE_TYPES = ['Bludgeoning', 'Piercing', 'Slashing']

/** Its features' uses at level 1, by name: how many (a number, or a column of its class table), and what a Short Rest gives back. */
export function usesOf(features: readonly string[], columns: Readonly<Record<string, string>>, mods: Readonly<Record<string, number>>): State['uses'] {
  const uses: NonNullable<State['uses']> = {}
  const has = (name: string): boolean => features.includes(name)
  if (has('Rage')) uses.Rage = { most: Number(columns.Rages) || 2, spent: 0, short: 'one' }
  if (has('Second Wind')) uses['Second Wind'] = { most: Number(columns['Second Wind']) || 2, spent: 0, short: 'one' }
  if (has('Bardic Inspiration')) uses['Bardic Inspiration'] = { most: Math.max(1, mods.Charisma ?? 0), spent: 0 }
  if (has('Innate Sorcery')) uses['Innate Sorcery'] = { most: 2, spent: 0 }
  if (has('Favored Enemy')) uses['Favored Enemy'] = { most: Number(columns['Favored Enemy']) || 2, spent: 0 }
  if (has('Arcane Recovery')) uses['Arcane Recovery'] = { most: 1, spent: 0 }
  return uses
}

const left = (state: State, name: string): number => {
  const use = state.uses?.[name]
  return use ? use.most - use.spent : 0
}
const spend = (state: State, name: string): void => {
  const use = state.uses?.[name]
  if (use) use.spent += 1
}

/** Whether it is raging. */
export const raging = (state: State): boolean => Boolean(state.rage)

/** Whether it takes half of a damage type for its Rage. */
export const rageResists = (state: State, type: string): boolean => raging(state) && RAGE_TYPES.includes(type)


const self = (id: string, label: string, short: string, icon: string, extra: Partial<Verb> = {}): Verb =>
  ({ id, label, short, icon, cost: 'bonus', target: 'none', repeats: false, ...extra })
const unless = (why: string | null): Partial<Verb> => (why ? { unavailable: why } : {})

/** The verbs its class features give it now. */
export function featureVerbs(state: State): Verb[] {
  const verbs: Verb[] = []
  const has = (name: string): boolean => state.features.includes(name)
  if (has('Rage')) {
    verbs.push(raging(state)
      ? self(RAGE, 'Keep Raging', 'Rage', 'exploding')
      : self(RAGE, 'Rage', 'Rage', 'exploding', unless(worn(state) && isHeavy(state) ? 'Not in Heavy armor.' : left(state, 'Rage') ? null : 'No Rages left.')))
  }
  if (has('Second Wind')) {
    verbs.push(self(SECOND_WIND, 'Second Wind', 'Wind', 'flask_full', unless(left(state, 'Second Wind') ? null : 'Second Wind is spent.')))
  }
  if (has('Bardic Inspiration')) {
    verbs.push(self(INSPIRE, 'Bardic Inspiration', 'Inspire', 'award', {
      target: 'other', reach: SIXTY_FEET, ...unless(left(state, 'Bardic Inspiration') ? null : 'No Bardic Inspiration left.'),
    }))
  }
  if (has('Lay On Hands')) {
    const pool = state.pool ?? 0
    const options = Array.from({ length: pool }, (_, index) => ({ id: String(index + 1), label: `${index + 1} Hit Point${index ? 's' : ''}` }))
    if (pool >= CURE_POISON) options.push({ id: 'poisoned', label: `End Poisoned (${CURE_POISON} from the pool)` })
    verbs.push(self(LAY_ON_HANDS, 'Lay On Hands', 'Lay On', 'hand', {
      target: 'any', reach: 1, options, ...unless(pool ? null : 'The pool of healing is empty.'),
    }))
  }
  if (has('Innate Sorcery')) {
    verbs.push(self(INNATE_SORCERY, 'Innate Sorcery', 'Sorcery', 'crown_a', unless(left(state, 'Innate Sorcery') ? null : 'Innate Sorcery is spent.')))
  }
  if (has('Favored Enemy')) {
    const free = left(state, 'Favored Enemy')
    const slot = state.slots && state.slots.spent < state.slots.most && !state.slots.thisTurn
    verbs.push(self(HUNTERS_MARK, `Cast ${HUNTERS_MARK_NAME}${free ? ` (Favored Enemy, ${free} left)` : ''}`, 'Mark', 'card_target', {
      target: 'other', reach: NINETY_FEET,
      ...unless(free || slot ? (raging(state) ? 'Raging, it cannot cast spells.' : armorStopsSpells(state)) : 'No spell slots left.'),
    }))
  }
  if (martialArtsNow(state)) {
    verbs.push({
      id: MARTIAL_ARTS_STRIKE, label: 'Unarmed Strike (Martial Arts)', short: 'Strike', icon: 'exploding_6', cost: 'bonus', target: 'other', reach: 1,
      repeats: true, hostile: true,
    })
  }
  return verbs
}

/** Whether the armor it wears is Heavy. */
const isHeavy = (state: State): boolean => state.gear.some(item => item.name === state.worn && item.armor?.category === 'Heavy')

/** Takes a class feature's verb, or null for one that is none. */
export function takeFeature(
  state: State, verb: string, target: Aimed<State> | null, rng: Rng, situation: { id: string },
): { logged: Logged[]; outcomes?: Outcome[] } | { refused: string } | null {
  const [id = '', option] = verb.split('/')
  if (id === RAGE) {
    if (raging(state)) {
      state.rage!.kept = true
      return { logged: [{ text: 'keeps raging.' }] }
    }
    spend(state, 'Rage')
    state.rage = { rounds: RAGE_ROUNDS, kept: true }
    // No Concentration while raging.
    state.effects = state.effects.filter(effect => !effect.concentration)
    return { logged: [{ text: 'flies into a Rage.' }] }
  }
  if (id === SECOND_WIND) {
    spend(state, 'Second Wind')
    const rolled = rollKnown(`1d10${signed(state.level ?? 1)}`, rng)
    const regained = heal(state, rolled.total)
    return { logged: [{ text: `draws on its Second Wind, regaining ${regained} Hit Points.`, rolls: [{ label: 'Second Wind', ...rolled }] }] }
  }
  if (id === INNATE_SORCERY) {
    spend(state, 'Innate Sorcery')
    state.effects = [
      ...state.effects.filter(effect => effect.name !== 'Innate Sorcery'),
      { name: 'Innate Sorcery', roundsLeft: INNATE_SORCERY_ROUNDS, concentration: false, speedBonus: 0, grants: [] },
    ]
    return { logged: [{ text: 'unleashes its Innate Sorcery.' }] }
  }
  const on = target?.state
  if (id === INSPIRE) {
    if (!on || !target) return { refused: 'Choose another to inspire.' }
    if (on.inspired) return { refused: `${target.name} holds a Bardic Inspiration die already.` }
    spend(state, 'Bardic Inspiration')
    on.inspired = { die: (state.columns?.['Bardic Die'] ?? 'd6').toLowerCase() }
    return { logged: [{ text: `inspires ${target.name}: its next failed D20 Test adds a ${on.inspired.die}.` }] }
  }
  if (id === LAY_ON_HANDS) {
    const healed = on ?? state
    const name = on ? target!.name : 'itself'
    if (option === 'poisoned') {
      // Poisoned set on it, or by a spell's lasting effect (Ray of Sickness).
      const fromSpell = healed.effects.some(effect => effect.conditions?.includes('poisoned'))
      if (!(healed.conditions ?? []).includes('poisoned') && !fromSpell) return { refused: `${name === 'itself' ? 'It' : name} is not Poisoned.` }
      state.pool = (state.pool ?? 0) - CURE_POISON
      healed.conditions = (healed.conditions ?? []).filter(each => each !== 'poisoned')
      healed.effects = healed.effects.flatMap(effect => {
        if (!effect.conditions?.includes('poisoned')) return [effect]
        const rest = effect.conditions.filter(each => each !== 'poisoned')
        return rest.length || effect.burn || effect.d20 ? [{ ...effect, conditions: rest }] : []
      })
      return { logged: [{ text: `lays on hands, and ${name === 'itself' ? 'it is' : `${name} is`} no longer Poisoned.` }] }
    }
    const amount = Math.min(Number(option) || 0, state.pool ?? 0)
    if (!amount) return { refused: 'Choose how many Hit Points to restore.' }
    state.pool = (state.pool ?? 0) - amount
    const regained = heal(healed, amount)
    const who = name === 'itself' ? 'it regains' : `${name} regains`
    return { logged: [{ text: `lays on hands: ${who} ${regained} Hit Points (${state.pool} left in the pool).` }] }
  }
  if (id === HUNTERS_MARK) {
    if (!on || !target?.id) return { refused: `${target?.name ?? 'That'} cannot be marked.` }
    const free = left(state, 'Favored Enemy') > 0
    if (free) spend(state, 'Favored Enemy')
    else if (state.slots) {
      state.slots.spent += 1
      state.slots.thisTurn = true
    }
    state.effects = [
      ...state.effects.filter(effect => !effect.concentration),
      { name: HUNTERS_MARK_NAME, roundsLeft: HUNTERS_MARK_ROUNDS, concentration: true, speedBonus: 0, grants: [] },
    ]
    state.marking = target.id
    // Casting a spell other than a cantrip interrupts a rest, a slot spent or not.
    const said = interruptRest(state)
    const stopped = said ? ` ${said[0]!.toUpperCase()}${said.slice(1)}.` : ''
    return { logged: [{ text: `casts ${HUNTERS_MARK_NAME} on ${target.name}${free ? ', by its Favored Enemy' : ', a spell slot spent'}.${stopped}` }] }
  }
  void situation
  return null
}

/**
 * Its features as a turn starts, its own or another's: Sneak Attack and Savage Attacker may be dealt again (once a turn,
 * whoever's); and as its own starts, what it did to others until now ends.
 */
export function featureTurn(state: State, id: string, others: readonly { id: string; state: State }[]): void {
  for (const each of [state, ...others.map(other => other.state)]) {
    each.sneakUsed = false
    each.savageUsed = false
  }
  state.lastHit = null
  if (state.vexing && --state.vexing.turns <= 0) state.vexing = null
  for (const other of others) {
    if (other.state.sapped === id) other.state.sapped = null
    if (other.state.slowed === id) other.state.slowed = null
  }
  if (state.marking && !state.effects.some(effect => effect.name === HUNTERS_MARK_NAME)) state.marking = null
}

/** Its Rage as its turn ends: not kept going this turn ("until the end of your next turn"), or ten minutes past, it is over. */
export function rageTurnEnd(state: State): Logged[] {
  const rage = state.rage
  if (!rage) return []
  rage.rounds -= 1
  if (rage.kept && rage.rounds > 0) {
    rage.kept = false
    return []
  }
  state.rage = null
  return [{ text: 'stops raging.' }]
}

/** Its Rage ends at once in Heavy armor, or Incapacitated, or down. Returns what the game log says, if it did. */
export function rageCut(state: State): Logged | null {
  if (!state.rage || (!incapacitated(state) && !isHeavy(state) && statusOf(state) === 'up')) return null
  state.rage = null
  return { text: 'stops raging.' }
}

/**
 * What its features add to one of its attacks before it is rolled: its Rage Damage on one made with
 * Strength, Hunter's Mark's and Hex's dice on any attack roll on the one marked or cursed, Divine Favor's
 * on a weapon's, and Sneak Attack's dice where they may be dealt.
 * Returns the attack, and whether Sneak Attack is in it.
 */
export function empowered(state: State, attack: Attack, target: Aimed<State>, edge: Edge): { attack: Attack; sneak: boolean } {
  const weapon = attack.weapon
  let damage = attack.damage
  if (raging(state) && (weapon?.ability === 'Strength' || attack.id === 'unarmed-strike')) {
    const bonus = Number((state.columns?.['Rage Damage'] ?? '+2').replace(/[^\d-]/g, '')) || 0
    damage = damage.map((part, index) => (index === 0 ? { ...part, flat: part.flat + bonus } : part))
  }
  if (state.marking && state.marking === target.id) damage = [...damage, { dice: '1d6', flat: 0, type: 'Force' }]
  // Hex: 1d6 Necrotic on the one cursed; Divine Favor: its die on every weapon hit.
  if (state.hexing && state.hexing === target.id) damage = [...damage, { dice: '1d6', flat: 0, type: 'Necrotic' }]
  if (weapon) {
    for (const effect of state.effects) {
      if (effect.weaponDamage) damage = [...damage, { dice: effect.weaponDamage.dice, flat: 0, type: effect.weaponDamage.type }]
    }
  }
  const lean = leaning(edge)
  const sneak = Boolean(state.features.includes('Sneak Attack') && !state.sneakUsed && weapon?.finesseOrRanged
    && (lean === 'advantage' || (target.allyBeside && lean !== 'disadvantage')))
  if (sneak) damage = [...damage, { dice: state.columns?.['Sneak Attack'] ?? '1d6', flat: 0, type: attack.damage[0]?.type ?? 'Piercing' }]
  return { attack: { ...attack, damage }, sneak }
}

/** A Bardic Inspiration die, rolled and added to a failed D20 Test it is held for, as its player chooses: the face, or null for none. */
export function inspiration(state: State, rng: Rng): { face: number; die: string } | null {
  const held = state.inspired
  if (!held || !chooses(state, 'bardic')) return null
  state.inspired = null
  const face = rollKnown(`1${held.die}`, rng).total
  return { face, die: held.die }
}

/** Finishing a Short Rest: a use back of each feature that says so, and Arcane Recovery's slot. Returns what the game log adds. */
export function shortRested(state: State): string[] {
  for (const use of Object.values(state.uses ?? {})) {
    if (use.short === 'one') use.spent = Math.max(0, use.spent - 1)
    if (use.short === 'all') use.spent = 0
  }
  const slots = state.slots
  const recovers = left(state, 'Arcane Recovery') && slots && !slots.pact && slots.spent > 0 && slots.level <= Math.ceil((state.level ?? 1) / 2)
  if (recovers && chooses(state, 'arcane')) {
    spend(state, 'Arcane Recovery')
    slots.spent -= 1
    return ['a spell slot by its Arcane Recovery']
  }
  return []
}

/** Finishing a Long Rest: every use back, the pool of healing full, and any Rage over. */
export function longRested(state: State): void {
  for (const use of Object.values(state.uses ?? {})) use.spent = 0
  if (state.features.includes('Lay On Hands')) state.pool = 5 * (state.level ?? 1)
  state.rage = null
  state.inspired = null
  // Resourceful: Heroic Inspiration whenever it finishes a Long Rest.
  if (state.features.includes('Resourceful')) state.heroic = true
}
