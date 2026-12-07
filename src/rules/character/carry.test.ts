import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'
import { characters } from './characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { carry } from './carry.ts'
import { PREGENS } from '../../config/pregens.ts'
import type { State } from '../../types/state.ts'

/** A pregen's state from its sheet, rested. */
function rested(id: string): State {
  const built = characters.build(defaultOptions(START_FIELDS), PREGENS.find(pregen => pregen.id === id)!.answers)
  assert.ok('sheet' in built)
  return characters.state(built.sheet)
}

test('a sheet that changed heals nothing: the Hit Points lost stay lost, and a higher maximum adds only what it gained', () => {
  const played = rested('tamsin-vale')
  const { max } = played.hp
  played.hp.value = max - 7
  const fresh = rested('tamsin-vale')
  fresh.hp = { value: max + 6, max: max + 6 }
  assert.deepEqual(carry(played, fresh).hp, { value: max - 1, max: max + 6 })

  const lower = rested('tamsin-vale')
  lower.hp = { value: 5, max: 5 }
  assert.deepEqual(carry(played, lower).hp, { value: 1, max: 5 }, 'a lower maximum never takes it to 0')
  played.hp.value = 0
  assert.equal(carry(played, rested('tamsin-vale')).hp.value, 0, 'one at 0 stays there')
})

test('what play spent stays spent, up to what the new sheet has, and what lasts on it carries over whole', () => {
  const played = rested('tamsin-vale')
  const [use] = Object.keys(played.uses ?? {})
  assert.ok(use, 'a Fighter has a feature with limited uses')
  played.uses![use]!.spent = 1
  played.hitDice = { ...played.hitDice!, spent: 1 }
  Object.assign(played, { exhaustion: 2, prone: true, conditions: ['poisoned'], deathSaves: { successes: 1, failures: 2 }, tempHp: 3 })
  played.effects.push({ name: 'Bless', roundsLeft: 4, concentration: false, speedBonus: 0, grants: [] })
  const carried = carry(played, rested('tamsin-vale'))
  assert.equal(carried.uses?.[use]?.spent, 1)
  assert.equal(carried.hitDice?.spent, 1)
  assert.deepEqual(
    [carried.exhaustion, carried.prone, carried.conditions, carried.deathSaves, carried.tempHp, carried.effects.map(effect => effect.name)],
    [2, true, ['poisoned'], { successes: 1, failures: 2 }, 3, ['Bless']],
  )
  carried.effects.length = 0
  assert.equal(played.effects.length, 1, 'carried as a copy')
})

test('what it holds and wears carries over while its sheet gives it the same things; new gear starts it as the new gear does', () => {
  const played = rested('tamsin-vale')
  played.hands = { main: null, off: null, both: false }
  assert.deepEqual(carry(played, rested('tamsin-vale')).hands, played.hands, 'the same gear: its hands as play left them')

  const fresh = rested('tamsin-vale')
  const regeared = { ...fresh, gear: [...fresh.gear, { name: 'Torch', count: 1 }] }
  const carried = carry(played, regeared)
  assert.deepEqual(carried.hands, fresh.hands, 'gear changed: as the new sheet starts it')
  assert.ok(carried.gear.some(item => item.name === 'Torch'))
})
