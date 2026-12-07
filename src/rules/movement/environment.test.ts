import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { MONSTERS } from '../../config/compendium.ts'
import { environment } from './environment.ts'
import { creatureStateOf } from '../character/state.ts'

const goblin = () => creatureStateOf(MONSTERS.find(each => each.id === 'goblin-warrior')!)
/** A turn starting after so many rounds there, or coming into it with so many behind it. */
const turn = (rounds: number, more: { swimming?: boolean } = {}) => ({ rounds, from: rounds - 1, entering: false, swimming: more.swimming ?? false })
const entering = (rounds = 0) => ({ rounds, from: rounds, entering: true, swimming: false })

test('Slippery Ice: a DC 10 Dexterity save as one moves onto it and as it starts a turn there, or Prone', () => {
  const state = goblin()
  assert.match(environment.hazard(state, 'slippery-ice', entering(), scriptedRng([15]))[0]!.text, /keeps its footing/)
  assert.match(environment.hazard(state, 'slippery-ice', turn(1), scriptedRng([2]))[0]!.text, /falls Prone/)
  assert.equal(state.prone, true)
  assert.deepEqual(environment.hazard(state, 'slippery-ice', turn(2), scriptedRng([])), [], 'Prone already, it is not judged again')
})

test('Extreme Cold: a DC 10 Constitution save at the end of each hour, or a level of Exhaustion; Resistance to Cold shrugs it off', () => {
  const state = goblin()
  assert.deepEqual(environment.hazard(state, 'extreme-cold', turn(599), scriptedRng([])), [], 'not before the hour ends')
  assert.deepEqual(environment.hazard(state, 'extreme-cold', entering(600), scriptedRng([])), [], 'nor as one comes back into it')
  assert.match(environment.hazard(state, 'extreme-cold', turn(600), scriptedRng([1]))[0]!.text, /Exhaustion from the cold/)
  assert.equal(state.exhaustion, 1)
  const warm = { ...goblin(), resistances: ['Cold'] }
  assert.deepEqual(environment.hazard(warm, 'extreme-cold', turn(600), scriptedRng([])), [])
  assert.match(environment.hazard(goblin(), 'strong-wind', entering(), scriptedRng([]))[0]!.text, /Strong Wind/, 'the rest are told as one enters')
})

test('Extreme Heat spares one with drinkable water; Deep Water tires only one swimming there; a sixth level of Exhaustion kills', () => {
  const carrying = { ...goblin(), gear: [{ name: 'Waterskin', count: 1 }] }
  assert.deepEqual(environment.hazard(carrying, 'extreme-heat', turn(600), scriptedRng([])), [], 'a Waterskin carried')
  assert.match(environment.hazard(goblin(), 'extreme-heat', turn(1200), scriptedRng([1]))[0]!.text, /Exhaustion from the heat/)
  assert.deepEqual(environment.hazard(goblin(), 'deep-water', turn(600), scriptedRng([])), [], 'not swimming, it is not judged')
  assert.match(environment.hazard(goblin(), 'deep-water', turn(600, { swimming: true }), scriptedRng([1]))[0]!.text, /Exhaustion from the deep water/)
  const worn = { ...goblin(), exhaustion: 5 }
  assert.match(environment.hazard(worn, 'extreme-cold', turn(600), scriptedRng([1]))[0]!.text, /sixth level of Exhaustion from the cold, and dies/)
  assert.deepEqual([worn.exhaustion, worn.dead], [6, true])
})

test('an event\'s damage is rolled from its formula and weighed by the rules; its saving throw is the SRD\'s', () => {
  const state = goblin()
  const before = state.hp.value
  const hurt = environment.harm(state, '2d6', 'Fire', scriptedRng([3, 4]))
  assert.equal(hurt.text.startsWith('takes 7 Fire damage'), true)
  assert.equal(state.hp.value, Math.max(0, before - 7))
  assert.equal(environment.save(state, 'Dexterity', 5, scriptedRng([20])).success, true)
  assert.equal(environment.save(state, 'Luck', 5, scriptedRng([])).success, false, 'a saving throw the rules do not name fails')
})

test('time passing at once (a rest) judges each hour ended in it: 8 hours of Extreme Cold are 8 saves, while one lives; Slippery Ice none', () => {
  const state = goblin()
  const night = { rounds: 4800, from: 0, entering: false, swimming: false }
  const lines = environment.hazard(state, 'extreme-cold', night, scriptedRng(Array(8).fill(1)))
  assert.deepEqual([lines.length, lines.at(-1)?.text, state.dead], [6, 'gains a sixth level of Exhaustion from the cold, and dies.', true])
  assert.deepEqual(environment.hazard(goblin(), 'slippery-ice', night, scriptedRng([])), [], 'no turn started there')
})
