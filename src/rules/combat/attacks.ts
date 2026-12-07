/**
 * Attacks in the Realms of the Fifth System system: the Attack action with the weapon in the main hand (rules/equipment/gear.ts),
 * or an Unarmed Strike with none, a creature's attacks that need no hand, and its Multiattack; the
 * Off-Hand Attack; the melee attack an Opportunity Attack or a readied attack makes; and the
 * Advantage and Disadvantage an attack roll has:
 *
 * - Advantage: the attacker is hidden, or the target cannot see it (in the dark, say); the target is
 *   distracted by another's Help; the target is down, or Prone with the attacker beside it.
 * - Disadvantage: long range, or a Heavy weapon too heavy for the attacker; a ranged attack with a
 *   foe up beside the attacker who sees it; the target is hidden, or the attacker cannot see it, or Dodging; the target is Prone and
 *   the attacker further than beside it; the attacker is Prone, or Grappled and attacking anyone but
 *   its grappler.
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import type { Edge } from '../../types/combat.ts'
import type { Attack, State } from '../../types/state.ts'
import { attackWith, statusOf, takeDamage, unarmedStrike } from './combat.ts'
import { conditionsOf, edgesOf, incapacitated, speedZero } from './conditions.ts'
import { empowered } from '../character/features.ts'
import { coverBonus, coverOf } from './cover.ts'
import { ATTACK, attackIn, outOf, untrainedArmor, weaponIn, weaponReach } from '../equipment/gear.ts'
import { mastered } from './mastery.ts'
import { giantBoon } from '../character/species.ts'

const FEET_PER_SQUARE = 5
/** Everyone reaches 5 feet, with an Unarmed Strike if nothing else. */
const LEAST_REACH_FEET = 5
export const OFF_HAND = 'off-hand-attack'

type Made = { attack: Attack; disadvantage: string | null; spend(): void }

/** How near a target must be for an attack that needs no hand, in squares: its reach, or the long range it is shot to. */
const reachOf = (attack: Attack): number => Math.max(attack.reach ?? 0, attack.range?.long ?? attack.range?.normal ?? 0) / FEET_PER_SQUARE

/** An attack that needs no hand (or an Unarmed Strike) on a target this many squares away: in reach, or in range with Disadvantage past its normal range. */
function reaching(attack: Attack, squares: number): Made | null {
  const feet = squares * FEET_PER_SQUARE
  if (attack.reach && feet <= attack.reach) return { attack, disadvantage: null, spend: () => {} }
  const range = attack.range
  if (!range || feet > (range.long ?? range.normal)) return null
  return { attack, disadvantage: feet > range.normal ? 'long range' : null, spend: () => {} }
}

/** How far the Attack action reaches now, in squares: its weapons in hand (both, with a Multiattack), its attacks that need no hand, or an Unarmed Strike's. */
function attackReach(state: State): number {
  const main = weaponIn(state, 'main')?.weapon
  const off = state.multiattack ? weaponIn(state, 'off')?.weapon : undefined
  const reaches = [main, off].flatMap(weapon => (weapon ? [weaponReach(weapon)] : [])).concat(state.attacks.map(reachOf))
  return Math.max(...reaches, main ? 0 : reachOf(unarmedStrike(state)))
}

/** The Attack action and the Off-Hand Attack, as the hands hold them now. */
export function attackVerbs(state: State): Verb[] {
  const main = weaponIn(state, 'main')?.weapon
  const off = weaponIn(state, 'off')?.weapon
  const empty = main ? outOf(state, main) : null
  const verbs: Verb[] = [{
    id: ATTACK, label: 'Attack', icon: main?.kind === 'Ranged' ? 'bow' : 'sword', cost: 'action', target: 'other',
    reach: attackReach(state), repeats: true, hostile: true, ...(empty ? { unavailable: empty } : {}),
  }]
  if (main?.light && off?.light && !nicks(state)) {
    verbs.push({
      id: OFF_HAND, label: 'Off-Hand Attack', short: 'Off-Hand', icon: 'sword', cost: 'bonus', target: 'other', reach: weaponReach(off),
      repeats: true, hostile: true,
    })
  }
  return verbs
}

/**
 * The Advantage and Disadvantage of an attack roll on a target this many squares away, ranged or not, beside the attack's own
 * (range, weight).
 */
export function edgeOf(state: State, situation: Situation | undefined, target: Aimed<State>, squares: number, own: string | null, ranged: boolean): Edge {
  const on = target.state!
  const advantage: string[] = []
  const disadvantage: string[] = own ? [own] : []
  // Ranged Attacks in Close Combat: within 5 feet of an enemy who can see it and is not Incapacitated.
  if (ranged && situation?.closeFoe) disadvantage.push('a foe beside it')
  // Unseen Attackers and Targets: hidden, or out of sight in the dark.
  if (situation?.hidden || target.blind) advantage.push('unseen')
  if (target.hidden || target.unseen) disadvantage.push('target unseen')
  if (on.distracted && on.distracted.by !== situation?.id) advantage.push('Help')
  // Its conditions and the target's (rules/combat/conditions.ts). Prone: Advantage from within 5 feet, Disadvantage from farther; an
  // Unconscious target is Prone too, so from afar the two cancel.
  advantage.push(...edgesOf(on, 'attacked', 'advantage'))
  disadvantage.push(...edgesOf(on, 'attacked', 'disadvantage'))
  if (conditionsOf(on).has('prone')) (squares <= 1 ? advantage : disadvantage).push('Prone')
  advantage.push(...edgesOf(state, 'attacks', 'advantage'))
  disadvantage.push(...edgesOf(state, 'attacks', 'disadvantage'))
  if (dodges(on, target.selected ?? [])) disadvantage.push('Dodging')
  if (state.grappled && state.grappled.by !== target.id) disadvantage.push('Grappled')
  // Weapon masteries: Sapped, its next attack roll; Vex, its next on the one it vexed.
  if (state.sapped) disadvantage.push('Sapped')
  // Spells' marks on the target: Guiding Bolt's and Faerie Fire's Advantage, Protection from Evil and Good's Disadvantage.
  if (on.effects.some(each => each.marked)) advantage.push('marked')
  // Faerie Fire: Advantage for an attacker that sees it. Vicious Mockery: Disadvantage on the next attack it makes.
  if (on.effects.some(each => each.outlined) && !target.unseen) advantage.push('Faerie Fire')
  if (state.effects.some(each => each.nextAttackDisadvantage)) disadvantage.push('Vicious Mockery')
  if (on.effects.some(each => each.protectedFrom?.includes(state.type ?? ''))) disadvantage.push('Protection from Evil and Good')
  if (state.vexing && state.vexing.on === target.id) advantage.push('Vex')
  return { advantage, disadvantage }
}

/** Whether one Dodges: it took the Dodge, and is neither Incapacitated nor at a Speed of 0. */
export const dodges = (state: State, selected: readonly string[]): boolean =>
  selected.some(verb => verb.startsWith('dodge')) && statusOf(state) === 'up' && !incapacitated(state) && !speedZero(state)

/** Whether an attack on a target so many squares away is a ranged one: shot or thrown, past its reach or with none. */
const isRanged = (attack: Attack, squares: number): boolean => Boolean(attack.range) && (!attack.reach || squares * FEET_PER_SQUARE > attack.reach)

/** What attacks came to: the game log's lines, and what the engine carries out (a Push). */
type Struck = { logged: Logged[]; outcomes: Outcome[] }

/**
 * Makes one attack on a target: its roll with its edge, what the attacker's features add (rules/character/features.ts), its damage, what it
 * uses up, and what its weapon's mastery does (rules/combat/mastery.ts). A Help's, a Sap's or a Vex's edge, used, is gone; a Rage is
 * kept going by it.
 */
/** One attack with what a hand or a spell made ready (True Strike): its edge, its damage and what follows, as any attack's. */
export const strikeWith = (state: State, made: Made, target: Aimed<State>, rng: Rng, situation?: Situation): Struck =>
  strike(state, made, target, target.squares ?? 1, rng, situation)

/** What an attack roll's edge used up is gone: a Help's, a Sap's, Vicious Mockery's, a Vex's, and Guiding Bolt's mark. */
export function spendEdges(state: State, on: State, edge: Edge): void {
  if (edge.advantage.includes('Help')) on.distracted = null
  if (edge.disadvantage.includes('Sapped')) state.sapped = null
  if (edge.disadvantage.includes('Vicious Mockery')) state.effects = state.effects.filter(each => !each.nextAttackDisadvantage)
  if (edge.advantage.includes('Vex')) state.vexing = null
  if (edge.advantage.includes('marked')) on.effects = on.effects.filter(each => !each.marked)
}

/** Whether one is no ally of the one acting, so attacking it or forcing its save keeps a Rage going. */
export const enemyOf = (situation: Situation | undefined, target: Aimed<State>): boolean =>
  !(situation && target.side && situation.side !== 'neutral' && situation.side === target.side)

function strike(state: State, made: Made, target: Aimed<State>, squares: number, rng: Rng, situation?: Situation): Struck {
  const on = target.state!
  const edge = edgeOf(state, situation, target, squares, made.disadvantage, isRanged(made.attack, squares))
  // Armor Training: a weapon's or an Unarmed Strike's attack is made with Strength or Dexterity.
  if (untrainedArmor(state)) edge.disadvantage.push('untrained armor')
  spendEdges(state, on, edge)
  // An attack roll on an enemy keeps a Rage going.
  if (state.rage && enemyOf(situation, target)) state.rage.kept = true
  const { attack, sneak } = empowered(state, made.attack, target, edge)
  const struck = { critical: false }
  const line = attackWith(attack, state, { name: target.name, state: on, cover: coverBonus(coverOf(target)) }, squares, rng, edge, struck)
  made.spend()
  const hits = line.rolls?.[0]?.success === true
  if (sneak && hits) state.sneakUsed = true
  // A hit this turn with a weapon or an Unarmed Strike is what a smite cast right after falls on.
  if (hits && (attack.weapon || attack.id === 'unarmed-strike') && target.id) {
    state.lastHit = { id: target.id, melee: !isRanged(made.attack, squares), critical: struck.critical }
  }
  const damage = line.rolls?.[1]?.total ?? 0
  const by = situation?.id ?? ''
  const after = mastered(state, attack, { ...(target.id ? { id: target.id } : {}), name: target.name, state: on }, { hits, damage }, rng, by)
  // Giant Ancestry's boon, on a hit that dealt damage.
  const hurt = (amount: number, type: string) => takeDamage(on, [{ amount, type }], rng)
  const boon = hits && damage > 0 && statusOf(on) !== 'dead' ? giantBoon(state, { name: target.name, state: on }, by, rng, hurt) : null
  const more = [after, boon].filter(each => each !== null)
  if (!more.length) return { logged: [line], outcomes: [] }
  return {
    logged: [{ text: [line.text, ...more.map(each => each.text)].join(' '), rolls: [...(line.rolls ?? []), ...more.flatMap(each => each.rolls)] }],
    outcomes: after?.outcomes ?? [],
  }
}

/**
 * The Attack action on a target: a creature's Multiattack, or one attack with what is in hand, an
 * attack that needs no hand, or an Unarmed Strike.
 */
export function attackAction(state: State, target: Aimed<State>, rng: Rng, situation?: Situation): Struck {
  const squares = target.squares ?? 1
  const lines: Logged[] = []
  const outcomes: Outcome[] = []
  const swing = (made: Made | null): void => {
    if (!made || statusOf(target.state!) === 'dead') return
    const struck = strike(state, made, target, squares, rng, situation)
    lines.push(...struck.logged)
    outcomes.push(...struck.outcomes)
  }
  for (const { attack, count } of state.multiattack ?? []) {
    const natural = state.attacks.find(each => each.id === attack)
    const carried = state.gear.find(each => each.weapon?.statBlock?.id === attack)
    const hand = carried && (state.hands.main === carried.name ? 'main' : state.hands.off === carried.name ? 'off' : null)
    // A listed weapon not in hand is swung with what is.
    for (let made = 0; made < count; made++) swing(natural ? reaching(natural, squares) : attackIn(state, hand ?? 'main', squares))
  }
  if (!lines.length) {
    const held = weaponIn(state, 'main')
    const natural = state.attacks.map(each => reaching(each, squares)).find(Boolean) ?? null
    swing(attackIn(state, 'main', squares) ?? natural ?? (held ? null : reaching(unarmedStrike(state), squares)))
  }
  const main = weaponIn(state, 'main')
  if (lines.length && main?.weapon?.light) state.attacked = main.name
  // Nick: the Light weapon's extra attack is part of the Attack action.
  if (lines.length && main?.weapon?.light && nicks(state)) swing(attackIn(state, 'off', squares))
  return { logged: lines, outcomes }
}

/** Whether the off hand's Light weapon has the Nick mastery for it, so its extra attack is part of the Attack action. */
function nicks(state: State): boolean {
  const off = weaponIn(state, 'off')
  return Boolean(off?.weapon?.light && off.weapon.mastery === 'Nick' && state.masteries?.includes(off.weapon.name))
}

/** Martial Arts' Unarmed Strike, a Bonus Action. */
export function martialArtsStrike(state: State, target: Aimed<State>, rng: Rng, situation?: Situation): Logged[] {
  const made = reaching(unarmedStrike(state), target.squares ?? 1)
  return made ? strike(state, made, target, target.squares ?? 1, rng, situation).logged : []
}

/** The Off-Hand Attack: after an Attack with a Light weapon this round, one attack with the off hand's; with none, it waits. */
export function offHandAttack(state: State, target: Aimed<State>, rng: Rng, situation?: Situation): Struck {
  const squares = target.squares ?? 1
  const made = state.attacked ? attackIn(state, 'off', squares) : null
  return made ? strike(state, made, target, squares, rng, situation) : { logged: [], outcomes: [] }
}

/**
 * The melee attack it makes as a Reaction on one this many squares away, an Opportunity Attack: with a
 * melee weapon in hand, an attack that needs no hand, or an Unarmed Strike. A readied attack may use
 * anything that reaches.
 */
export function reactionAttack(state: State, target: Aimed<State> & { squares: number }, rng: Rng, readied: boolean, id: string): Logged[] {
  const main = weaponIn(state, 'main')
  const held = main?.weapon?.kind === 'Melee' || readied ? attackIn(state, 'main', target.squares) : null
  const natural = state.attacks.filter(each => readied || each.reach).map(each => reaching(each, target.squares)).find(Boolean) ?? null
  const made = held ?? natural ?? reaching(unarmedStrike(state), target.squares)
  if (!made) return []
  state.reactionSpent = true
  // Its id, so what its weapon's mastery lays on the target (Sap, Slow) lasts until its own next turn.
  return strike(state, made, target, target.squares, rng, { ...NOBODY_ABOUT, id }).logged
    .map(line => ({ ...line, text: line.text.replace(/^attacks /, readied ? 'makes its readied attack on ' : 'makes an Opportunity Attack on ') }))
}

/** How far its melee attacks reach, in squares. */
export function meleeReach(state: State): number {
  const main = weaponIn(state, 'main')?.weapon
  const weapon = main?.kind === 'Melee' ? (main.statBlock?.reach ?? main.reach ?? 0) : 0
  return Math.max(weapon, LEAST_REACH_FEET, ...state.attacks.map(each => each.reach ?? 0)) / FEET_PER_SQUARE
}
