/**
 * What the 5e system's character choices are made from, read out of the SRD's data: a class's spell
 * list, the options a trait or feature offers, the weapons a class may use, a tool's variants,
 * and the items a starting kit names. The tables written here by hand cite their SRD sections.
 */
import type { CreationChoice, ScoreMethod } from '@crit-fumble/core-engine/types/creation'
import { CLASSES, EQUIPMENT, FEATS, LANGUAGES, SKILLS, SPELLS } from '../../config/compendium.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability, ArmorData, ClassData, Item, SpellData, WeaponData } from '../../types/sources.ts'

/** "Character Creation", Step 3, Generate Your Scores: the Standard Array, and the Point Cost's 27 points and costs. */
export const SCORE_METHODS: Readonly<Record<string, ScoreMethod>> = {
  'standard-array': { id: 'standard-array', label: 'Standard Array', values: [15, 14, 13, 12, 10, 8], budget: null, costs: null, min: 8, max: 15 },
  'point-cost': {
    id: 'point-cost', label: 'Point Cost', values: null, budget: 27, min: 8, max: 15,
    costs: { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 },
  },
}

/** "Character Creation", Step 2, Choose Languages: every character knows Common and two other Standard Languages. */
export const LANGUAGES_CHOSEN = 2
/** The Wizard's Spellbook: it starts with six level 1 Wizard spells. */
export const SPELLBOOK_SPELLS = 6
/** The Cleric's Thaumaturge and the Druid's Magician each know one extra cantrip. */
export const EXTRA_CANTRIP_ORDERS = ['Thaumaturge', 'Magician']
/** "Ability Scores and Modifiers": no score above 20 at Level 1. */
export const SCORE_MOST = 20

export const modifier = (score: number): number => Math.floor((score - 10) / 2)
export const signed = (n: number): string => (n >= 0 ? `+${n}` : `−${Math.abs(n)}`)

export const classNamed = (name: string): ClassData | undefined => CLASSES.find(each => each.name === name)
export const featNamed = (name: string) => FEATS.find(each => each.name === name)

/** A class's spells of a level, by name. */
export const classSpells = (className: string, level: number): SpellData[] =>
  SPELLS.filter(spell => spell.level === level && spell.classes.includes(className))

export const spellChoice = (spell: SpellData): CreationChoice => ({
  id: spell.name, label: spell.name, note: `${spell.level === 0 ? 'Cantrip' : `Level ${spell.level}`} ${spell.school}`, text: spell.text,
})
export const plainChoice = (name: string, note?: string, text?: string[]): CreationChoice => ({
  id: name, label: name, ...(note ? { note } : {}), ...(text ? { text } : {}),
})
export const abilityChoices = (abilities: readonly string[] = ABILITIES): CreationChoice[] => abilities.map(ability => plainChoice(ability))
export const skillChoices = (names: readonly string[] = SKILLS.map(skill => skill.name)): CreationChoice[] =>
  names.map(name => plainChoice(name, SKILLS.find(skill => skill.name === name)?.ability, SKILLS.find(skill => skill.name === name)?.text))

/** The languages a character may choose: the Standard Languages but Common, or with `rare` the Rare ones too. */
export const languageChoices = (rare = false): CreationChoice[] =>
  LANGUAGES.filter(each => each.name !== 'Common' && (rare || each.rarity === 'Standard')).map(each => plainChoice(each.name, each.rarity))

/**
 * The options a trait or a feature's text offers as bold names opening its paragraphs, each with
 * the paragraphs after it until the next: "**Forest Gnome.** You know …".
 */
export function optionsIn(text: readonly string[]): { name: string; text: string[] }[] {
  const found: { name: string; text: string[] }[] = []
  for (const paragraph of text) {
    const named = /^\*{2,3}([^*]+?)\.\*{2,3}\s*(.*)$/.exec(paragraph)
    if (named) found.push({ name: named[1]!.replace(/\s*\([^)]*\)$/, '').trim(), text: [paragraph] })
    else found.at(-1)?.text.push(paragraph)
  }
  return found
}

/** The spells a passage names in italic, by name: "You know the _Minor Illusion_ cantrip." */
export const spellsNamedIn = (text: readonly string[]): SpellData[] => {
  const named = new Set(text.flatMap(each => [...each.matchAll(/_([^_]+)_/g)].map(found => found[1]!.trim())))
  return SPELLS.filter(spell => named.has(spell.name))
}

/** A name without the note in parentheses that ends it: "Dagger (silvered)" is "Dagger". */
export function withoutNote(name: string): string {
  const open = name.indexOf('(')
  return open >= 0 && name.endsWith(')') ? name.slice(0, open).trimEnd() : name
}

/** A tool's variants, from its "**Variants:**" line: "Dice (1 SP), dragonchess (1 GP)". */
export function toolVariants(name: string): string[] {
  const tool = EQUIPMENT.tools.find(each => each.name === name)
  const line = tool?.text.find(each => each.startsWith('**Variants:**'))
  if (!line) return []
  return line.replace('**Variants:**', '').split(/,\s*(?![^(]*\))/).map(each => withoutNote(each.trim()))
    .map(each => each.charAt(0).toUpperCase() + each.slice(1)).filter(Boolean)
}

/** The Artisan's Tools: the tools before Disguise Kit in the SRD's Tools, which lists them first. */
export const artisansTools = (): string[] => {
  const end = EQUIPMENT.tools.findIndex(each => each.name === 'Disguise Kit')
  return EQUIPMENT.tools.slice(0, end < 0 ? undefined : end).map(each => each.name)
}

/** An item a kit names, singular or plural, found among the weapons and armor; null for gear, tools and the rest. */
export function resolveItem(item: Item): { weapon: WeaponData } | { armor: ArmorData } | null {
  const forms = [item.name, item.name.replace(/es$/, ''), item.name.replace(/s$/, '')]
  const weapon = EQUIPMENT.weapons.find(each => forms.includes(each.name))
  if (weapon) return { weapon }
  const armor = EQUIPMENT.armor.find(each => forms.includes(each.name))
  return armor ? { armor } : null
}

/** Whether a class's Weapon Proficiencies cover a weapon: "Simple and Martial weapons", or Martial ones with certain properties. */
export const proficientWith = (classData: ClassData, weapon: WeaponData): boolean => proficientByText(classData.weapons, weapon)

/** Whether Weapon Proficiencies in a class's words (a sheet keeps them) cover a weapon. */
export function proficientByText(text: string, weapon: WeaponData): boolean {
  if (weapon.category === 'Simple') return /Simple/.test(text)
  if (!/Martial/.test(text)) return false
  const lead = 'Martial weapons that have the '
  const from = text.indexOf(lead)
  const to = from < 0 ? -1 : text.indexOf(' property', from + lead.length)
  if (to < 0) return true
  const only = text.slice(from + lead.length, to)
  const properties = only.split(/ or /).map(each => each.trim())
  return weapon.properties.some(property => properties.some(wanted => property.startsWith(wanted)))
}

/** Whether a class's Armor Training covers an armor's category. */
export const trainedIn = (classData: ClassData, armor: ArmorData): boolean => trainedByText(classData.armor, armor)

/** Whether Armor Training in a class's words (a sheet keeps them) covers an armor's category. */
export const trainedByText = (text: string, armor: ArmorData): boolean =>
  armor.category === 'Shield' ? /Shields/.test(text) : new RegExp(armor.category).test(text)

/** How many kinds of weapon a class masters at Level 1: its table's column, or its Weapon Mastery feature's words. */
export function masteries(classData: ClassData): number {
  const column = Number(classData.levels[0]?.columns['Weapon Mastery'])
  if (column) return column
  const feature = classData.features.find(each => each.level === 1 && each.name === 'Weapon Mastery')
  const word = /mastery properties of (two|three|four) kinds/.exec(feature?.text.join(' ') ?? '')?.[1]
  return word ? { two: 2, three: 3, four: 4 }[word]! : 0
}

/** The weapons a class may master: those it is proficient with, Melee ones alone for a Barbarian, whose feature says so. */
export function masterable(classData: ClassData): WeaponData[] {
  const feature = classData.features.find(each => each.level === 1 && each.name === 'Weapon Mastery')
  const meleeOnly = /Simple or Martial Melee weapons/.test(feature?.text.join(' ') ?? '')
  return EQUIPMENT.weapons.filter(weapon => proficientWith(classData, weapon) && (!meleeOnly || weapon.kind === 'Melee'))
}

/** A class's spellcasting ability, as its Spellcasting or Pact Magic feature names it; null for a class that casts none at Level 1. */
export function castingAbility(classData: ClassData): Ability | null {
  const feature = classData.features.find(each => each.level === 1 && /^(Spellcasting|Pact Magic)$/.test(each.name))
  const named = /(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) is your spellcasting ability/.exec(feature?.text.join(' ') ?? '')
  return (named?.[1] as Ability | undefined) ?? null
}

/** A number from a class's Level 1 row, or 0 for a dash or a column it has not. */
export const levelOne = (classData: ClassData, column: string): number => Number(classData.levels[0]?.columns[column]) || 0
