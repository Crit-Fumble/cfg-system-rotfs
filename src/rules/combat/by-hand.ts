/**
 * What a Game Master changes on a character or a creature by hand, as a Foundry GM edits an actor
 * (owner, 2026-11-27): its Hit Points and Temporary Hit Points set to a number, and what it carries,
 * given or taken away. Each says so in the game log. Hit Points set to 0 bring a character down,
 * Unconscious and Prone, and a monster dies, as the SRD's 0 Hit Points do; set above 0, one down or
 * dead is up again.
 */
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import { fit, givenItem } from '../equipment/gear.ts'
import type { State } from '../../types/state.ts'

/** The pools a Game Master sets by hand, by the short names of their bars. */
export const BY_HAND = [{ short: 'HP', label: 'Hit Points' }, { short: 'Temp', label: 'Temporary Hit Points' }] as const

/** The most of anything a Game Master gives at once. */
const MOST_GIVEN = 999

export function setBar(state: State, short: string, value: number): { logged: Logged[] } | { refused: string } {
  if (!Number.isInteger(value) || value < 0) return { refused: 'That is not a whole number of 0 or more.' }
  if (short === 'Temp') {
    state.tempHp = value
    return { logged: [{ text: value ? `has ${value} Temporary Hit Points now.` : 'has no Temporary Hit Points now.' }] }
  }
  if (short !== 'HP') return { refused: 'That bar is not set by hand.' }
  const to = Math.min(value, state.hp.max)
  const before = Math.max(0, state.hp.value)
  if (to === before && !state.dead) return { logged: [] }
  state.hp.value = to
  if (to === 0) {
    if (state.monster) {
      state.dead = true
      return { logged: [{ text: 'is brought to 0 Hit Points, and dies.' }] }
    }
    state.deathSaves = { successes: 0, failures: 0 }
    state.stable = false
    state.prone = true
    return { logged: [{ text: 'is brought to 0 Hit Points, and falls Unconscious.' }] }
  }
  state.dead = false
  if (before === 0) {
    state.deathSaves = { successes: 0, failures: 0 }
    state.stable = false
  }
  return { logged: [{ text: `has ${to} of ${state.hp.max} Hit Points now.` }] }
}

export function give(state: State, name: string, count: number): { logged: Logged[] } | { refused: string } {
  const item = name.trim()
  if (!item || !Number.isInteger(count) || count === 0 || Math.abs(count) > MOST_GIVEN) return { refused: 'Give or take a whole number of something named.' }
  const carried = state.gear.find(each => each.name.toLowerCase() === item.toLowerCase())
  if (count > 0) {
    if (carried) carried.count += count
    else state.gear.push(givenItem(item, count, state.training ?? null))
    return { logged: [{ text: `is given ${count === 1 ? item : `${count} × ${item}`}.` }] }
  }
  if (!carried) return { refused: `It carries no ${item}.` }
  const taken = Math.min(carried.count, -count)
  carried.count -= taken
  if (carried.count === 0) {
    state.gear = state.gear.filter(each => each !== carried)
    const { main, off } = state.hands
    state.hands = { main: main === carried.name ? null : main, off: off === carried.name ? null : off, both: main === carried.name ? false : state.hands.both }
    if (state.worn === carried.name) state.worn = null
    if (state.busy?.item === carried.name) state.busy = null
    fit(state)
  }
  return { logged: [{ text: `has ${taken === 1 ? carried.name : `${taken} × ${carried.name}`} taken away.` }] }
}
