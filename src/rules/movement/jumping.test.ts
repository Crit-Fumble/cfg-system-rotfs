import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { MONSTERS } from '../../config/compendium.ts'
import type { State } from '../../types/state.ts'
import { newcomer, creatureStateOf } from '../character/state.ts'
import { walking } from './walking.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const strong = (): State => ({ ...newcomer(), strength: 3, scores: { strength: 16, dexterity: 10 } })
const monster = (name: string): State => creatureStateOf(MONSTERS.find(each => each.name === name)!)
const ALONE = { id: 'me', others: [] }
const ALL_COSTS = { left: 30, unspent: ['action', 'bonus', 'reaction', 'object', 'move'] }
/** Why a Long Jump of so many feet goes no further. */
const tooFar = (feet: number) => ({ refused: `Too far: your Long Jump is ${feet} feet.` })

test('a Long Jump is the Strength score in feet, a High Jump 3 plus the modifier, a running start always taken as had', () => {
  const state = strong()
  assert.deepEqual(walking.jumps(state), { long: 16, high: 6 })
  assert.deepEqual(walking.jump(state, 15, false, null), { cost: 15 }, 'each foot jumped costs a foot of movement')
  assert.deepEqual(walking.jump(state, 20, false, null), tooFar(16))
  assert.deepEqual(walking.jump(state, 15, false, { ...ALL_COSTS, left: 10 }), { refused: 'You have not enough movement left for that.' })
  assert.equal(walking.jumps({ ...state, prone: true }), null, 'one Prone only crawls')
})

test('landing in Difficult Terrain wants DC 10 Dexterity (Acrobatics), or Prone; a low obstacle DC 10 Strength (Athletics), where the GM asks', () => {
  const state = strong()
  assert.equal(walking.landed(state, scriptedRng([15]))[0]?.text, 'lands in Difficult Terrain, and keeps its feet.')
  assert.equal(state.prone, false)
  assert.equal(walking.landed(state, scriptedRng([2]))[0]?.text, 'lands in Difficult Terrain, and falls Prone.')
  assert.equal(state.prone, true)
  assert.deepEqual(walking.clears(strong(), scriptedRng([]), {}), { cleared: true, logged: [] }, 'no check unless the Game Master asks for one')
  const asked = { 'srd52.jumpObstacles': 'check' }
  assert.deepEqual(walking.clears(strong(), scriptedRng([12]), asked).logged[0]?.text, 'clears the obstacle in its way.')
  const hit = walking.clears(strong(), scriptedRng([4]), asked)
  assert.deepEqual([hit.cleared, hit.logged[0]?.text], [false, 'hits the obstacle in its way.'])
})

test('a stat block\'s Standing Leap, Running Leap and Jumper change its jumps; its Leap, a Bonus Action, goes 30 feet for 10', () => {
  assert.deepEqual(walking.jumps(monster('Giant Frog')), { long: 20, high: 10 })
  assert.deepEqual(walking.jumps(monster('Lion'))?.long, 25)
  assert.deepEqual(walking.jumps(monster('Cat'))?.long, monster('Cat').scores.dexterity, 'its Dexterity in place of its Strength')
  const ape = monster('Giant Ape')
  assert.deepEqual(walking.jump(ape, 30, false, ALL_COSTS), { cost: 10, spends: 'bonus' })
  assert.deepEqual(walking.jump(ape, 30, false, ALL_COSTS), tooFar(ape.scores.strength), 'once a turn')
  actions.startTurn(ape, scriptedRng([]), ALONE)
  assert.deepEqual(walking.jump(ape, 30, false, { ...ALL_COSTS, unspent: ['action'] }), { refused: 'Your Bonus Action is spent this turn: no Leap.' })
  assert.deepEqual(walking.jump(ape, 10, false, ALL_COSTS), { cost: 10 }, 'a jump it makes anyway takes no Leap')
})

test('the Jump spell: once on each of its turns the creature touched jumps up to 30 feet by spending 10 feet of movement', () => {
  const caster: State = { ...newcomer(), spells: ['Jump'], slots: { level: 1, most: 2, spent: 0 }, casting: { attack: 5, dc: 13, mod: 3 } }
  const friend = newcomer()
  const jump = actions.verbs(caster).find(verb => verb.id === 'cast:jump')
  assert.deepEqual([jump?.cost, jump?.target], ['bonus', 'any'])
  actions.take(caster, 'cast:jump', { name: 'Bo', state: friend }, scriptedRng([]))
  assert.deepEqual(walking.jumps(friend), { long: 30, high: 30 })
  assert.deepEqual(walking.jump(friend, 25, false, ALL_COSTS), { cost: 10 })
  assert.deepEqual(walking.jump(friend, 25, false, ALL_COSTS), tooFar(10), 'once on each of its turns')
  actions.startTurn(friend, scriptedRng([]), ALONE)
  assert.deepEqual(walking.jump(friend, 1, true, ALL_COSTS), { cost: 1 }, 'a jump that costs less than the leap takes none')
  assert.deepEqual(walking.jump(friend, 15, true, ALL_COSTS), { cost: 10 }, 'and straight up, the leap')
})
