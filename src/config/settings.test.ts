import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../rules/combat/actions.ts'
import { creatures } from '../rules/documents/creatures.ts'
import { SETTINGS, SRD52_SETTING } from './settings.ts'
import { newcomer } from '../rules/character/state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

test('the 5e settings are each the SRD\'s own option, in its namespace, defaulting to the rule as printed', () => {
  assert.ok(SETTINGS.every(field => field.key.startsWith('srd52.') && field.choices.some(choice => choice.value === field.default)))
  assert.deepEqual([SRD52_SETTING.monsterHitPoints, SRD52_SETTING.initiativeScores].map(key => SETTINGS.find(field => field.key === key)?.default),
    ['average', 'none'])
})

test('a monster\'s Hit Points are its stat block\'s number, or rolled from its dice when the world says so, never both', () => {
  const rolled = { [SRD52_SETTING.monsterHitPoints]: 'rolled' }
  assert.deepEqual(creatures.state('goblin-warrior').hp, { value: 10, max: 10 }, 'the number given, by default')
  assert.deepEqual(creatures.state('goblin-warrior', { rng: scriptedRng([1, 2, 3]), settings: {} }).hp, { value: 10, max: 10 })
  assert.deepEqual(creatures.state('goblin-warrior', { rng: scriptedRng([1, 2, 3]), settings: rolled }).hp, { value: 6, max: 6 }, '3d6')
  const bear = creatures.state('brown-bear', { rng: scriptedRng([8, 8, 8]), settings: rolled })
  assert.equal(bear.hp.max, 24 + 6, '3d10 + 6: its Constitution with each die')
})

test('Initiative scores instead of rolls: a monster\'s, or everyone\'s, 10 and the modifier, 5 less for one surprised', () => {
  const goblin = creatures.state('goblin-warrior')
  const hero = { ...newcomer(), initiative: 3 }
  const monsters = { [SRD52_SETTING.initiativeScores]: 'monsters' }
  assert.deepEqual(actions.rollInitiative(goblin, scriptedRng([]), false, monsters), { total: 12, logged: { text: 'takes its Initiative score: 12.' } })
  assert.equal(actions.rollInitiative(goblin, scriptedRng([]), true, monsters).total, 7, 'surprised: Disadvantage takes 5 off')
  assert.equal(actions.rollInitiative(hero, scriptedRng([15]), false, monsters).total, 18, 'a character still rolls')
  assert.equal(actions.rollInitiative(hero, scriptedRng([]), false, { [SRD52_SETTING.initiativeScores]: 'everyone' }).total, 13)
})
