import assert from 'node:assert/strict'
import { test } from 'node:test'
import { edgeOf } from '../combat/attacks.ts'
import { MONSTERS } from '../../config/compendium.ts'
import { senses, sensesIn, sheetSenses } from './senses.ts'
import { creatureStateOf } from '../character/state.ts'

test('Darkvision, Blindsight and Truesight are read from a species trait or a stat block\'s Senses, and a lineage lengthens Darkvision', () => {
  assert.deepEqual(sensesIn('You have Darkvision with a range of 120 feet.'), { darkvision: 120, blindsight: 0, truesight: 0 })
  assert.deepEqual(sensesIn('Blindsight 30 ft., Darkvision 60 ft.; Passive Perception 12'), { darkvision: 60, blindsight: 30, truesight: 0 })
  assert.deepEqual(sensesIn('Truesight 120 ft.; Passive Perception 21'), { darkvision: 0, blindsight: 0, truesight: 120 })
  assert.deepEqual(sensesIn('Passive Perception 10'), { darkvision: 0, blindsight: 0, truesight: 0 })
  const goblin = creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
  assert.deepEqual(senses.senses(goblin), { darkvision: 60, blindsight: 0, truesight: 0, blinded: false })
  const darkvision = { name: 'Darkvision', from: 'Elf', text: ['You have Darkvision with a range of 60 feet.'] }
  const elf = (lineage: string) => ({ species: 'Elf', lineage, features: [darkvision] })
  assert.equal(sheetSenses(elf('Drow')).darkvision, 120, 'a Drow sees 120 feet in the dark')
  assert.equal(sheetSenses(elf('Wood Elf')).darkvision, 60)
})

test('Blinded is read from the conditions, and so is Invisible', () => {
  const goblin = creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
  goblin.conditions = ['blinded', 'invisible']
  assert.equal(senses.senses(goblin).blinded, true)
  assert.equal(senses.invisible(goblin), true)
})

test('a lit Torch in hand sheds 20 feet of Bright Light and 20 of Dim; the brighter of two lit lights is shed; one unlit sheds none', () => {
  const holder = creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
  holder.hands = { main: 'Scimitar', off: 'Torch', both: false }
  assert.equal(senses.shines(holder), null, 'held, but not lit')
  holder.lights = { Torch: { lit: true, left: 600 } }
  assert.deepEqual(senses.shines(holder), { bright: 20, dim: 20 })
  holder.hands = { main: 'Lantern, Hooded', off: 'Candle', both: false }
  holder.lights = { 'Lantern, Hooded': { lit: true, left: 3600 }, 'Candle': { lit: true, left: 600 } }
  assert.deepEqual(senses.shines(holder), { bright: 30, dim: 30 })
})

test('Unseen Attackers and Targets: Disadvantage on one it cannot see, Advantage on one that cannot see it; both, they cancel', () => {
  const goblin = creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
  const other = creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
  const edge = (sight: { unseen?: boolean; blind?: boolean }) =>
    edgeOf(goblin, undefined, { id: 'other', name: 'Goblin', state: other, ...sight }, 1, null, false)
  assert.deepEqual(edge({ unseen: true }), { advantage: [], disadvantage: ['target unseen'] })
  assert.deepEqual(edge({ blind: true }), { advantage: ['unseen'], disadvantage: [] })
  assert.deepEqual(edge({ unseen: true, blind: true }), { advantage: ['unseen'], disadvantage: ['target unseen'] })
})
