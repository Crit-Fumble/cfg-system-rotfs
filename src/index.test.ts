import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'
import { PREGENS } from './config/pregens.ts'
import { START_FIELDS } from './config/start.ts'
import { currencyOf } from './rules/documents/actor-items.ts'
import { srd52 } from './index.ts'

test('the system names its coins as the Item a character carries them as: given by that name, they are its Gold Pieces', () => {
  const built = srd52.characters.build(defaultOptions(START_FIELDS), PREGENS.find(pregen => pregen.id === 'tamsin-vale')!.answers)
  assert.ok('sheet' in built)
  const state = srd52.characters.state(built.sheet)
  const before = Number(currencyOf(state).gp)
  assert.ok(srd52.info.coins)
  assert.ok('logged' in srd52.actions.give(state, srd52.info.coins, 25))
  assert.equal(currencyOf(state).gp, before + 25)
})
