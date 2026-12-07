/**
 * Jumping in the Realms of the Fifth System system (owner, 2026-11-30), as the SRD's Rules Glossary has it ("Jumping", "Long Jump", "High
 * Jump"): a Long Jump across up to the Strength score in feet and a High Jump up 3 feet plus the Strength modifier (never less
 * than 0), each with a running start, which every jump is taken to have (owner, 2026-11-30: a VTT with CRPG elements, not a
 * platformer); the SRD's standing jumps, half as far, are not used. Each foot jumped costs a foot of movement. Landing in
 * Difficult Terrain wants a DC 10 Dexterity (Acrobatics) check, or the jumper has the Prone condition; clearing a low obstacle
 * wants a DC 10 Strength (Athletics) check, at the Game Master's option (settings.ts), and one who fails hits it.
 *
 * What changes a jump: a stat block's Standing Leap (its jumps, with a running start or without), Running Leap (its Long Jump
 * with one), Leap (a Bonus Action: it jumps up to 30 feet by spending 10 feet of movement) and Jumper (its Dexterity in place of
 * its Strength); and the Jump spell, by which a creature may once on each of its turns jump up to 30 feet by spending 10 feet of
 * movement. Out of a fight, each round is each of its turns.
 */
import type { JumpReach } from '@crit-fumble/core-engine/types/movement'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { abilityCheck } from './checks.ts'
import { highJump, longJump } from './movement.ts'
import { setting, SRD52_SETTING } from './settings.ts'
import type { State } from './state.ts'

/** Long Jump: the DC of the Dexterity (Acrobatics) check landing in Difficult Terrain, and of the Strength (Athletics) check clearing a low obstacle. */
const LANDING_DC = 10
const OBSTACLE_DC = 10
const BONUS_ACTION = 'bonus'

/** A stat block's jumping traits and Bonus Actions, as their words give them. */
export type Jumping = {
  /** Standing Leap: its Long Jump and High Jump, with or without a running start. */
  standing?: { long: number; high: number }
  /** Running Leap: its Long Jump with a running start. */
  running?: number
  /** Leap, a Bonus Action: it jumps up to `feet` by spending `cost` feet of movement. */
  leap?: { feet: number; cost: number }
  /** Jumper: its jump distance by its Dexterity rather than its Strength. */
  byDexterity?: true
}

type Said = { name: string; text: string }

/** What a stat block's traits and Bonus Actions say of its jumps; none for a creature that jumps as anyone does. */
export function jumpingOf(traits: readonly Said[], bonusActions: readonly Said[]): Jumping | undefined {
  const jumping: Jumping = {}
  for (const trait of traits) {
    const standing = trait.name === 'Standing Leap' && /Long Jump is up to (\d+) feet and its High Jump is up to (\d+) feet/.exec(trait.text)
    if (standing) jumping.standing = { long: Number(standing[1]), high: Number(standing[2]) }
    const running = trait.name === 'Running Leap' && /Long Jump up to (\d+) feet/.exec(trait.text)
    if (running) jumping.running = Number(running[1])
    if (trait.name === 'Jumper') jumping.byDexterity = true
  }
  for (const action of bonusActions) {
    const leap = action.name === 'Leap' && /jumps up to (\d+) feet by spending (\d+) feet of movement/.exec(action.text)
    if (leap) jumping.leap = { feet: Number(leap[1]), cost: Number(leap[2]) }
  }
  return Object.keys(jumping).length ? jumping : undefined
}

/** A leap to hand that carries a jump further for less movement: the Jump spell's, or a stat block's Leap, a Bonus Action; none once taken this turn. */
function leapOf(state: State): { feet: number; cost: number; bonus: boolean } | null {
  if (state.leapt) return null
  const spell = state.effects.find(effect => effect.leap)?.leap
  if (spell) return { ...spell, bonus: false }
  const own = state.jumping?.leap
  return own ? { ...own, bonus: true } : null
}

/** How far it jumps without a leap, across and up, with a running start. */
function plainReach(state: State): { long: number; high: number } {
  const own = state.jumping
  if (own?.standing) return own.standing
  const score = own?.byDexterity ? state.scores.dexterity : state.scores.strength
  const modifier = own?.byDexterity ? state.dexterity : state.strength
  return { long: own?.running ?? longJump(score, true), high: highJump(modifier, true) }
}

/** How far a character may jump now. */
export function jumpsOf(state: State): JumpReach {
  const plain = plainReach(state)
  const leap = leapOf(state)?.feet ?? 0
  return { long: Math.max(plain.long, leap), high: Math.max(plain.high, leap) }
}

/**
 * It jumps `distance` feet, across or up: what that costs, and the Bonus Action a stat block's Leap spends as well; or why it may
 * not, on its turn by the movement it has left and the costs it has not spent (`turn`; null out of a fight). A leap that is no
 * Bonus Action is taken where it costs less than a plain jump; a Leap only where a plain jump falls short.
 */
export function jumpOf(
  state: State, distance: number, high: boolean, turn: { left: number; unspent: readonly string[] } | null,
): { cost: number; spends?: string } | { refused: string } {
  const plain = high ? plainReach(state).high : plainReach(state).long
  const leap = leapOf(state)
  const affords = (cost: number): boolean => turn === null || cost <= turn.left
  const reaches = leap !== null && distance <= leap.feet
  if (reaches && !leap.bonus && leap.cost < distance && affords(leap.cost)) return takeLeap(state, leap)
  if (distance <= plain && affords(distance)) return { cost: distance }
  const bonusFree = turn === null || turn.unspent.includes(BONUS_ACTION)
  if (reaches && (!leap.bonus || bonusFree) && affords(leap.cost)) return takeLeap(state, leap)
  if (distance <= plain || (reaches && (!leap.bonus || bonusFree))) return { refused: 'You have not enough movement left for that.' }
  if (reaches) return { refused: 'Your Bonus Action is spent this turn: no Leap.' }
  return { refused: `Too far: your ${high ? 'High Jump' : 'Long Jump'} is ${plain} feet.` }
}

/** It takes a leap to hand, once this turn. */
function takeLeap(state: State, leap: { cost: number; bonus: boolean }): { cost: number; spends?: string } {
  state.leapt = true
  return { cost: leap.cost, ...(leap.bonus ? { spends: BONUS_ACTION } : {}) }
}

/** It lands from a jump in Difficult Terrain: a DC 10 Dexterity (Acrobatics) check, or it has the Prone condition. */
export function landedIn(state: State, rng: Rng): Logged[] {
  const check = abilityCheck(state, 'Acrobatics', state.skills.Acrobatics ?? state.mods.Dexterity, LANDING_DC, rng)
  if (!check.success) state.prone = true
  return [{ text: check.success ? 'lands in Difficult Terrain, and keeps its feet.' : 'lands in Difficult Terrain, and falls Prone.', rolls: [check.roll] }]
}

/** It leaps over a low obstacle: where the Game Master asks for one (settings.ts), a DC 10 Strength (Athletics) check to clear it. */
export function clearsObstacle(state: State, rng: Rng, settings: Readonly<Record<string, string>>): { cleared: boolean; logged: Logged[] } {
  if (setting(settings, SRD52_SETTING.jumpObstacles) !== 'check') return { cleared: true, logged: [] }
  const check = abilityCheck(state, 'Athletics', state.skills.Athletics ?? state.mods.Strength, OBSTACLE_DC, rng)
  const text = check.success ? 'clears the obstacle in its way.' : 'hits the obstacle in its way.'
  return { cleared: check.success, logged: [{ text, rolls: [check.roll] }] }
}
