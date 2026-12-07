import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { carriedOf } from './gear.ts'
import { senses } from '../movement/senses.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const carrying = (...items: [string, number][]): State => ({ ...newcomer(), gear: carriedOf(items.map(([name, count]) => ({ name, count })), '', '') })
const take = (state: State, verb: string) => {
  const done = actions.take(state, verb, null, scriptedRng([]))
  return 'logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused
}
const verb = (state: State, id: string) => actions.verbs(state).find(each => each.id === id)
const turns = (state: State, count: number): string[] =>
  Array.from({ length: count }, () => actions.startTurn(state, scriptedRng([]), { id: 'me', others: [] }).map(line => line.text)).flat()

test('a Torch is held as a weapon is drawn, lit with a Tinderbox as a Bonus Action, doused as a Utilize action, and doused before it is stowed', () => {
  const state = carrying(['Torch', 2])
  assert.deepEqual(actions.equip(state, 'Torch', 'off', []), { logged: [{ text: 'holds a Torch in the off hand.' }] })
  assert.equal(verb(state, 'light-torch')?.unavailable, 'Lighting it wants a Tinderbox.')
  state.gear.push(...carriedOf([{ name: 'Tinderbox', count: 1 }], '', ''))
  assert.deepEqual([verb(state, 'light-torch')?.cost, take(state, 'light-torch')], ['bonus', 'lights its Torch with a Tinderbox.'])
  assert.deepEqual(senses.shines(state), { bright: 20, dim: 20 })
  assert.deepEqual(actions.equip(state, 'Torch', null, []), { refused: 'Douse the Torch first.' })
  assert.deepEqual([verb(state, 'douse-torch')?.cost, take(state, 'douse-torch')], ['action', 'douses its Torch.'])
  assert.equal(senses.shines(state), null)
})

test('a Torch burns for an hour of turns, or of a rest, and is used up; a Lamp burns a flask of Oil for 6 hours, put out and lit again', () => {
  const state = carrying(['Torch', 2], ['Tinderbox', 1])
  actions.equip(state, 'Torch', 'main', [])
  take(state, 'light-torch')
  assert.deepEqual(turns(state, 599), [])
  assert.deepEqual(turns(state, 1), ['its Torch burns out.'])
  assert.equal(state.gear.find(item => item.name === 'Torch')?.count, 1, 'one of two used up')
  take(state, 'light-torch')
  assert.deepEqual(actions.passTime(state, 3600, scriptedRng([])).map(line => line.text), ['its Torch burns out.'], 'an hour\'s rest burns it down')
  assert.equal(state.gear.some(item => item.name === 'Torch'), false)
  assert.equal(state.hands.main, null, 'its last one, gone from its hand')
  const lamp = carrying(['Lamp', 1], ['Oil', 1], ['Tinderbox', 1])
  actions.equip(lamp, 'Lamp', 'main', [])
  assert.equal(take(lamp, 'light-lamp'), 'lights its Lamp with a Tinderbox, a flask of Oil in it.')
  assert.deepEqual(senses.shines(lamp), { bright: 15, dim: 30 })
  actions.passTime(lamp, 5 * 3600, scriptedRng([]))
  take(lamp, 'douse-lamp')
  assert.equal(take(lamp, 'light-lamp'), 'lights its Lamp with a Tinderbox.', 'its Oil is not spent: an hour of it left')
  assert.deepEqual(actions.passTime(lamp, 3600, scriptedRng([])).map(line => line.text), ['its Lamp burns its Oil out.'])
  assert.equal(verb(lamp, 'light-lamp')?.unavailable, 'No Oil to burn in it.')
})

test('a Hooded Lantern\'s hood, lowered as a Bonus Action, leaves Dim Light 5 feet round; a Bullseye Lantern lights a Cone the way it faces', () => {
  const hooded = carrying(['Lantern, Hooded', 1], ['Oil', 1], ['Tinderbox', 1])
  actions.equip(hooded, 'Lantern, Hooded', 'main', [])
  take(hooded, 'light-lantern-hooded')
  assert.deepEqual([verb(hooded, 'hood')?.label, verb(hooded, 'hood')?.cost], ['Lower the hood', 'bonus'])
  assert.equal(take(hooded, 'hood'), 'lowers its lantern\'s hood.')
  assert.deepEqual(senses.shines(hooded), { bright: 0, dim: 5 })
  const bullseye = carrying(['Lantern, Bullseye', 1], ['Oil', 1], ['Tinderbox', 1])
  actions.equip(bullseye, 'Lantern, Bullseye', 'main', [])
  take(bullseye, 'light-lantern-bullseye')
  const shed = senses.shines(bullseye)
  assert.deepEqual([shed?.bright, shed?.dim, Math.round(shed?.cone ?? 0)], [60, 60, 27], 'a Cone as wide as it is far')
})
