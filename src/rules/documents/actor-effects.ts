/**
 * A character's conditions as the ActiveEffects a dnd5e Actor holds them by (owner, 2026-11-29), and back: each condition a
 * Game Master or a rule set on it, and Prone, an effect with that status, its id dnd5e's own for it (`dnd5e<condition>`,
 * as dnd5e's staticID pads it), so Foundry's token HUD shows it lit. Grappled is written as play holds it, by whom, and not
 * read; Exhaustion is the Actor's level, not an effect. An effect PlayTable does not write stays as it was.
 */
import type { ConditionId } from '../../types/combat.ts'
import type { State } from '../../types/state.ts'
import { CONDITIONS, setCondition, SETTABLE } from '../combat/conditions.ts'

type Bag = Record<string, unknown>
const bag = (value: unknown): Bag => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Bag) : {})

/** dnd5e's id for a condition's effect: `dnd5e` and the condition, cut or padded with zeros to Foundry's sixteen letters. */
export const effectId = (id: string): string => `dnd5e${id}`.slice(0, 16).padEnd(16, '0')

/** The conditions a character's Actor shows as effects. */
const shownOf = (state: State): ConditionId[] => [...new Set<ConditionId>([
  ...(state.conditions ?? []) as ConditionId[], ...(state.prone ? ['prone' as const] : []), ...(state.grappled ? ['grappled' as const] : []),
])]

const statusOf = (effect: Bag): string | null => {
  const statuses = Array.isArray(effect.statuses) ? effect.statuses : []
  return statuses.length === 1 && typeof statuses[0] === 'string' ? statuses[0] : null
}

/** A character's conditions as ActiveEffects, over the effects its Actor had: theirs as play holds them, and every other kept. */
export function effectsOf(state: State, before: readonly unknown[] = []): Bag[] {
  const ours = new Set(SETTABLE.map(effectId).concat(effectId('grappled')))
  const kept = before.map(bag).filter(effect => !ours.has(String(effect._id)))
  const shown = shownOf(state).map(id => {
    const was = before.map(bag).find(effect => effect._id === effectId(id))
    return { ...was, _id: effectId(id), name: CONDITIONS[id].name, statuses: [id], changes: [], disabled: false, transfer: false }
  })
  return [...shown, ...kept]
}

/**
 * A state with the conditions its Actor's effects show read over it: a status turned on or off there is set or cleared as a
 * Game Master sets one by hand (rules/combat/conditions.ts setCondition), what follows from it following.
 */
export function stateWithEffects(state: State, effects: unknown): State {
  if (!Array.isArray(effects)) return state
  const on = new Set(effects.map(bag).filter(effect => effect.disabled !== true).map(statusOf).filter((id): id is string => id !== null))
  const next = structuredClone(state)
  for (const id of SETTABLE) setCondition(next, id, on.has(id))
  return next
}
