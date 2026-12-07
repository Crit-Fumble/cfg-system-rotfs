import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { SRD52_SETTING } from '../../config/settings.ts'
import { creatures } from './creatures.ts'

test('a monster\'s Hit Points are its stat block\'s number, or rolled from its dice when the world says so, never both', () => {
  const rolled = { [SRD52_SETTING.monsterHitPoints]: 'rolled' }
  assert.deepEqual(creatures.state('goblin-warrior').hp, { value: 10, max: 10 }, 'the number given, by default')
  assert.deepEqual(creatures.state('goblin-warrior', { rng: scriptedRng([1, 2, 3]), settings: {} }).hp, { value: 10, max: 10 })
  assert.deepEqual(creatures.state('goblin-warrior', { rng: scriptedRng([1, 2, 3]), settings: rolled }).hp, { value: 6, max: 6 }, '3d6')
  const bear = creatures.state('brown-bear', { rng: scriptedRng([8, 8, 8]), settings: rolled })
  assert.equal(bear.hp.max, 24 + 6, '3d10 + 6: its Constitution with each die')
})
