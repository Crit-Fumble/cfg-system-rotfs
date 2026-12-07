import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.ts'
import { attackWith, savingThrow } from './combat.ts'
import { CONDITION_IDS, conditionsOf } from './conditions.ts'
import { creatures } from '../documents/creatures.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { walking } from '../movement/walking.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

const goblin = (): State => creatures.state('goblin-warrior')
const bo = (): State => ({ ...newcomer(), ac: 10, hp: { value: 20, max: 20 } })
const set = (state: State, ...ids: string[]): State => {
  for (const id of ids) actions.setStatus(state, id, true)
  return state
}
const formulaOf = (state: State, target: State, faces: number[], squares = 1): string | undefined => {
  const done = actions.take(state, 'attack', { id: 'bo', name: 'Bo', state: target, squares }, scriptedRng(faces), { ...NOBODY_ABOUT, id: 'g' })
  return 'logged' in done ? done.logged[0]?.rolls?.[0]?.formula : undefined
}

test('the 15 conditions are the Rules Glossary\'s, and a Game Master sets all but those play gives (Exhaustion, Grappled), then cover', () => {
  assert.equal(CONDITION_IDS.length, 15)
  assert.deepEqual(actions.statuses.map(status => status.label), [
    'Blinded', 'Charmed', 'Deafened', 'Frightened', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned', 'Prone', 'Restrained', 'Stunned',
    'Unconscious', 'Half Cover', 'Three-Quarters Cover', 'Total Cover',
  ])
})

test('Poisoned and Blinded attack at Disadvantage; Blinded, Restrained, Paralyzed and Stunned are attacked at Advantage; Invisible, by sight', () => {
  assert.equal(formulaOf(set(goblin(), 'poisoned'), bo(), [10, 3, 3]), '2d20kl+4')
  assert.equal(formulaOf(goblin(), set(bo(), 'restrained'), [3, 10, 3]), '2d20kh+4')
  // Invisible: its attack edges hold against one that does not see it, which sight says (vision.ts), not the condition alone.
  assert.equal(formulaOf(goblin(), set(bo(), 'invisible'), [10, 3]), '1d20+4', 'one who somehow sees it attacks it as any other')
  assert.equal(formulaOf(set(goblin(), 'blinded'), set(bo(), 'blinded'), [10, 3]), '1d20+4', 'both: they cancel')
})

test('Paralyzed: Incapacitated, Speed 0, fails Strength and Dexterity saves, and a hit from within 5 feet is a Critical Hit', () => {
  const held = set(bo(), 'paralyzed')
  assert.deepEqual([...conditionsOf(held)].sort(), ['incapacitated', 'paralyzed'])
  assert.deepEqual(actions.verbs(held).map(verb => verb.id), ['prone'], 'no action, Bonus Action or Reaction; it may still drop Prone')
  assert.equal(actions.threatens(held), 0, 'no Opportunity Attack')
  assert.equal(walking.pace(held, []).walk, null, 'Speed 0')
  assert.deepEqual(savingThrow(held, 'Dexterity', 5, scriptedRng([])), { success: false, rolls: [] })
  const fist = { id: 'x', name: 'Fist', bonus: 10, reach: 5, damage: [{ dice: '1d4', flat: 0, type: 'Bludgeoning' }] }
  assert.match(attackWith(fist, goblin(), { name: 'Bo', state: held }, 1, scriptedRng([5, 2, 3])).text, /Critical Hit/)
})

test('Restrained makes Dexterity saves at Disadvantage; Poisoned and Frightened ability checks; Petrified resists all damage and cannot be Poisoned', () => {
  assert.equal(savingThrow(set(bo(), 'restrained'), 'Dexterity', 10, scriptedRng([15, 3])).rolls[0]?.formula, '2d20kl')
  const searched = actions.take(set(newcomer(), 'poisoned'), 'search', null, scriptedRng([15, 3]), { ...NOBODY_ABOUT, id: 'a' })
  assert.equal('logged' in searched && searched.logged[0]?.rolls?.[0]?.formula, '2d20kl')
  const stone = set(bo(), 'petrified')
  assert.deepEqual(actions.setStatus(stone, 'poisoned', true), [{ text: 'is immune to being Poisoned.' }])
  const club = { id: 'x', name: 'Club', bonus: 10, reach: 5, damage: [{ dice: null, flat: 8, type: 'Bludgeoning' }] }
  assert.match(attackWith(club, goblin(), { name: 'Bo', state: stone }, 3, scriptedRng([15])).text, /hits for 4 Bludgeoning/)
})

test('Invisible rolls Initiative at Advantage and Incapacitated at Disadvantage; Incapacitated breaks Concentration', () => {
  assert.equal(actions.rollInitiative(set(bo(), 'invisible'), scriptedRng([5, 15]), false, {}).total, 15)
  const caster = { ...bo(), effects: [{ name: 'Expeditious Retreat', roundsLeft: 100, concentration: true, speedBonus: 0, grants: [] }] }
  assert.equal(actions.rollInitiative(set(caster, 'incapacitated'), scriptedRng([5, 15]), false, {}).total, 5)
  assert.deepEqual(caster.effects, [], 'its Concentration is broken')
})

test('Unconscious, set by hand: Prone, hands empty; it comes to still Prone; a stat block\'s condition immunities hold; conditions show as its effects', () => {
  const sleeper = { ...goblin(), hands: { main: 'Scimitar', off: null, both: false } }
  assert.deepEqual(actions.setStatus(sleeper, 'unconscious', true), [{ text: 'is Unconscious.' }])
  assert.deepEqual([sleeper.prone, sleeper.hands.main, actions.lying(sleeper)], [true, null, true])
  assert.deepEqual(actions.setStatus(sleeper, 'unconscious', false), [{ text: 'comes to, still Prone.' }])
  assert.deepEqual(actions.statusesOf(sleeper), ['prone'])
  assert.deepEqual(actions.setStatus(creatures.state('death-dog'), 'blinded', true), [{ text: 'is immune to being Blinded.' }])
  assert.deepEqual(actions.effects(set(bo(), 'poisoned')).map(effect => effect.name), ['Poisoned'])
  assert.deepEqual(actions.setStatus(bo(), 'exhaustion', true), [], 'Exhaustion is not set by hand')
})
