/**
 * What a character or a creature carries, holds and wears, as play needs it (rules/equipment/gear.ts).
 */
import type { ArmorData } from './sources.ts'
import type { Attack } from './state.ts'

export type Range = { normal: number; long: number }

/** A weapon as play needs it, from the SRD's equipment table, and for a creature its stat block's attack with it. */
export type Weapon = {
  name: string
  kind: 'Melee' | 'Ranged'
  dice: string
  /** The die it deals held in both hands, when it is Versatile. */
  versatile: string | null
  type: string
  light: boolean
  heavy: boolean
  finesse: boolean
  twoHanded: boolean
  /** Its reach in feet, a melee weapon's. */
  reach: number | null
  thrown: Range | null
  ammunition: (Range & { kind: string }) | null
  proficient: boolean
  statBlock?: Attack
  /** Its category, for a Monk's weapons, and its mastery property. */
  category?: 'Simple' | 'Martial'
  mastery?: string
}

/** Armor as play needs it: its category, its base Armor Class, how much Dexterity adds, the Strength it needs, and whether the character is trained in it. */
export type Armor = { category: ArmorData['category']; base: number; addsDex: boolean; dexMost: number | null; strength: number; trained: boolean }

/** Something carried: its name as the sheet gives it, how many, and what it is if it is a weapon or armor. */
export type Carried = { name: string; count: number; weapon?: Weapon; armor?: Armor }

/** What is in each hand, by its name, and whether the main hand's weapon is held in both. */
export type Hands = { main: string | null; off: string | null; both: boolean }

/** Putting armor or a Shield on (`on`) or taking it off, with the rounds that takes still, and whether it keeps the character still. */
export type Busy = { item: string; on: boolean; roundsLeft: number; still: boolean }
