/**
 * What play made of a character or a creature, carried onto a state made afresh from a changed sheet
 * or stat block (owner, 2026-11-27): an edit, or a rule set right, heals nothing and gives nothing
 * back, as a Foundry actor's sheet and its Hit Points are one document. The new sheet says what it is;
 * play says what has happened to it.
 *
 * - Hit Points it lost stay lost: a higher maximum adds only what it gained, a lower one never takes it
 *   from up to 0, and one at 0 stays there.
 * - Spell slots, Hit Point Dice and its features' uses stay spent, up to what the new sheet has.
 * - What lasts on it and what was done to it carry over whole: effects, conditions, Exhaustion, death
 *   saves, Temporary Hit Points, a Rage, what it took this turn, and who it holds or is held by.
 * - What it carries, holds and wears carries over while its sheet gives it the same things; a sheet
 *   that changed its gear starts it as the new gear does.
 */
import { fit } from '../equipment/gear.ts'
import type { State } from '../../types/state.ts'

/** What play changes of a state and the sheet never gives: these carry over as they are. */
const PLAYED = [
  'exhaustion', 'effects', 'deathSaves', 'stable', 'dead', 'busy', 'handled', 'attacked', 'reactionSpent', 'prone', 'stoodUp', 'grappled',
  'distracted', 'helped', 'refused', 'resting', 'paused', 'longRestEnded', 'traveled', 'travelPace', 'lights', 'hoodDown', 'tempHp', 'heroic', 'savageUsed',
  'rage', 'inspired', 'sneakUsed', 'marking',
  'lastHit', 'hexing', 'sapped', 'slowed', 'vexing', 'conditions',
] as const satisfies readonly (keyof State)[]

const spent = (most: number, used: number | undefined): number => Math.min(most, used ?? 0)

export function carry(played: State, fresh: State): State {
  const state: State = structuredClone(fresh)
  const carried = state as Record<string, unknown>
  for (const key of PLAYED) if (key in played) carried[key] = structuredClone(played[key])
  const lost = Math.max(0, played.hp.max - played.hp.value)
  state.hp = { max: fresh.hp.max, value: played.hp.value <= 0 ? 0 : Math.max(1, fresh.hp.max - lost) }
  if (state.slots && played.slots) {
    state.slots = { ...state.slots, spent: spent(state.slots.most, played.slots.spent), ...(played.slots.thisTurn ? { thisTurn: true } : {}) }
  }
  if (state.hitDice && played.hitDice) state.hitDice = { ...state.hitDice, spent: spent(state.hitDice.most, played.hitDice.spent) }
  if (state.uses) {
    for (const [name, use] of Object.entries(state.uses)) state.uses[name] = { ...use, spent: spent(use.most, played.uses?.[name]?.spent) }
  }
  if (state.pool !== undefined && played.pool !== undefined) state.pool = Math.min(state.pool, played.pool)
  const names = (each: State): string => JSON.stringify(each.gear.map(item => item.name).sort())
  if (names(played) === names(fresh)) {
    state.gear = structuredClone(played.gear)
    state.hands = { ...played.hands }
    state.worn = played.worn
  }
  fit(state)
  return state
}
