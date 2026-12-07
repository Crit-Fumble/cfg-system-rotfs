/**
 * A character as it is made: the choices its answers make (rules/character/creation.ts), and the sheet worked out from them (rules/character/sheet.ts).
 */
import type { Ability, BackgroundData, ClassData, SpeciesData, StartingEquipment } from './sources.ts'

/** An Origin feat a character takes, where from, and the choices it asks for. */
export type FeatChoice = { name: string; from: string; list: string | null; cantrips: string[]; spell: string | null; ability: Ability | null; picks: string[] }

/** Everything a character's answers chose, as the sheet is worked out from. */
export type Choices = {
  classData: ClassData
  classSkills: string[]
  classKit: StartingEquipment[number]
  masteries: string[]
  fightingStyle: string | null
  order: string | null
  expertise: string[]
  classLanguages: string[]
  classTools: string[]
  invocations: string[]
  cantrips: string[]
  prepared: string[]
  spellbook: string[]
  background: BackgroundData
  increases: Partial<Record<Ability, number>>
  backgroundKit: StartingEquipment[number]
  backgroundTool: string
  feats: FeatChoice[]
  species: SpeciesData
  size: string
  lineage: { name: string; text: string[]; ability: Ability | null } | null
  speciesSkills: string[]
  languages: string[]
  scores: Record<Ability, number>
  alignment: string
  backstory: string
}

export type Sheet = {
  level: 1
  className: string
  species: string
  lineage: string | null
  background: string
  size: string
  alignment: string
  abilities: Record<Ability, number>
  proficiencyBonus: number
  hitPoints: number
  hitDie: number
  armorClass: number
  /** What the Armor Class is from: the armor and shield worn, or the feature that sets it. */
  armorFrom: string
  speed: number
  initiative: number
  /** The damage types its species gives it Resistance to. */
  resistances?: string[]
  savingThrows: Ability[]
  skills: { name: string; ability: Ability; bonus: number; proficient: boolean; expertise: boolean }[]
  passivePerception: number
  weapons: string
  armorTraining: string
  tools: string[]
  languages: string[]
  weaponMasteries: string[]
  feats: string[]
  features: { name: string; from: string; text: string[] }[]
  spellcasting: {
    ability: Ability; saveDc: number; attack: number; cantrips: string[]; prepared: string[]; spellbook: string[]
    /** The spell slots, in words, and as how many there are of which level. */
    slots: string; slotLevel: number; slotCount: number
  } | null
  /** Spells from a species or a feat, each with where it comes from and the ability it is cast with. */
  otherSpells: { name: string; from: string; ability: Ability | null }[]
  /**
   * An attack with each weapon carried: its bonus, its damage in words, its weapon's mastery when the
   * character has it, and for play its damage dice, modifier and type, its reach in feet for a melee
   * weapon and its range in feet for one that is thrown or fires.
   */
  attacks: {
    name: string; bonus: number; damage: string; mastery: string | null
    dice: string; modifier: number; type: string; reach?: number; range?: { normal: number; long: number }
  }[]
  equipment: { name: string; count: number }[]
  gold: number
  backstory: string
}
