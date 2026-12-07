import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { harm } from '../combat/combat.ts'
import { characters } from './characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { PREGENS } from '../../config/pregens.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from './state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

/** A Fighter at level 1, its Constitution modifier +2, a d10 for its Hit Point Die. */
function fighter(): State {
  const built = characters.build(defaultOptions(START_FIELDS), PREGENS.find(pregen => pregen.id === 'tamsin-vale')!.answers)
  assert.ok('sheet' in built)
  return characters.state(built.sheet)
}
const take = (state: State, verb: string, faces: number[] = []) => {
  const done = actions.take(state, verb, null, scriptedRng(faces))
  return 'logged' in done ? done.logged[0]?.text : done.refused
}

test('a character has its class\'s Hit Point Die, one at level 1; a Game Master grants a Short or a Long Rest, never at 0 Hit Points', () => {
  const state = fighter()
  assert.deepEqual(state.hitDice, { die: 10, most: 1, spent: 0 })
  assert.deepEqual(actions.rests.map(rest => rest.id), ['short', 'long'])
  assert.deepEqual(actions.rest({ ...state, hp: { value: 0, max: 12 } }, 'short', 0).logged, [{ text: 'cannot start a Short Rest at 0 Hit Points.' }])
})

const HOUR = 3600
const takeAt = (state: State, verb: string, time: number) => {
  const done = actions.take(state, verb, null, scriptedRng([]), {
    id: '', selected: [], hidden: false, seen: false, hiding: [], side: 'party', closeFoe: false, moved: null, time,
  })
  return 'logged' in done ? done.logged[0]?.text : done.refused
}
const tick = (state: State, time: number, moved = 0) => actions.restTick(state, time, moved).map(line => line.text)

test('a Short Rest lasts an hour by its world\'s clock: Hit Point Dice spent as it lasts, the Hit Points given as it ends', () => {
  const state = { ...fighter(), hp: { value: 3, max: 12 } }
  assert.deepEqual(actions.rest(state, 'short', 0).logged, [{ text: 'starts a Short Rest: an hour, in which it may spend Hit Point Dice.' }])
  assert.deepEqual(actions.verbs(state).filter(verb => verb.cost === 'rest').map(verb => verb.label),
    ['Spend a Hit Point Die (d10, 1 left)', 'Stop the Short Rest'])
  assert.equal(take(state, 'hit-die', [5]), 'spends a Hit Point Die: 7 Hit Points when it finishes resting.')
  assert.equal(actions.verbs(state).find(verb => verb.id === 'hit-die')?.unavailable, 'No Hit Point Dice left.')
  assert.deepEqual([actions.restKind(state), actions.restLeft(state, 600)], ['short', 3000])
  assert.deepEqual(tick(state, 1800), [], 'half an hour')
  assert.equal(state.hp.value, 3, 'not yet')
  assert.deepEqual(tick(state, HOUR), ['finishes a Short Rest, an hour on, regaining 7 Hit Points.'])
  assert.deepEqual([state.hp.value, state.resting, actions.verbs(state).some(verb => verb.cost === 'rest')], [10, null, false])
})

test('damage, Initiative or a spell other than a cantrip interrupts a Short Rest: it gives nothing, and the dice rolled are not spent', () => {
  const hurt = { ...fighter(), hp: { value: 3, max: 12 } }
  actions.rest(hurt, 'short', 0)
  take(hurt, 'hit-die', [5])
  assert.equal(harm(hurt, 1, false), 'stops resting: its Short Rest is interrupted')
  assert.deepEqual([hurt.resting, hurt.hitDice?.spent, hurt.hp.value, hurt.paused ?? null], [null, 0, 2, null], 'nothing to resume')
  const wary = fighter()
  actions.rest(wary, 'short', 0)
  assert.match(actions.rollInitiative(wary, scriptedRng([10]), false, {}).logged.text, /Its Short Rest is interrupted\.$/)
  const warlock: State = { ...newcomer(), spells: ['Longstrider'], slots: { level: 1, most: 1, spent: 1, pact: true }, hitDice: { die: 8, most: 1, spent: 0 } }
  actions.rest(warlock, 'short', 0)
  assert.deepEqual(tick(warlock, HOUR), ['finishes a Short Rest, an hour on, regaining 0 Hit Points and its Pact Magic slots.'])
  assert.equal(warlock.slots?.spent, 0)
  actions.rest(warlock, 'short', HOUR)
  const cast = actions.take(warlock, 'cast:longstrider', null, scriptedRng([]))
  assert.match('logged' in cast ? cast.logged[0]?.text ?? '' : '', /its Short Rest is interrupted/)
})

test('a Long Rest lasts 8 hours by the clock, asleep or 2 hours at most on watch, and waits 16 more before another', () => {
  const state = { ...fighter(), hp: { value: 3, max: 12 } }
  actions.rest(state, 'long', 1000)
  assert.deepEqual(actions.verbs(state).filter(verb => verb.cost === 'rest').map(verb => verb.label), ['Stand watch', 'Stop the Long Rest'])
  assert.ok(actions.statusesOf(state).includes('unconscious'), '"During sleep, you have the Unconscious condition"')
  assert.equal(takeAt(state, 'stand-watch', 1000), 'stands watch.')
  assert.equal(actions.statusesOf(state).includes('unconscious'), false, 'awake on watch')
  assert.deepEqual(tick(state, 1000 + 3 * HOUR), [])
  assert.deepEqual([state.resting?.watching, state.resting?.watched], [false, 3 * HOUR], 'a watch of more than 2 hours sends it back to sleep')
  assert.equal(takeAt(state, 'stand-watch', 1000 + 3 * HOUR), 'Two hours of watch are all a Long Rest allows.')
  assert.deepEqual(tick(state, 1000 + 8 * HOUR), ['finishes a Long Rest, 8 hours on.'])
  assert.deepEqual([state.hp.value, state.hitDice?.spent], [12, 0], 'all Hit Points and Hit Point Dice back')
  assert.match(actions.rest(state, 'long', 1000 + 9 * HOUR).logged[0]?.text ?? '', /cannot start another Long Rest for 15 hours more/)
  assert.match(actions.rest(state, 'long', 1000 + 24 * HOUR).logged[0]?.text ?? '', /starts a Long Rest/, '16 hours after it ended')
})

test('a Long Rest interrupted keeps its hours: after an hour it gives a Short Rest\'s benefits, ' +
  'and resumed it needs an hour more for each interruption', () => {
  const state = { ...fighter(), hp: { value: 3, max: 12 } }
  actions.rest(state, 'long', 0)
  tick(state, 30 * 60)
  assert.equal(harm(state, 1, false), 'stops resting: its Long Rest is interrupted, and may be resumed')
  assert.deepEqual(state.paused, { before: 1800, interruptions: 1, watched: 0 })
  assert.deepEqual(actions.verbs(state).filter(verb => verb.cost === 'rest').map(verb => verb.label), ['Resume the Long Rest (0 hours rested)'])
  assert.equal(takeAt(state, 'resume-rest', 2000), 'resumes its Long Rest, 8 hours more to go.')
  assert.deepEqual(actions.restLeft(state, 2000), 9 * HOUR - 1800, 'an hour more, the half hour it had kept')
  tick(state, 2000 + 2 * HOUR)
  assert.match(actions.rollInitiative(state, scriptedRng([10, 10]), false, {}).logged.text,
    /Its Long Rest is interrupted, and may be resumed; it has a Short Rest's benefits\.$/)
  takeAt(state, 'resume-rest', 9000)
  assert.equal(actions.restLeft(state, 9000), 10 * HOUR - 1800 - 2 * HOUR, 'two interruptions, two hours more')
  assert.deepEqual(tick(state, 9000, HOUR), ['walks an hour: its Long Rest is interrupted, and may be resumed; it has a Short Rest\'s benefits.'],
    'an hour\'s walking')
})

test('time passing at once runs down what lasts on anyone', () => {
  const busy: State = {
    ...newcomer(), rage: { rounds: 100, kept: true },
    effects: [
      { name: 'Bless', roundsLeft: 10, concentration: true, speedBonus: 0, grants: [] },
      { name: 'Mage Armor', roundsLeft: 4800, concentration: false, speedBonus: 0, grants: [] },
    ],
  }
  const said = actions.passTime(busy, 3600, scriptedRng([])).map(line => line.text)
  assert.deepEqual(said, ['is no longer under Bless.', 'stops raging.'])
  assert.deepEqual(busy.effects.map(effect => [effect.name, effect.roundsLeft]), [['Mage Armor', 4200]])
  const dying = { ...newcomer(), hp: { value: 0, max: 10 } }
  const saves = actions.passTime(dying, 3600, scriptedRng([15, 15, 15])).map(line => line.text)
  assert.deepEqual([saves.at(-1), dying.stable], ['succeeds on a third death save and is Stable.', true])
})
