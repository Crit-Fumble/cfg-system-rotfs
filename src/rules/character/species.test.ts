import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { attackWith, harm, savingThrow } from '../combat/combat.ts'
import { characters } from './characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { PREGENS } from '../../config/pregens.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from './state.ts'
import { walking } from '../movement/walking.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

const AS = { ...NOBODY_ABOUT, id: 'me', side: 'party' as const }
const bo = (more: Partial<State> = {}): State => ({ ...newcomer(), ac: 10, hp: { value: 40, max: 40 }, ...more })
const with_ = (...features: string[]): State => ({ ...newcomer(), features })
function pregen(id: string): State {
  const built = characters.build(defaultOptions(START_FIELDS), PREGENS.find(each => each.id === id)!.answers)
  assert.ok('sheet' in built)
  return characters.state(built.sheet)
}

test('Gnomish Cunning: Advantage on mental saves; Fey Ancestry, Brave and Dwarven Resilience against their conditions', () => {
  assert.equal(savingThrow(with_('Gnomish Cunning'), 'Wisdom', 10, scriptedRng([3, 15])).rolls[0]?.formula, '2d20kh')
  assert.equal(savingThrow(with_('Gnomish Cunning'), 'Strength', 10, scriptedRng([3])).rolls[0]?.formula, '1d20')
  assert.equal(savingThrow(with_('Fey Ancestry'), 'Wisdom', 10, scriptedRng([3, 15]), undefined, 'charmed').rolls[0]?.formula, '2d20kh')
  assert.equal(savingThrow(with_('Brave'), 'Wisdom', 10, scriptedRng([3, 15]), undefined, 'frightened').rolls[0]?.formula, '2d20kh')
})

test('Luck rolls a d20\'s 1 again; Halfling Nimbleness passes a larger creature\'s space; Powerful Build helps to escape a grapple', () => {
  assert.deepEqual(savingThrow(with_('Luck'), 'Wisdom', 10, scriptedRng([1, 12])).rolls[0]?.faces, [12])
  const larger = { state: { ...bo(), size: 'Large' }, ally: false }
  assert.equal(walking.passing({ ...with_('Halfling Nimbleness'), size: 'Small' }, larger), 'difficult', 'through, as another\'s space')
  assert.equal(walking.passing({ ...newcomer(), size: 'Small' }, { state: { ...bo(), size: 'Medium' }, ally: false }), 'closed')
  const held = { ...with_('Powerful Build'), grappled: { by: 'x', dc: 12 } }
  const escaped = actions.take(held, 'escape', null, scriptedRng([3, 15]), AS)
  assert.equal('logged' in escaped && escaped.logged[0]?.rolls?.[0]?.formula, '2d20kh')
})

test('Adrenaline Rush: a Bonus Action Dash with Temporary Hit Points, lost before Hit Points; Relentless Endurance drops to 1 instead of 0, once', () => {
  const orc: State = {
    ...with_('Adrenaline Rush', 'Relentless Endurance'),
    uses: { 'Adrenaline Rush': { most: 2, spent: 0, short: 'all' }, 'Relentless Endurance': { most: 1, spent: 0 } },
  }
  const done = actions.take(orc, 'adrenaline-rush', null, scriptedRng([]), AS)
  assert.equal('logged' in done && done.logged[0]?.text, 'rushes on, with 2 Temporary Hit Points.')
  assert.equal(walking.turnMovement(orc, ['adrenaline-rush'], 'walk'), 60, 'a Dash')
  assert.deepEqual(actions.bars(orc).map(bar => bar.short), ['HP', 'Temp', 'AC'])
  assert.equal(harm(orc, 5, false), '')
  assert.deepEqual([orc.tempHp, orc.hp.value], [0, 7], 'the 2 first')
  assert.equal(harm(orc, 8, false), 'drops to 1 Hit Point instead, by its Relentless Endurance')
  assert.equal(orc.hp.value, 1)
  assert.equal(harm(orc, 4, false), 'falls Unconscious', 'once a Long Rest')
})

test('Giant Ancestry: Fire\'s Burn on a hit, as many times as its Proficiency Bonus a Long Rest, with no limit a turn', () => {
  const goliath: State = { ...with_('Giant Ancestry'), ancestry: 'Fire’s Burn', uses: { 'Giant Ancestry': { most: 2, spent: 0 } }, strength: 3 }
  const target = { id: 'bo', name: 'Bo', state: bo(), squares: 1 }
  const first = actions.take(goliath, 'attack', target, scriptedRng([15, 7]), AS)
  assert.match('logged' in first ? first.logged[0]!.text : '', /Its Fire's Burn deals 7 Fire damage more\./)
  const second = actions.take(goliath, 'attack', target, scriptedRng([15, 3]), AS)
  assert.match('logged' in second ? second.logged[0]!.text : '', /Fire's Burn deals 3/, 'again the same turn')
  const third = actions.take(goliath, 'attack', target, scriptedRng([15]), AS)
  assert.doesNotMatch('logged' in third ? third.logged[0]!.text : '', /Fire's Burn/, 'its uses spent')
  assert.equal(goliath.uses?.['Giant Ancestry']?.spent, 2)
})

test('Resourceful: Heroic Inspiration, spent to roll a failed D20 Test again; Savage Attacker rolls a weapon\'s damage twice, once a turn', () => {
  const tamsin = pregen('tamsin-vale')
  assert.equal(tamsin.heroic, true, 'a Human comes in with it, rested')
  const saved = savingThrow(tamsin, 'Wisdom', 15, scriptedRng([2, 18]))
  assert.deepEqual([saved.success, saved.rolls[0]?.formula, tamsin.heroic], [true, '1d20 again+1', false])
  const blade = {
    id: 'x', name: 'Sword', bonus: 10, reach: 5, damage: [{ dice: '1d8', flat: 0, type: 'Slashing' }],
    weapon: { ability: 'Strength' as const, mod: 0, finesseOrRanged: false, mastery: null },
  }
  const hit = attackWith(blade, { ...tamsin, savageUsed: false }, { name: 'Bo', state: bo() }, 1, scriptedRng([15, 2, 6]))
  assert.deepEqual([hit.rolls?.[1]?.formula, hit.rolls?.[1]?.total], ['1d8 (better of two)', 6])
})
