/**
 * Rests in the Realms of the Fifth System system (Rules Glossary, "Short Rest", "Long Rest", "Hit Point Dice"), each needing at least
 * 1 Hit Point to start, lasting by its world's clock (owner, 2026-11-29: the engine's; the clock skips ahead only once
 * every connected character in the world rests, as Minecraft's sleep, and otherwise runs as play does):
 *
 * - A Short Rest is an hour. While it lasts its character may Spend a Hit Point Die (its die and its Constitution
 *   modifier, at least 1 Hit Point), one after another, while it has them; when the hour is up it gets the Hit Points
 *   rolled and its Pact Magic slots back, and its Short Rest features recharge. Rolling Initiative, casting a spell other
 *   than a cantrip or taking any damage stops it: "An interrupted Short Rest confers no benefits", and the dice rolled
 *   are not spent.
 * - A Long Rest is at least 8 hours: its character sleeps, Unconscious, or stands watch, no more than 2 hours of it
 *   (light activity). When it is done it gets back all Hit Points and Hit Point Dice and every spell slot, one Exhaustion
 *   level off, what lasts on it and its Temporary Hit Points ended; another waits 16 hours from its end. Rolling
 *   Initiative, casting a spell other than a cantrip, taking any damage, or 1 hour of walking or other exertion stops
 *   it: rested an hour or more first, it gets a Short Rest's benefits but the Hit Point Dice (none were chosen); and it
 *   may be resumed, the hours it had kept, needing 1 more hour for each interruption.
 * - Time passing at once (`passTime`), for anyone in a world whose clock skips ahead: what lasts runs down by its rounds,
 *   and what lasts only turns ends; one dying makes its death saves until it is Stable, up or dead; armor being put on
 *   or off is done in its time; lit lights burn down.
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import { signed } from '../combat/checks.ts'
import { deathSave, heal, statusOf } from '../combat/combat.ts'
import { fit, gearRound } from '../equipment/gear.ts'
import { burnLights } from '../equipment/lights.ts'
import { castingDone } from '../magic/spells/spells.ts'
import { longRested, shortRested } from './features.ts'
import type { State } from '../../types/state.ts'

export const RESTS = [{ id: 'short', label: 'Short rest' }, { id: 'long', label: 'Long rest' }] as const

const SPEND = 'hit-die'
const STOP = 'stop-rest'
const WATCH = 'stand-watch'
const SLEEP = 'sleep'
const RESUME = 'resume-rest'
const ROUND_SECONDS = 6
const HOUR = 3600
const SHORT_REST = HOUR
const LONG_REST = 8 * HOUR
const LONG_REST_WAIT = 16 * HOUR
/** "No more than 2 hours of light activity, such as ... standing watch." */
const MOST_WATCH = 2 * HOUR
/** "1 hour of walking or other physical exertion" stops a Long Rest. */
const MOST_EXERTION = HOUR

/** A rest under way (types/state.ts `resting`). */
type Resting = NonNullable<State['resting']>

const nameOf = (kind: 'short' | 'long'): string => (kind === 'short' ? 'Short Rest' : 'Long Rest')
const hours = (seconds: number): string => `${Math.floor(seconds / HOUR)} ${Math.floor(seconds / HOUR) === 1 ? 'hour' : 'hours'}`

/** The seconds of a rest under way at a time, by its world's clock: what it had before, and what it has had since. */
const restedBy = (resting: Resting, time: number): number => resting.before + Math.max(0, time - resting.from)

/** What a rest under way offers its character: a Short Rest's Hit Point Dice; a Long Rest's watch or sleep; stopping either; resuming a Long Rest stopped. */
export function restVerbs(state: State): Verb[] {
  const resting = state.resting
  const verb = (id: string, label: string, short: string, icon: string, unavailable?: string): Verb => ({
    id, label, short, icon, cost: 'rest', target: 'none', repeats: false, ...(unavailable ? { unavailable } : {}),
  })
  if (!resting) return state.paused ? [verb(RESUME, `Resume the Long Rest (${hours(state.paused.before)} rested)`, 'Resume', 'hourglass_top')] : []
  const verbs: Verb[] = []
  if (resting.kind === 'short') {
    const dice = state.hitDice
    const left = dice ? dice.most - dice.spent : 0
    verbs.push(verb(SPEND, `Spend a Hit Point Die (d${dice?.die ?? 0}, ${left} left)`, 'Hit Die', 'dice', left > 0 ? undefined : 'No Hit Point Dice left.'))
  } else if (resting.watching) {
    verbs.push(verb(SLEEP, 'Sleep', 'Sleep', 'campfire'))
  } else {
    const unavailable = resting.watched >= MOST_WATCH ? 'Two hours of watch are all a Long Rest allows.' : undefined
    verbs.push(verb(WATCH, 'Stand watch', 'Watch', 'structure_watchtower', unavailable))
  }
  verbs.push(verb(STOP, `Stop the ${nameOf(resting.kind)}`, 'Stop', 'pawn_skip'))
  return verbs
}

/** Takes a rest's verb (above), or null for a verb that is none. */
export function takeRest(state: State, verb: string, rng: Rng, time: number): { logged: Logged[] } | { refused: string } | null {
  if (![SPEND, STOP, WATCH, SLEEP, RESUME].includes(verb)) return null
  if (verb === RESUME) {
    const paused = state.paused
    if (!paused || state.resting) return { refused: 'No Long Rest to resume.' }
    state.paused = null
    state.resting = {
      kind: 'long', from: time, at: time, before: paused.before, needs: LONG_REST + paused.interruptions * HOUR, interruptions: paused.interruptions,
      watching: false, watched: paused.watched, exerted: 0, healed: 0, spent: 0,
    }
    return { logged: [{ text: `resumes its Long Rest, ${hours(state.resting.needs - paused.before)} more to go.` }] }
  }
  const resting = state.resting
  if (!resting) return { refused: 'Not resting.' }
  if (verb === STOP) {
    const said = interruptRest(state)
    return { logged: [{ text: `stops resting: ${said ?? 'its rest is over'}.` }] }
  }
  if (verb === WATCH || verb === SLEEP) {
    if (resting.kind !== 'long') return { refused: 'Only a Long Rest has a watch.' }
    if (verb === WATCH && resting.watched >= MOST_WATCH) return { refused: 'Two hours of watch are all a Long Rest allows.' }
    resting.watching = verb === WATCH
    return { logged: [{ text: verb === WATCH ? 'stands watch.' : 'goes to sleep.' }] }
  }
  if (resting.kind !== 'short') return { refused: 'Hit Point Dice are spent on a Short Rest.' }
  const dice = state.hitDice
  if (!dice || dice.spent >= dice.most) return { refused: 'No Hit Point Dice left.' }
  const rolled = rollKnown(`1d${dice.die}${signed(state.mods.Constitution)}`, rng)
  const gained = Math.max(1, rolled.total)
  dice.spent += 1
  resting.spent += 1
  resting.healed += gained
  const rolls = [{ label: 'Hit Point Die', ...rolled, total: gained }]
  return { logged: [{ text: `spends a Hit Point Die: ${gained} Hit Points when it finishes resting.`, rolls }] }
}

/** Starts a rest of a kind at a time by its world's clock, as a Game Master grants or a player starts one; or says why not. */
export function rest(state: State, kind: string, time: number): { logged: Logged[] } {
  if (state.dead || (kind !== 'short' && kind !== 'long')) return { logged: [] }
  const name = nameOf(kind)
  // "To start a Short Rest [or a Long Rest], you must have at least 1 Hit Point."
  if (state.hp.value < 1) return { logged: [{ text: `cannot start a ${name} at 0 Hit Points.` }] }
  if (state.resting) return { logged: [{ text: `is resting already.` }] }
  if (kind === 'long') {
    // "You must wait at least 16 hours after a Long Rest ends before starting another one."
    const wait = (state.longRestEnded ?? -Infinity) + LONG_REST_WAIT - time
    if (wait > 0) return { logged: [{ text: `cannot start another Long Rest for ${Math.ceil(wait / HOUR)} hours more.` }] }
  }
  state.paused = null
  state.resting = {
    kind, from: time, at: time, before: 0, needs: kind === 'short' ? SHORT_REST : LONG_REST, interruptions: 0, watching: false, watched: 0,
    exerted: 0, healed: 0, spent: 0,
  }
  const text = kind === 'short' ? 'starts a Short Rest: an hour, in which it may spend Hit Point Dice.' : 'starts a Long Rest: 8 hours, asleep or on watch.'
  return { logged: [{ text }] }
}

/** The kind of rest a character takes now, asleep or on watch, which lets its world's clock skip ahead once all there rest; null for none. */
export const restKind = (state: State): string | null => state.resting?.kind ?? null

/** The seconds a rest under way has left at a time by its world's clock; null for none. */
export function restLeft(state: State, time: number): number | null {
  const resting = state.resting
  return resting ? Math.max(0, resting.needs - restedBy(resting, time)) : null
}

/**
 * A rest under way as its world's clock reaches a time, `moved` seconds of walking since it was last told: a watch and
 * a Long Rest's exertion counted, an hour of exertion stopping it; a rest whose time is up is done, its benefits given.
 */
export function restTick(state: State, time: number, moved: number): Logged[] {
  const resting = state.resting
  if (!resting) return []
  if (resting.kind === 'long') {
    const passed = Math.max(0, time - resting.at)
    if (resting.watching) {
      resting.watched += passed
      if (resting.watched >= MOST_WATCH) resting.watching = false
    }
    resting.exerted += moved
    resting.at = time
    if (resting.exerted >= MOST_EXERTION) return [{ text: `walks an hour: ${interruptRest(state)}.` }]
  }
  resting.at = time
  if (restedBy(resting, time) < resting.needs) return []
  return [finish(state, time)]
}

/** A rest whose time is up gives its benefits. */
function finish(state: State, time: number): Logged {
  const resting = state.resting!
  state.resting = null
  if (resting.kind === 'short') {
    const regained = heal(state, resting.healed)
    const more = shortBenefits(state)
    return { text: `finishes a Short Rest, an hour on, regaining ${regained} Hit Points${more.map(each => ` and ${each}`).join('')}.` }
  }
  state.longRestEnded = time
  state.traveled = 0
  state.hp.value = state.hp.max
  state.deathSaves = { successes: 0, failures: 0 }
  state.stable = false
  state.exhaustion = Math.max(0, state.exhaustion - 1)
  if (state.slots) state.slots.spent = 0
  if (state.hitDice) state.hitDice.spent = 0
  longRested(state)
  state.effects = []
  // Temporary Hit Points last until they are spent or a Long Rest is finished.
  Object.assign(state, { prone: false, grappled: null, distracted: null, helped: null, tempHp: 0 })
  return { text: `finishes a Long Rest, ${hours(resting.needs)} on.` }
}

/** A Short Rest's benefits but the Hit Point Dice: Pact Magic slots back, and the features a Short Rest recharges. */
function shortBenefits(state: State): string[] {
  const pact = state.slots?.pact && state.slots.spent > 0
  if (pact && state.slots) state.slots.spent = 0
  return [...(pact ? ['its Pact Magic slots'] : []), ...shortRested(state)]
}

/** So many seconds of game time pass at once (a rest): what lasts runs down, and what that does (see above). */
export function passTime(state: State, seconds: number, rng: Rng): Logged[] {
  const rounds = Math.floor(seconds / ROUND_SECONDS)
  if (rounds <= 0 || state.dead) return []
  const lines: Logged[] = []
  // Dying, it makes its death saves until it is Stable, back up, or dead.
  for (let round = 0; round < rounds && statusOf(state) === 'down' && !state.stable; round++) {
    const saved = deathSave(state, rng)
    if (saved) lines.push(saved)
  }
  // What lasts runs down; what lasts only to a turn's start or end, and a spell cast over time, end or are done.
  state.effects = state.effects.flatMap(effect => {
    if (!effect.until && (effect.roundsLeft === null || effect.roundsLeft > rounds)) {
      return [{ ...effect, roundsLeft: effect.roundsLeft === null ? null : effect.roundsLeft - rounds }]
    }
    lines.push(effect.casting && !effect.until ? castingDone(state, effect.casting) : { text: `is no longer under ${effect.name}.` })
    return []
  })
  if (state.rage) {
    state.rage = null
    lines.push({ text: 'stops raging.' })
  }
  Object.assign(state, { distracted: null, helped: null, sapped: null, slowed: null, vexing: null, lastHit: null })
  lines.push(...burnLights(state, rounds))
  if (state.busy) {
    state.busy.roundsLeft = Math.max(1, state.busy.roundsLeft - rounds + 1)
    lines.push(...gearRound(state))
  }
  fit(state)
  return lines
}

/**
 * A rest under way is interrupted (by Initiative, damage, a spell other than a cantrip, an hour's exertion, or by its
 * character stopping): what that comes to in words to follow its name, or null for none under way. A Short Rest gives
 * nothing, the dice rolled not spent; a Long Rest rested an hour or more gives a Short Rest's benefits, and may be resumed.
 */
export function interruptRest(state: State): string | null {
  const resting = state.resting
  if (!resting) return null
  state.resting = null
  if (resting.kind === 'short') {
    if (state.hitDice) state.hitDice.spent -= resting.spent
    return 'its Short Rest is interrupted'
  }
  const before = restedBy(resting, resting.at)
  state.paused = { before, interruptions: resting.interruptions + 1, watched: resting.watched }
  if (before < HOUR) return 'its Long Rest is interrupted, and may be resumed'
  const more = shortBenefits(state)
  return `its Long Rest is interrupted, and may be resumed; it has a Short Rest's benefits${more.map(each => `, ${each}`).join('')}`
}
