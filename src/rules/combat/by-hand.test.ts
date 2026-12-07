import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.ts'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { PREGENS } from '../../config/pregens.ts'
import type { State } from '../../types/state.ts'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

/** Tamsin Vale, a Fighter at level 1 with 12 Hit Points, trained in Martial weapons. */
function fighter(): State {
  const built = characters.build(defaultOptions(START_FIELDS), PREGENS.find(pregen => pregen.id === 'tamsin-vale')!.answers)
  assert.ok('sheet' in built)
  return characters.state(built.sheet)
}
const said = (done: ReturnType<typeof actions.setBar>): string => ('logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused)

test('a Game Master sets Hit Points by hand: to 0 a character falls Unconscious, above 0 one down or dead is up again; never past the most', () => {
  const state = fighter()
  assert.deepEqual(actions.settable.map(bar => bar.short), ['HP', 'Temp'])
  assert.equal(said(actions.setBar(state, 'HP', 5)), 'has 5 of 12 Hit Points now.')
  assert.equal(said(actions.setBar(state, 'HP', 0)), 'is brought to 0 Hit Points, and falls Unconscious.')
  assert.equal(actions.status(state), 'down')
  state.dead = true
  assert.equal(said(actions.setBar(state, 'HP', 40)), 'has 12 of 12 Hit Points now.')
  assert.equal(actions.status(state), 'up')
  assert.equal(said(actions.setBar(state, 'Temp', 3)), 'has 3 Temporary Hit Points now.')
  assert.deepEqual(actions.bars(state).find(bar => bar.short === 'Temp')?.value, 3)
  assert.equal(said(actions.setBar(state, 'AC', 20)), 'That bar is not set by hand.')
  assert.equal(said(actions.setBar(state, 'HP', 2.5)), 'That is not a whole number of 0 or more.')
})

test('a Game Master gives a character something to carry, a weapon as its training makes it, and takes it away, out of its hands too', () => {
  const state = fighter()
  assert.equal(said(actions.give(state, 'Longsword', 1)), 'is given Longsword.')
  assert.equal(state.gear.find(item => item.name === 'Longsword')?.weapon?.proficient, true, 'a Fighter is trained in Martial weapons')
  assert.equal(said(actions.give(state, 'Silver key', 2)), 'is given 2 × Silver key.')
  const held = state.hands.main
  assert.ok(held)
  const count = state.gear.find(item => item.name === held)!.count
  assert.equal(said(actions.give(state, held, -count)), `has ${count === 1 ? held : `${count} × ${held}`} taken away.`)
  assert.equal(state.hands.main, null, 'what it held is gone from its hand')
  assert.equal(said(actions.give(state, 'Lantern of Ages', -1)), 'It carries no Lantern of Ages.')
})
