/**
 * The SRD 5.2.1's data (data/*.json, written by tools/srd/parse.ts from the SRD's text) as the
 * engine's compendium: each kind's entries with their text and the fields read from it.
 */
import { readFileSync } from 'node:fs'
import type { CompendiumEntry, CompendiumKind } from '@crit-fumble/core-engine/types/system/info'
import type { Compendium } from '@crit-fumble/core-engine/types/system/system'
import { coverageOf } from './coverage.ts'
import type {
  AlignmentData, BackgroundData, ClassData, EquipmentData, FeatData, GlossaryData, InvocationData, LanguageData, MagicItemData, MonsterData,
  RulesSectionData, SkillData, SpeciesData, SpellData, SubclassData,
} from '../types/sources.ts'

const read = <T>(kind: string): T => JSON.parse(readFileSync(new URL(`./data/${kind}.json`, import.meta.url), 'utf8')) as T

export const SKILLS = read<SkillData[]>('skills')
export const LANGUAGES = read<LanguageData[]>('languages')
export const ALIGNMENTS = read<AlignmentData[]>('alignments')
export const INVOCATIONS = read<InvocationData[]>('invocations')
export const SPECIES = read<SpeciesData[]>('species')
export const BACKGROUNDS = read<BackgroundData[]>('backgrounds')
export const CLASSES = read<ClassData[]>('classes')
export const FEATS = read<FeatData[]>('feats')
export const SPELLS = read<SpellData[]>('spells')
export const EQUIPMENT = read<EquipmentData>('equipment')
export const MONSTERS = read<MonsterData[]>('monsters')
const GLOSSARY = read<GlossaryData[]>('glossary')
export const RULES = read<RulesSectionData[]>('rules')
const SUBCLASSES = read<SubclassData[]>('subclasses')
const MAGIC_ITEMS = read<MagicItemData[]>('magic-items')

/** An id from a name, as the SRD parsers make one (tools/srd/text.ts) and dnd5e makes its identifiers. */
export const entryId = (name: string): string => name.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

type Entryish = { id: string; name: string; page: number; text?: string[] }

/** A kind's entries as the compendium shows them: each one's name, page and text, every other field it has, and how much of it plays (config/coverage.ts). */
const entries = (kind: string, list: readonly Entryish[]): CompendiumEntry[] =>
  list.map(({ id, name, page, text, ...fields }) => ({ id, name, page, text: text ?? [], fields, coverage: coverageOf(kind, id) }))

/** Each class's features, and each subclass's, one entry a feature: "Barbarian, Level 1: Rage". */
const features = (owners: readonly { id: string; name: string; page: number; features: { level: number; name: string; text: string[] }[] }[]): Entryish[] =>
  owners.flatMap(owner => owner.features.map(feature => ({
    id: `${owner.id}-${feature.level}-${entryId(feature.name)}`, name: `${owner.name}, Level ${feature.level}: ${feature.name}`,
    page: owner.page, text: feature.text,
  })))

/** Each species' traits, one entry a trait: "Dwarf: Dwarven Toughness". */
const traits = SPECIES.flatMap(species => species.traits.map(trait => ({
  id: `${species.id}-${entryId(trait.name)}`, name: `${species.name}: ${trait.name}`, page: species.page, text: trait.text,
})))

const KINDS: { id: string; label: string; entries: CompendiumEntry[] }[] = [
  { id: 'rules', label: 'Rules', entries: entries('rules', RULES) },
  { id: 'glossary', label: 'Rules Glossary', entries: entries('glossary', GLOSSARY) },
  { id: 'species', label: 'Species', entries: entries('species', SPECIES) },
  { id: 'species-traits', label: 'Species Traits', entries: entries('species-traits', traits) },
  { id: 'backgrounds', label: 'Backgrounds', entries: entries('backgrounds', BACKGROUNDS) },
  { id: 'classes', label: 'Classes', entries: entries('classes', CLASSES) },
  { id: 'class-features', label: 'Class Features', entries: entries('class-features', features(CLASSES)) },
  { id: 'subclasses', label: 'Subclasses', entries: entries('subclasses', SUBCLASSES) },
  { id: 'subclass-features', label: 'Subclass Features', entries: entries('subclass-features', features(SUBCLASSES)) },
  { id: 'feats', label: 'Feats', entries: entries('feats', FEATS) },
  { id: 'invocations', label: 'Eldritch Invocations', entries: entries('invocations', INVOCATIONS) },
  { id: 'skills', label: 'Skills', entries: entries('skills', SKILLS) },
  { id: 'languages', label: 'Languages', entries: entries('languages', LANGUAGES) },
  { id: 'alignments', label: 'Alignments', entries: entries('alignments', ALIGNMENTS) },
  { id: 'spells', label: 'Spells', entries: entries('spells', SPELLS) },
  { id: 'weapons', label: 'Weapons', entries: entries('weapons', EQUIPMENT.weapons) },
  { id: 'armor', label: 'Armor', entries: entries('armor', EQUIPMENT.armor) },
  { id: 'tools', label: 'Tools', entries: entries('tools', EQUIPMENT.tools) },
  { id: 'gear', label: 'Adventuring Gear', entries: entries('gear', EQUIPMENT.gear) },
  { id: 'magic-items', label: 'Magic Items', entries: entries('magic-items', MAGIC_ITEMS) },
  { id: 'monsters', label: 'Monsters', entries: entries('monsters', MONSTERS) },
]

export const COMPENDIUM: Compendium = {
  kinds: KINDS.map(({ id, label, entries }): CompendiumKind => ({ id, label, count: entries.length })),
  entries: kind => KINDS.find(each => each.id === kind)?.entries ?? [],
}
