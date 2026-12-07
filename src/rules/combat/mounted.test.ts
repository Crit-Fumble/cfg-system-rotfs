import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { walking } from '../movement/walking.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const rider = (): State => ({ ...newcomer(), saves: { ...newcomer().saves, Dexterity: 0 } })

test('a rider shaken on its mount, however it was, makes a DC 10 Dexterity save or falls off Prone; knocked Prone and saving, it stays on, Prone', () => {
  const moved = rider()
  assert.deepEqual(walking.unseated(moved, scriptedRng([10]), 'moved').off, false, 'a 10 keeps its seat')
  assert.equal(moved.prone, false)
  const thrown = rider()
  const fell = walking.unseated(thrown, scriptedRng([9]), 'mount-prone')
  assert.deepEqual([fell.off, fell.logged[0]?.text], [true, 'falls off its mount, Prone: a failed DC 10 Dexterity save.'])
  assert.equal(thrown.prone, true)
  const knocked = { ...rider(), prone: true }
  const kept = walking.unseated(knocked, scriptedRng([15]), 'prone')
  assert.deepEqual([kept.off, kept.logged[0]?.text, knocked.prone], [false, 'keeps its seat, Prone: a DC 10 Dexterity save.', true])
})
