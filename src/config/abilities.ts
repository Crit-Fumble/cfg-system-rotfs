/**
 * The six abilities, in the SRD's order (Playing the Game, "Ability Scores and Modifiers").
 */
import type { EveryOf } from '@crit-fumble/core-engine/types/lists'
import type { Ability } from '../types/sources.ts'

const abilities = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'] as const
export const ABILITIES: EveryOf<Ability, typeof abilities> = abilities
