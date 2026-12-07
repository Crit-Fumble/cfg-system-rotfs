import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'
import { effectId, effectsOf, stateWithEffects } from './actor-effects.ts'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import type { State } from '../../types/state.ts'
import { FIGHTER_ANSWERS } from '../character/creation.fixture.ts'

function fighter(): State {
  const built = characters.build(defaultOptions(START_FIELDS), FIGHTER_ANSWERS)
  assert.ok('sheet' in built)
  return characters.state(built.sheet)
}

test('conditions are written as the ActiveEffects dnd5e holds them by, its own ids, and read back as a Game Master sets them', () => {
  const state = { ...fighter(), prone: true, conditions: ['poisoned'] }
  const effects = effectsOf(state, [{ _id: 'blessing0000000a', name: 'Bless', statuses: [], changes: [{ key: 'system.bonuses.abilities.save' }] }])
  assert.deepEqual(effects.map(effect => [effect._id, effect.name, effect.statuses]), [
    ['dnd5epoisoned000', 'Poisoned', ['poisoned']], ['dnd5eprone000000', 'Prone', ['prone']], ['blessing0000000a', 'Bless', []],
  ], 'dnd5e\'s staticID, and an effect it does not write kept')
  assert.equal(effectId('incapacitated'), 'dnd5eincapacitat', 'cut to sixteen')
  assert.deepEqual(stateWithEffects(state, effects), state, 'read back over itself, nothing changes')
  const read = stateWithEffects(state, [
    ...effects.filter(effect => effect._id !== effectId('prone')), { _id: effectId('unconscious'), statuses: ['unconscious'] },
  ])
  assert.deepEqual([read.prone, read.conditions], [true, ['poisoned', 'unconscious']], 'Unconscious set as by hand: it falls Prone')
  assert.deepEqual(read.hands, { main: null, off: null, both: false }, 'and drops what it holds')
  assert.deepEqual(stateWithEffects(state, [{ _id: effectId('poisoned'), statuses: ['poisoned'], disabled: true }]).conditions, [], 'a disabled effect is off')
})
