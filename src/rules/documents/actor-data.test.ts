import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'
import { stateWith, systemOf } from './actor-data.ts'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { actions } from '../combat/actions.ts'
import type { Sheet } from '../../types/character.ts'
import type { State } from '../../types/state.ts'
import { FIGHTER_ANSWERS } from '../character/creation.fixture.ts'

type Bag = Record<string, Record<string, unknown>>

function fighter(): { sheet: Sheet; state: State } {
  const built = characters.build(defaultOptions(START_FIELDS), FIGHTER_ANSWERS)
  assert.ok('sheet' in built)
  return { sheet: built.sheet, state: characters.state(built.sheet) }
}

test('a character is written as a dnd5e character Actor\'s data: scores, proficiencies, Hit Points, Speeds, slots and traits', () => {
  const { sheet, state } = fighter()
  const system = systemOf(state, sheet) as Record<string, Bag>
  assert.deepEqual(system.abilities!.str, { value: sheet.abilities.Strength, proficient: 1 }, 'a Fighter\'s Strength save')
  assert.deepEqual(system.abilities!.int, { value: sheet.abilities.Intelligence, proficient: 0 })
  assert.deepEqual([system.skills!.prc, system.skills!.arc], [{ ability: 'wis', value: 1 }, { ability: 'int', value: 0 }])
  assert.deepEqual(system.attributes!.hp, { value: sheet.hitPoints, max: sheet.hitPoints, temp: 0, tempmax: 0 })
  assert.deepEqual([system.attributes!.movement && (system.attributes!.movement as { walk: number }).walk, system.traits!.size], [30, 'med'])
  assert.deepEqual(system.attributes!.death, { success: 0, failure: 0 })
  assert.deepEqual(stateWith(state, system), { ...state, tempHp: 0, conditionImmunities: [] }, 'read back over itself, nothing changes')
})

test('what a member writes on an Actor is read within bounds: a score from 1 to 30, any number within 99,999, so what play rolls reads', () => {
  const { sheet, state } = fighter()
  const system = systemOf(state, sheet) as Record<string, Bag>
  const abilities = { ...system.abilities, str: { value: 1e22 }, con: { value: -5 } }
  const huge = { ...system, abilities, attributes: { ...system.attributes, init: { bonus: 1e-7 } } }
  const read = stateWith(state, huge)
  assert.deepEqual([read.abilities?.Strength, read.abilities?.Constitution, read.mods.Strength], [30, 1, 10])
  assert.equal(read.initiative, read.mods.Dexterity, 'a sliver of a bonus is none')
  const attack = actions.verbs(read).find(verb => verb.id === 'attack')
  assert.ok(attack, 'the Fighter still attacks')
})

test('the Actor is the character: its owner\'s changes to its data are read over its state', () => {
  const { sheet, state } = fighter()
  const system = structuredClone(systemOf(state, sheet)) as {
    abilities: Bag; skills: Bag; attributes: Record<string, unknown>; traits: Record<string, unknown>
  }
  system.abilities.wis!.value = 18
  system.skills.ste!.value = 2
  system.attributes.hp = { value: 3, max: sheet.hitPoints, temp: 5 }
  system.attributes.exhaustion = 2
  system.attributes.death = { success: 1, failure: 2 }
  system.traits.dr = { value: ['fire'] }
  const read = stateWith(state, system)
  assert.deepEqual([read.mods.Wisdom, read.skills.Perception, read.saves.Wisdom], [4, 4 + state.proficiencyBonus, 4],
    'Wisdom makes its modifier, skills and save again')
  assert.equal(read.skills.Stealth, read.mods.Dexterity + 2 * state.proficiencyBonus, 'Expertise')
  assert.deepEqual([read.hp, read.tempHp, read.exhaustion, read.deathSaves], [{ value: 3, max: sheet.hitPoints }, 5, 2, { successes: 1, failures: 2 }])
  assert.deepEqual(read.resistances, ['Fire'])
  system.attributes.hp = { value: 99, max: 0 }
  assert.deepEqual(stateWith(state, system).hp, { value: 1, max: 1 }, 'kept within what Hit Points can be')
})

test('a real dnd5e character\'s data as Foundry exports it is read: its scores, saves, skills and Speed', () => {
  const exported = JSON.parse(readFileSync(new URL('./actor-data.fixture.json', import.meta.url), 'utf8')) as { system: Record<string, Bag> }
  const read = stateWith(fighter().state, exported.system)
  const score = (key: string): number => Number(exported.system.abilities![key]!.value)
  assert.equal(read.abilities?.Charisma, score('cha'))
  assert.equal(read.saves.Dexterity, Math.floor((score('dex') - 10) / 2) + read.proficiencyBonus, 'its Dexterity save proficiency')
  assert.equal(read.skills.Arcana, Math.floor((score('int') - 10) / 2) + 2 * read.proficiencyBonus, 'its Expertise in Arcana')
  assert.equal(read.speed, 30, 'a Speed dnd5e keeps as text')
})
