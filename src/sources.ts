/**
 * The shapes of the System Reference Document 5.2.1's data, as tools/srd/parse.ts writes it to
 * data/*.json from the SRD's own text. Nobody edits that JSON: a correction goes in
 * tools/srd/fixes.json and the parsers run again. Every entry keeps its text as the SRD prints it,
 * paragraph by paragraph, with **bold**, ***bold italic*** and _italic_ marked, and the page it is
 * on; the fields beside it are what the parsers read out of that text.
 */

export const ABILITIES = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'] as const
export type Ability = (typeof ABILITIES)[number]

/** What every entry has. */
export type Entry = { id: string; name: string; page: number; text: string[] }

/** A named part of an entry: a species' trait, a feat's benefit, a class's feature. */
export type Trait = { name: string; text: string[] }

export type Table = { title: string; columns: string[]; rows: string[][] }

/** Something carried: how many, and its name as the SRD writes it, with what the SRD puts in brackets after it. */
export type Item = { count: number; name: string; note: string | null }

/** A skill, the ability it uses, and the SRD's examples of its uses. */
export type SkillData = { id: string; name: string; ability: Ability; text: string[]; page: number }

/** A language, Standard or Rare, from the Language tables in "Character Creation". */
export type LanguageData = { id: string; name: string; rarity: 'Standard' | 'Rare'; page: number; text: string[] }

/** One of the nine alignments, with its abbreviation. */
export type AlignmentData = { id: string; name: string; abbreviation: string; page: number; text: string[] }

/** A Warlock's Eldritch Invocation, with its prerequisite and the Warlock level that asks for, 1 when it names none. */
export type InvocationData = Entry & { prerequisite: string | null; level: number; repeatable: boolean }

/** A choice of starting equipment, each option a set of items and coins in GP. */
export type StartingEquipment = { label: string; items: Item[]; gp: number }[]

export type BackgroundData = Entry & {
  /** The three abilities: one +2 and another +1, or all three +1, none past 20. */
  abilities: Ability[]
  /** The Origin feat, by name, and its option where the SRD names one, as Magic Initiate's spell list. */
  feat: { name: string; option: string | null }
  skills: string[]
  /** The tool, or the kind of tool to choose one of. */
  tool: { name: string; choose: boolean }
  equipment: StartingEquipment
}

export type SpeciesData = Entry & {
  creatureType: string
  /** The sizes a character of it may be, and the heights the SRD gives. */
  sizes: { size: string; height: string }[]
  speed: number
  traits: Trait[]
  /** The tables its traits choose from. */
  tables: Table[]
}

export const FEAT_CATEGORIES = ['Origin', 'General', 'Fighting Style', 'Epic Boon'] as const
export type FeatData = Entry & {
  category: (typeof FEAT_CATEGORIES)[number]
  prerequisite: string | null
  repeatable: boolean
  benefits: Trait[]
}

/** A definition of the Rules Glossary, with the tag its title gives it: "Condition", "Action", "Hazard", "Area of Effect", "Attitude". */
export type GlossaryData = Entry & { tag: string | null }

/** A table as the SRD prints it: its title, its columns' headings, and its rows of cells as printed. */
export type TableData = { title: string; columns: string[]; rows: string[][] }

/**
 * A section of a chapter of rules, or a part of one ("Combat: Mounted Combat"), the chapter it is in, and the tables printed in
 * it (the Spellcasting Services and Hirelings prices among them).
 */
export type RulesSectionData = Entry & { chapter: string; tables?: TableData[] }

/** A class's subclass, with the class it belongs to and its features by level. */
export type SubclassData = Entry & { class: string; features: { level: number; name: string; text: string[] }[] }

/** A magic item: the line under its name as printed, its category, its rarities (one, or one for each version), and whether it needs attunement. */
export type MagicItemData = Entry & { kind: string; category: string; rarity: string[]; attunement: boolean }

export type SpellData = Entry & {
  /** 0 for a cantrip. */
  level: number
  school: string
  classes: string[]
  castingTime: string
  ritual: boolean
  range: string
  components: string[]
  material: string | null
  duration: string
  concentration: boolean
}

/**
 * An attack roll in a stat block: melee, ranged or either; its bonus; its reach and range in feet;
 * each damage a hit deals, its average, its dice (none for a flat amount) and its type; and what
 * else a hit does, in words.
 */
export type MonsterAttack = {
  kind: 'melee' | 'ranged' | 'melee-or-ranged'
  bonus: number
  reach?: number
  range?: { normal: number; long?: number }
  hit: { average: number; dice: string | null; type: string }[]
  rider: string | null
}

/**
 * A stat block's trait, action, bonus action, reaction or legendary action: its name, its text, and
 * where its text says so plainly, its attack roll or its saving throw, and how often it may be used.
 */
export type MonsterAction = {
  name: string
  text: string
  attack?: MonsterAttack
  save?: { ability: string; dc: number }
  /** "5–6" for "Recharge 5–6". */
  recharge?: string
  /** "3/Day", or "3/Day, or 4/Day in Lair". */
  uses?: string
}

/** A score, its modifier and its saving throw. */
type MonsterAbility = { score: number; mod: number; save: number }

/**
 * A stat block of the SRD's "Monsters A–Z" or "Animals". Its Speeds are in feet; its Challenge
 * Rating is a number (1/4 is 0.25) and as printed; its XP is outside a lair.
 */
export type MonsterData = Entry & {
  group: 'Monsters' | 'Animals'
  size: string
  type: string
  tags: string | null
  alignment: string
  ac: number
  initiative: number
  hp: { average: number; dice: string }
  speed: { walk: number; climb?: number; swim?: number; fly?: number; burrow?: number; hover?: boolean }
  abilities: Record<Ability, MonsterAbility>
  skills: Record<string, number>
  resistances: string[]
  vulnerabilities: string[]
  immunities: string[]
  conditionImmunities: string[]
  gear: string[]
  senses: string
  passivePerception: number
  languages: string
  cr: number
  crText: string
  xp: number
  pb: number
  traits: MonsterAction[]
  actions: MonsterAction[]
  bonusActions: MonsterAction[]
  reactions: MonsterAction[]
  legendaryActions: MonsterAction[]
  /** A Multiattack's attacks by name and how many of each, where its text names them. */
  multiattack: { name: string; count: number }[] | null
}

export type WeaponData = {
  id: string
  name: string
  category: 'Simple' | 'Martial'
  kind: 'Melee' | 'Ranged'
  damage: string
  damageType: string
  properties: string[]
  mastery: string
  weight: string
  cost: string
  page: number
}

export type ArmorData = {
  id: string
  name: string
  category: 'Light' | 'Medium' | 'Heavy' | 'Shield'
  armorClass: string
  strength: string
  stealth: string
  weight: string
  cost: string
  page: number
}

export type GearData = { id: string; name: string; weight: string; cost: string; page: number; text: string[] }

export type ToolData = { id: string; name: string; ability: string; weight: string; cost: string; page: number; text: string[] }

export type EquipmentData = { weapons: WeaponData[]; armor: ArmorData[]; tools: ToolData[]; gear: GearData[] }

/** A row of a class's features table: the level, the Proficiency Bonus, the features gained, and its other columns by name. */
export type ClassLevel = { level: number; proficiencyBonus: number; features: string[]; columns: Record<string, string> }

export type ClassData = Entry & {
  primaryAbility: string
  hitDie: number
  savingThrows: Ability[]
  skills: { choose: number; from: string[] }
  weapons: string
  armor: string
  tools: string | null
  equipment: StartingEquipment
  levels: ClassLevel[]
  /** Its features, each with the level it comes at. Its spell list is the spells that name it (SpellData's classes). */
  features: (Trait & { level: number })[]
}
