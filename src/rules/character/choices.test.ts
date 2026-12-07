import assert from 'node:assert/strict'
import { test } from 'node:test'
import { proficientByText, toolVariants, withoutNote } from './choices.ts'
import { EQUIPMENT } from '../../config/compendium.ts'

const weapon = (name: string) => EQUIPMENT.weapons.find(each => each.name === name)!

test('a name loses the note in parentheses that ends it, and keeps one in its middle', () => {
  assert.equal(withoutNote('Dagger (silvered)'), 'Dagger')
  assert.equal(withoutNote('Arrows (20)'), 'Arrows')
  assert.equal(withoutNote('Rope (hempen) coil'), 'Rope (hempen) coil')
  assert.equal(withoutNote('Shield'), 'Shield')
  assert.deepEqual(toolVariants('Gaming Set'), ['Dice', 'Dragonchess', 'Playing cards', 'Three-dragon ante'])
})

test('Martial weapons with certain properties cover those weapons alone', () => {
  const rogue = 'Simple weapons and Martial weapons that have the Finesse or Light property'
  assert.equal(proficientByText(rogue, weapon('Rapier')), true)
  assert.equal(proficientByText(rogue, weapon('Scimitar')), true)
  assert.equal(proficientByText(rogue, weapon('Longsword')), false)
  assert.equal(proficientByText('Simple and Martial weapons', weapon('Longsword')), true)
})

test('reading a name or a proficiency takes linear time on input built to make a regular expression backtrack', () => {
  const started = performance.now()
  withoutNote(`${' '.repeat(50_000)}${'('.repeat(50_000)}x`)
  proficientByText(`Martial weapons that have the ${'Martial weapons that have the a'.repeat(5_000)}`, weapon('Longsword'))
  assert.ok(performance.now() - started < 200)
})
