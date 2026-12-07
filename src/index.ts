/**
 * The Realms of the Fifth System game system, from the System Reference Document 5.2.1. Every rule the
 * server plays lives in this folder; nothing outside it knows one.
 */
import type { GameSystem } from '@crit-fumble/core-engine/types/system/system'
import { carry } from './rules/character/carry.ts'
import { COMPENDIUM } from './config/compendium.ts'
import { creatures } from './rules/documents/creatures.ts'
import { walk } from './rules/character/creation.ts'
import { MONSTERS_PACK } from './rules/documents/actors.ts'
import { EQUIPMENT_PACK, SPELLS_PACK } from './rules/documents/item-packs.ts'
import { documents } from './rules/documents/documents.ts'
import { PREGENS } from './config/pregens.ts'
import type { Sheet } from './types/character.ts'
import type { State } from './types/state.ts'
import { buildSheet, describe } from './rules/character/sheet.ts'
import { actions } from './rules/combat/actions.ts'
import { PLAYED_SPELLS } from './rules/magic/spells/entries.ts'
import { environment } from './rules/movement/environment.ts'
import { senses } from './rules/movement/senses.ts'
import { travel } from './rules/movement/travel.ts'
import { walking } from './rules/movement/walking.ts'
import { SETTINGS } from './config/settings.ts'
import { stateOf } from './rules/character/state.ts'
import { stateWith, systemOf } from './rules/documents/actor-data.ts'
import { effectsOf, stateWithEffects } from './rules/documents/actor-effects.ts'
import { currencyOf, itemsOf, stateWithItems } from './rules/documents/actor-items.ts'
import { GRID, GRID_PRESETS, ROUND_SECONDS } from './rules/movement/movement.ts'
import { START_FIELDS } from './config/start.ts'

/** The attribution the SRD's license requires, word for word. A client shows it wherever SRD content is shown. */
const ATTRIBUTION =
  'This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, ' +
  'available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 ' +
  'International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.'

const bag = (value: unknown): Record<string, unknown> => (value && typeof value === 'object' ? (value as Record<string, unknown>) : {})

export const srd52: GameSystem<State, Sheet> = {
  info: { id: 'srd-5.2.1', label: 'Realms of the Fifth System', attribution: ATTRIBUTION },
  grid: GRID,
  roundSeconds: ROUND_SECONDS,
  movement: walking,
  actions,
  startFields: START_FIELDS,
  compendium: COMPENDIUM,
  creatures,
  senses,
  environment,
  travel,
  gridPresets: GRID_PRESETS,
  carry,
  settings: SETTINGS,
  characters: {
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
  },
  documents,
  packs: [MONSTERS_PACK, EQUIPMENT_PACK, SPELLS_PACK],
}
