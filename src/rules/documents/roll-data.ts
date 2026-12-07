/**
 * A creature's roll data in dnd5e's names, as its Actor#getRollData gives them, for `@paths` in a
 * formula typed in chat (`/r 1d20 + @abilities.dex.mod`): each ability's modifier, and the score where
 * the state keeps one; its proficiency bonus; each skill's total; its Hit Points, Armor Class and
 * Initiative bonus; and its level, a character's.
 */
import type { RollData } from '@crit-fumble/core-engine/types/formula'
import { SKILLS } from '../../config/compendium.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability } from '../../types/sources.ts'
import type { State } from '../../types/state.ts'

/** dnd5e's three-letter keys for the abilities and the skills. */
const ABILITY_KEY: Readonly<Record<Ability, string>> = {
  Strength: 'str', Dexterity: 'dex', Constitution: 'con', Intelligence: 'int', Wisdom: 'wis', Charisma: 'cha',
}
const SKILL_KEY: Readonly<Record<string, string>> = {
  Acrobatics: 'acr', 'Animal Handling': 'ani', Arcana: 'arc', Athletics: 'ath', Deception: 'dec', History: 'his', Insight: 'ins',
  Intimidation: 'itm', Investigation: 'inv', Medicine: 'med', Nature: 'nat', Perception: 'prc', Performance: 'prf', Persuasion: 'per',
  Religion: 'rel', 'Sleight of Hand': 'slt', Stealth: 'ste', Survival: 'sur',
}

export function rollDataOf(state: State): RollData {
  const scores: Partial<Record<Ability, number>> = { Strength: state.scores.strength, Dexterity: state.scores.dexterity }
  const abilities = Object.fromEntries(ABILITIES.map(ability => [
    ABILITY_KEY[ability], { mod: state.mods[ability], ...(scores[ability] === undefined ? {} : { value: scores[ability] }) },
  ]))
  const skills = Object.fromEntries(SKILLS.flatMap(skill => {
    const key = SKILL_KEY[skill.name]
    return key ? [[key, { total: state.skills[skill.name] ?? state.mods[skill.ability as Ability] ?? 0 }]] : []
  }))
  return {
    abilities, skills, prof: state.proficiencyBonus,
    attributes: { hp: { value: Math.max(0, state.hp.value), max: state.hp.max }, ac: { value: state.ac }, init: { mod: state.initiative } },
    details: { level: state.level ?? 0 },
  }
}
