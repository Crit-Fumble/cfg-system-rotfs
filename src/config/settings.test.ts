import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SETTINGS, SRD52_SETTING } from './settings.ts'

test('the 5e settings are each the SRD\'s own option, in its namespace, defaulting to the rule as printed', () => {
  assert.ok(SETTINGS.every(field => field.key.startsWith('srd52.') && field.choices.some(choice => choice.value === field.default)))
  assert.deepEqual([SRD52_SETTING.monsterHitPoints, SRD52_SETTING.initiativeScores].map(key => SETTINGS.find(field => field.key === key)?.default),
    ['average', 'none'])
})
