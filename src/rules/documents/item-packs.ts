/**
 * The SRD's equipment and spells as packs of dnd5e Items (owner, 2026-11-30: doc sheets, Compendium Packs), as Foundry's 5e
 * system ships its items and spells packs: each Item as rules/documents/actor-items.ts writes one a character carries or casts, with the
 * SRD's words as its description, so one imported into a world, dropped on a token or onto a character's sheet is the same
 * thing play gives by its name.
 */
import type { WorldDocument } from '@crit-fumble/core-engine/types/documents'
import type { DocumentPack } from '@crit-fumble/core-engine/types/system/system'
import { packItem } from './actor-items.ts'
import { COMPENDIUM } from '../../config/compendium.ts'

const packed = (kind: 'gear' | 'spell', kinds: readonly string[]): WorldDocument[] =>
  kinds.flatMap(each => COMPENDIUM.entries(each)).map(entry => ({ ...packItem(kind, entry.name, entry.text), img: null, folder: null, sort: 0 }))

export const EQUIPMENT_PACK: DocumentPack = {
  id: 'srd52.equipment', label: 'Equipment (SRD 5.2.1)', type: 'Item', documents: packed('gear', ['weapons', 'armor', 'tools', 'gear']),
}
export const SPELLS_PACK: DocumentPack = { id: 'srd52.spells', label: 'Spells (SRD 5.2.1)', type: 'Item', documents: packed('spell', ['spells']) }
