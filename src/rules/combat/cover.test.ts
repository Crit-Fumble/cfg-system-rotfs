import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.ts'
import { OPEN } from '@crit-fumble/core-engine/utils/cover'
import type { Cover } from '@crit-fumble/core-engine/types/cover'
import { coverOf } from './cover.ts'
import { creatures } from '../documents/creatures.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { Situation } from '@crit-fumble/core-engine/types/system/actions'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const goblin = (): State => creatures.state('goblin-warrior')
const bo = (): State => ({ ...newcomer(), ac: 10, hp: { value: 40, max: 40 }, type: 'Humanoid' })
const caster = (...spells: string[]): State => ({
  ...newcomer(), spells, slots: { level: 1, most: 4, spent: 0 }, casting: { attack: 5, dc: 13, mod: 3 }, features: [],
})
/** Cut off by what blocks sight, so much. */
const blocked = (share: number): Cover => ({ blocked: share, bodies: 0 })
const on = (state: State, cover: Cover = OPEN) => ({ id: 'bo', name: 'Bo', state, squares: 1, cover })
const AS = (more: Partial<Situation> = {}): Situation => ({ ...NOBODY_ABOUT, id: 'me', side: 'party', ...more })
const text = (done: ReturnType<typeof actions.take>): string => ('logged' in done ? done.logged.map(line => line.text).join(' ') : done.refused)
const hits = (done: ReturnType<typeof actions.take>): boolean | undefined => ('logged' in done ? done.logged[0]?.rolls?.[0]?.success : undefined)

test('what is cut off is cover by the SRD\'s degrees: half of it Half Cover, three quarters Three-Quarters, all of it Total', () => {
  assert.equal(coverOf({ state: bo(), cover: blocked(0.4375) }), null)
  assert.equal(coverOf({ state: bo(), cover: blocked(0.5) }), 'half-cover')
  assert.equal(coverOf({ state: bo(), cover: blocked(0.75) }), 'three-quarters-cover')
  assert.equal(coverOf({ state: bo(), cover: blocked(1) }), 'total-cover')
})

test('creatures in the way give at most Half Cover, as the SRD\'s example has one give; the more protective degree holds alone', () => {
  assert.equal(coverOf({ state: bo(), cover: { blocked: 0, bodies: 1 } }), 'half-cover')
  assert.equal(coverOf({ state: bo(), cover: { blocked: 0, bodies: 0.4375 } }), null)
  assert.equal(coverOf({ state: bo(), cover: { blocked: 0.75, bodies: 1 } }), 'three-quarters-cover', 'not added together')
})

test('cover adds to AC against an attack roll, said in the log; Total Cover cannot be attacked', () => {
  // A Goblin Warrior's +4 and a 6: 10, Bo's AC.
  assert.equal(hits(actions.take(goblin(), 'attack', on(bo()), scriptedRng([6, 3]), AS())), true)
  const covered = actions.take(goblin(), 'attack', on(bo(), blocked(0.5)), scriptedRng([6, 3]), AS())
  assert.equal(hits(covered), false, 'Half Cover: AC 12')
  assert.match(text(covered), /attacks Bo behind Half Cover with .+ and misses\./)
  assert.equal(text(actions.take(goblin(), 'attack', on(bo(), blocked(1)), scriptedRng([20]), AS())), 'Bo has Total Cover from you.')
})

test('a Game Master sets a degree of cover on the token HUD, in place of what is measured, whatever the way, and takes it away', () => {
  const behind = bo()
  assert.deepEqual(actions.setStatus(behind, 'three-quarters-cover', true), [{ text: 'is behind Three-Quarters Cover.' }])
  assert.deepEqual(actions.statusesOf(behind), ['three-quarters-cover'])
  // A 10 and +4: 14, under AC 15.
  assert.equal(hits(actions.take(goblin(), 'attack', on(behind), scriptedRng([10, 3]), AS())), false)
  assert.deepEqual(actions.setStatus(behind, 'three-quarters-cover', false), [{ text: 'is no longer behind Three-Quarters Cover.' }])
  assert.equal(hits(actions.take(goblin(), 'attack', on(behind), scriptedRng([10, 3]), AS())), true)
})

test('cover adds to a Dexterity save against a spell from its point of origin; Total Cover keeps one out of an area; Sacred Flame ignores it', () => {
  const near = [{ id: 'a', name: 'A', state: bo(), squares: 1, cover: blocked(0.5) }, { id: 'b', name: 'B', state: bo(), squares: 2, cover: blocked(1) }]
  // Burning Hands' 3d6 is 8; A's 11 and Half Cover's 2 make its DC 13, and B behind Total Cover is not caught.
  const burned = actions.take(caster('Burning Hands'), 'cast:burning-hands', null, scriptedRng([2, 3, 3, 11]), AS({ inArea: near }))
  assert.match(text(burned), /A, who makes a Dexterity save and takes 4 Fire damage\./)
  assert.doesNotMatch(text(burned), /\bB\b/)
  // Sacred Flame: "The target gains no benefit from Half Cover or Three-Quarters Cover." A 12 fails DC 13.
  assert.match(text(actions.take(caster('Sacred Flame'), 'cast:sacred-flame', on(bo(), blocked(0.75)), scriptedRng([12, 5]), AS())), /fails a Dexterity save/)
  const hidden = actions.take(caster('Sacred Flame'), 'cast:sacred-flame', on(bo(), blocked(1)), scriptedRng([12, 5]), AS())
  assert.equal(text(hidden), 'Bo has Total Cover from you.')
})
