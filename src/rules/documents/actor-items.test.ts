import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'
import { currencyOf, itemsOf, stateWithItems, type EmbeddedItem } from './actor-items.ts'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import type { Sheet } from '../../types/character.ts'
import type { State } from '../../types/state.ts'
import { FIGHTER_ANSWERS } from '../character/creation.fixture.ts'

function fighter(): { sheet: Sheet; state: State; items: EmbeddedItem[] } {
  const built = characters.build(defaultOptions(START_FIELDS), FIGHTER_ANSWERS)
  assert.ok('sheet' in built)
  const state = characters.state(built.sheet)
  return { sheet: built.sheet, state, items: itemsOf(state, built.sheet) }
}
const named = (items: readonly EmbeddedItem[], name: string): EmbeddedItem => items.find(item => item.name === name)!

test('a character\'s build and gear are written as the Items dnd5e embeds: class, species, background, feats, features and gear', () => {
  const { items, state } = fighter()
  assert.deepEqual(named(items, 'Fighter').system, {
    identifier: 'fighter', levels: 1, hd: { denomination: 'd10', spent: 0, additional: '' }, spellcasting: { progression: 'none', ability: '' },
  })
  assert.deepEqual([named(items, 'Human').type, named(items, 'Soldier').type], ['race', 'background'])
  assert.deepEqual((named(items, 'Savage Attacker').system.type as object), { value: 'feat', subtype: '' })
  assert.deepEqual(named(items, 'Second Wind').system.uses, { max: '2', spent: 0 }, 'a feature with its uses')
  assert.deepEqual(named(items, 'Chain Mail').system, {
    identifier: 'chain-mail', quantity: 1, equipped: true, type: { value: 'heavy', baseItem: '' }, armor: { value: 16, dex: 0 }, strength: 13,
  })
  assert.deepEqual([named(items, 'Greatsword').system.equipped, named(items, 'Javelins').system.quantity], [true, 8])
  assert.equal(named(items, 'Fighter')._id, fighter().items[0]!._id, 'the same Item each time it is written')
  assert.deepEqual(currencyOf(state), { pp: 0, gp: 18, ep: 0, sp: 0, cp: 0 })
  assert.deepEqual(stateWithItems(state, items, currencyOf(state)), state, 'read back over itself, nothing changes')
})

test('what its owner changes in its Items plays: gear carried and worn, Hit Point Dice and uses spent', () => {
  const { state, items } = fighter()
  const changed = items.filter(item => item.name !== 'Flail').map(item => {
    if (item.name === 'Chain Mail') return { ...item, system: { ...item.system, equipped: false } }
    if (item.name === 'Javelins') return { ...item, system: { ...item.system, quantity: 3 } }
    if (item.name === 'Fighter') return { ...item, system: { ...item.system, hd: { denomination: 'd10', spent: 1 } } }
    if (item.name === 'Second Wind') return { ...item, system: { ...item.system, uses: { max: '2', spent: 1 } } }
    return item
  })
  const read = stateWithItems(state, [...changed, { _id: 'x', name: 'Dagger', type: 'weapon', system: { quantity: 2 } }], { gp: 40 })
  const count = (name: string): number | undefined => read.gear.find(item => item.name === name)?.count
  assert.deepEqual([count('Flail'), count('Javelins'), count('Dagger'), count('Gold Pieces (GP)')], [undefined, 3, 2, 40])
  assert.ok(read.gear.find(item => item.name === 'Dagger')?.weapon, 'an Item the SRD names is that weapon')
  assert.deepEqual([read.worn, read.ac], [null, 10 + read.mods.Dexterity], 'armor taken off: its Armor Class unarmored')
  assert.deepEqual([read.hitDice?.spent, read.uses?.['Second Wind']?.spent], [1, 1])
})

test('Items it does not write stay as their owner left them, and what else Foundry keeps on one it writes; gear taken away goes', () => {
  const { state, sheet, items } = fighter()
  const before = [
    ...items.map(item => (item.name === 'Fighter' ? { ...item, img: 'icons/fighter.webp', system: { ...item.system, wealth: '150' } } : item)),
    { _id: 'mine', name: 'Lucky Charm', type: 'feat', system: {} },
    { _id: 'gone', name: 'Old Rope', type: 'loot', system: { quantity: 1 } },
  ]
  const again = itemsOf(state, sheet, before)
  assert.deepEqual([named(again, 'Fighter').img, named(again, 'Fighter').system.wealth], ['icons/fighter.webp', '150'])
  assert.ok(again.some(item => item.name === 'Lucky Charm'))
  assert.ok(!again.some(item => item.name === 'Old Rope'), 'gear is what play carries')
})
