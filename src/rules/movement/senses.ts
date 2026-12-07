/**
 * Vision and Light for the Realms of the Fifth System rules (SRD 5.2.1, Rules Glossary "Darkvision", "Blindsight",
 * "Truesight", "Blinded", "Invisible" and "Hide"; Equipment, "Candle", "Lamp", "Lantern, Bullseye",
 * "Lantern, Hooded" and "Torch"): what a character or a creature sees with, from its species'
 * Darkvision trait as its lineage may lengthen it (a Drow's 120 feet) or its stat block's Senses, and
 * whether it is Blinded; whether it is seen only by those who see the invisible, Invisible; and the
 * light it sheds from the lit light in its hands, a Torch and the like (rules/equipment/lights.ts).
 *
 * One hidden has the Invisible condition while hidden; the engine keeps who is hidden, and the attack
 * edges it gives follow from sight (rules/combat/attacks.ts).
 */
import type { SenseRules } from '@crit-fumble/core-engine/types/system/system'
import { SPECIES } from '../../config/compendium.ts'
import { conditionsOf } from '../combat/conditions.ts'
import { shedLight } from '../equipment/lights.ts'
import type { Sheet } from '../../types/character.ts'
import type { State } from '../../types/state.ts'

type Ranges = { darkvision: number; blindsight: number; truesight: number }

/** The ranges of Darkvision, Blindsight and Truesight a text gives, in feet ("Darkvision 120 ft.; Passive Perception 20", "a range of 60 feet"). */
export function sensesIn(text: string): Ranges {
  const range = (sense: string): number => Number(new RegExp(`${sense}[^0-9;]*?(\\d+) (?:ft|feet)`, 'i').exec(text)?.[1] ?? 0)
  return { darkvision: range('Darkvision'), blindsight: range('Blindsight'), truesight: range('Truesight') }
}

/** A character's senses from its sheet: its species' Darkvision, as far as its lineage takes it ("The range of your Darkvision increases to 120 feet"). */
export function sheetSenses(sheet: Pick<Sheet, 'features' | 'species' | 'lineage'>): Ranges {
  const own = sensesIn(sheet.features.find(feature => feature.name === 'Darkvision')?.text.join(' ') ?? '')
  const rows = SPECIES.find(species => species.name === sheet.species)?.tables.flatMap(table => table.rows) ?? []
  const lineage = rows.find(row => row[0] === sheet.lineage)?.slice(1).join(' ') ?? ''
  const longer = Number(/Darkvision increases to (\d+) feet/.exec(lineage)?.[1] ?? 0)
  return { ...own, darkvision: Math.max(own.darkvision, longer) }
}

export const senses: SenseRules<State> = {
  senses: state => ({
    darkvision: state.senses?.darkvision ?? 0, blindsight: state.senses?.blindsight ?? 0, truesight: state.senses?.truesight ?? 0,
    blinded: conditionsOf(state).has('blinded'),
  }),
  invisible: state => conditionsOf(state).has('invisible'),
  shines: shedLight,
}
