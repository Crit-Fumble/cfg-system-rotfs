/**
 * A game's characters by these rules: the creation form and the sheet it builds, a sheet's state in play, and the actor
 * document a state is kept in and read back from (index.ts hands it to the engine as the system's characters).
 */
import type { GameSystem } from '@crit-fumble/core-engine/types/system/system'
import { PREGENS } from '../../config/pregens.ts'
import type { Sheet } from '../../types/character.ts'
import type { State } from '../../types/state.ts'
import { PLAYED_SPELLS } from '../magic/spells/entries.ts'
import { stateWith, systemOf } from '../documents/actor-data.ts'
import { effectsOf, stateWithEffects } from '../documents/actor-effects.ts'
import { currencyOf, itemsOf, stateWithItems } from '../documents/actor-items.ts'
import { walk } from './creation.ts'
import { buildSheet, describe } from './sheet.ts'
import { stateOf } from './state.ts'

const bag = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})

export const characters: GameSystem<State, Sheet>['characters'] = {
  form(options, answers) {
    const { parts, issues } = walk(options, answers)
    return { parts, issues }
  },
  build(options, answers) {
    const { issues, choices } = walk(options, answers)
    return choices ? { sheet: buildSheet(choices) } : { issues }
  },
  describe,
  state: sheet => stateOf(sheet, PLAYED_SPELLS),
  actor: (state, sheet, before = {}) => ({
    system: { ...systemOf(state, sheet), currency: currencyOf(state) }, items: itemsOf(state, sheet, before.items), effects: effectsOf(state, before.effects),
  }),
  fromActor: (state, actor) => stateWithEffects(stateWithItems(stateWith(state, actor.system), actor.items, bag(actor.system).currency), actor.effects),
  pregens: PREGENS,
}
