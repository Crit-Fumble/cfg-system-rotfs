import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from './actions.ts'
import { attackWith, deathSave, harm, savingThrow, statusOf, unarmedStrike } from './combat.ts'
import { creatures } from '../documents/creatures.ts'
import { walking } from '../movement/walking.ts'
import type { State } from '../../types/state.ts'
import { diceOf, newcomer } from '../character/state.ts'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'

/** A turn started with no one else about. */
const ALONE = { id: 'self', others: [] }

const goblin = (): State => creatures.state('goblin-warrior')
/** The goblin's Scimitar attack, at its stat block's numbers. */
const scimitar = (state: State) => state.gear.find(item => item.name === 'Scimitar')!.weapon!.statBlock!

test('a creature fights by its stat block: its Hit Points, Armor Class, its weapons as gear and its other attacks; one with none is a Commoner', () => {
  const state = goblin()
  assert.deepEqual([state.hp, state.ac, state.monster], [{ value: 10, max: 10 }, 15, true])
  assert.deepEqual(scimitar(state).damage, [{ dice: '1d6', flat: 2, type: 'Slashing' }], 'its extra die with Advantage is only told')
  assert.deepEqual(state.gear.map(item => item.name), ['Scimitar', 'Shortbow'], 'its weapons are things it carries')
  assert.deepEqual(state.hands, { main: 'Scimitar', off: null, both: false }, 'the first in hand')
  const hostile = actions.verbs(state).filter(verb => verb.hostile).map(verb => [verb.label, verb.cost, verb.reach])
  assert.deepEqual(hostile, [['Attack', 'action', 1], ['Grapple', 'action', 1], ['Shove Away', 'action', 1], ['Knock Prone', 'action', 1]])
  assert.equal(creatures.state(null).hp.max, 4, 'the Commoner')
  const bear = creatures.state('brown-bear')
  assert.deepEqual([bear.attacks.map(attack => attack.name), bear.gear], [['Bite', 'Claw'], []], 'a bear\'s attacks need no hand')
  assert.deepEqual(bear.multiattack, [{ attack: 'action-1', count: 1 }, { attack: 'action-2', count: 1 }])
})

test('an attack roll hits at or over the Armor Class; a 20 always hits, doubling the dice; a 1 always misses', () => {
  const target = { name: 'Tamsin', state: { ...newcomer(), ac: 14 } }
  const attack = scimitar(goblin())
  const hit = attackWith(attack, goblin(), target, 1, scriptedRng([10, 3]))
  assert.equal(hit.text, 'attacks Tamsin with Scimitar and hits for 5 Slashing damage.')
  assert.deepEqual(hit.rolls?.map(roll => [roll.formula, roll.total, roll.success]), [['1d20+4', 14, true], ['1d6+2', 5, undefined]])
  assert.equal(target.state.hp.value, 5)
  assert.equal(attackWith(attack, goblin(), target, 1, scriptedRng([9])).text, 'attacks Tamsin with Scimitar and misses.')
  assert.equal(attackWith(attack, goblin(), { name: 'Bo', state: { ...newcomer(), ac: 30 } }, 1, scriptedRng([1])).text, 'attacks Bo with Scimitar and misses.')
  const critical = attackWith(attack, goblin(), { name: 'Bo', state: { ...newcomer(), ac: 30, hp: { value: 40, max: 40 } } }, 1, scriptedRng([20, 1, 1]))
  assert.equal(critical.text, 'attacks Bo with Scimitar, a Critical Hit, and hits for 4 Slashing damage.', 'twice the dice, and what is added once')
})

test('at 0 Hit Points a monster dies, a character falls Unconscious, and damage left over at least its maximum kills it outright', () => {
  const monster = goblin()
  assert.equal(harm(monster, 10, false), 'dies')
  assert.equal(statusOf(monster), 'dead')
  const character = { ...newcomer() }
  assert.equal(harm(character, 12, false), 'falls Unconscious')
  assert.deepEqual([statusOf(character), actions.verbs(character), walking.pace(character, []).walk], ['down', [], null], 'down, it neither acts nor moves')
  assert.equal(harm(character, 1, true), 'fails a death save (2 of 3)', 'a Critical Hit on one down is two failures')
  assert.equal(harm({ ...newcomer() }, 20, false), 'dies', 'massive damage')
  const killed = attackWith(scimitar(goblin()), goblin(), { name: 'Bo', state: { ...newcomer(), hp: { value: 1, max: 10 } } }, 1, scriptedRng([15, 3]))
  assert.equal(killed.text, 'attacks Bo with Scimitar and hits for 5 Slashing damage. Bo falls Unconscious.', 'the log names who fell')
})

test('death saves as its turn starts: 10 or more succeeds, a 1 is two failures, a 20 brings it back, three of either ends them', () => {
  const down = (): State => ({ ...newcomer(), hp: { value: 0, max: 10 }, deathSaves: { successes: 0, failures: 0 } })
  const saving = down()
  assert.equal(deathSave(saving, scriptedRng([12]))?.text, 'succeeds on a death save (1 of 3).')
  deathSave(saving, scriptedRng([10]))
  assert.equal(deathSave(saving, scriptedRng([19]))?.text, 'succeeds on a third death save and is Stable.')
  assert.deepEqual(saving.deathSaves, { successes: 0, failures: 0 }, 'Stable, its counts start again')
  assert.equal(deathSave(saving, scriptedRng([1])), null, 'a Stable one makes no more')
  const dying = down()
  assert.equal(deathSave(dying, scriptedRng([1]))?.text, 'rolls a 1 on a death save, two failures (2 of 3).')
  assert.equal(deathSave(dying, scriptedRng([5]))?.text, 'fails a third death save and dies.')
  const once = { ...dying, dead: false, deathSaves: { successes: 0, failures: 0 } }
  const last = deathSave({ ...once, deathSaves: { successes: 1, failures: 1 } }, scriptedRng([1]))
  assert.equal(last?.text, 'rolls a 1 on a death save, two failures, and dies.')
  const lucky = down()
  assert.equal(deathSave(lucky, scriptedRng([20]))?.text, 'rolls a 20 on a death save and regains 1 Hit Point.')
  assert.equal(statusOf(lucky), 'up')
  assert.deepEqual(actions.startTurn(down(), scriptedRng([15]), ALONE)[0]?.text, 'succeeds on a death save (1 of 3).', 'made as its turn starts')
  const tired = { ...down(), exhaustion: 1 }
  assert.deepEqual([deathSave(tired, scriptedRng([11]))?.text, tired.deathSaves.failures], ['fails a death save (1 of 3).', 1],
    'Exhaustion takes 2 off: 11 is 9')
})

test('damage at 0 Hit Points of at least the maximum kills; a hit on one Unconscious from within 5 feet is a Critical Hit, and it fails Strength saves', () => {
  const down = (): State => ({ ...newcomer(), hp: { value: 0, max: 10 }, deathSaves: { successes: 0, failures: 0 } })
  const lying = down()
  assert.equal(harm(lying, 9, false), 'fails a death save (1 of 3)')
  assert.equal(harm(lying, 10, false), 'dies', 'its Hit Point maximum or more, dealt at 0')
  const attack = { id: 'x', name: 'Fist', bonus: 10, reach: 5, damage: [{ dice: '1d4', flat: 0, type: 'Bludgeoning' }] }
  const near = attackWith(attack, goblin(), { name: 'A', state: down() }, 1, scriptedRng([5, 2, 3]))
  assert.match(near.text, /a Critical Hit/)
  assert.equal(near.rolls?.[1]?.formula, '2d4', 'the dice doubled')
  assert.doesNotMatch(attackWith(attack, goblin(), { name: 'B', state: down() }, 3, scriptedRng([5, 2])).text, /Critical/, 'not from farther')
  assert.deepEqual(savingThrow(down(), 'Strength', 5, scriptedRng([])), { success: false, rolls: [] }, 'failed, with no roll')
  assert.equal(savingThrow(down(), 'Wisdom', 5, scriptedRng([10])).success, true, 'a Wisdom save is rolled')
})

test('a Long Rest needs at least 1 Hit Point; a fall deals its damage and lays the faller Prone', () => {
  const down = { ...newcomer(), hp: { value: 0, max: 10 }, stable: true }
  assert.deepEqual(actions.rest(down, 'long', 0).logged, [{ text: 'cannot start a Long Rest at 0 Hit Points.' }])
  assert.equal(down.hp.value, 0)
  const faller = { ...newcomer(), hp: { value: 20, max: 20 } }
  assert.equal(walking.fell(faller, 20, scriptedRng([3, 4]))[0]?.text, 'falls 20 feet, takes 7 Bludgeoning damage and lands Prone.')
  assert.deepEqual([faller.hp.value, actions.lying(faller)], [13, true])
  const far = { ...newcomer(), hp: { value: 5, max: 20 } }
  assert.match(walking.fell(far, 30, scriptedRng([6, 6, 6]))[0]?.text ?? '', /lands Prone\. It falls Unconscious\.$/)
  const stone = { ...newcomer(), hp: { value: 20, max: 20 }, immunities: ['Bludgeoning'] }
  assert.equal(walking.fell(stone, 20, scriptedRng([3, 4]))[0]?.text, 'falls 20 feet, and takes no damage.', 'immune, it takes none, and is not Prone')
  assert.equal(stone.prone, false)
})

test('Unconscious is Prone too: from afar, Prone\'s Disadvantage cancels its Advantage', () => {
  const archer = { ...goblin(), hands: { main: 'Shortbow', off: null, both: true } }
  const lying = { id: 'bo', name: 'Bo', state: { ...newcomer(), hp: { value: 0, max: 10 } }, squares: 6 }
  const shot = actions.take(archer, 'attack', lying, scriptedRng([15, 3]), { ...NOBODY_ABOUT, id: 'g' })
  assert.ok(!('refused' in shot) && shot.logged[0]?.rolls?.[0]?.formula.startsWith('1d20'), 'one d20: the two cancel')
})

test('Exhaustion takes 2 a level off every D20 Test, an attack roll among them', () => {
  const tired = { ...goblin(), exhaustion: 2 }
  const attack = { id: 'x', name: 'Fist', bonus: 0, reach: 5, damage: [{ dice: null, flat: 1, type: 'Bludgeoning' }] }
  const missed = attackWith(attack, tired, { name: 'A', state: { ...newcomer(), ac: 10 } }, 1, scriptedRng([12]))
  assert.deepEqual([missed.rolls?.[0]?.formula, missed.rolls?.[0]?.total, missed.text], ['1d20-4', 8, 'attacks A with Fist and misses.'])
  assert.deepEqual(savingThrow({ ...newcomer(), exhaustion: 1 }, 'Wisdom', 10, scriptedRng([11])).rolls[0]?.total, 9)
})

test('resistance halves a damage type, immunity stops it, vulnerability doubles it, and both apply in that order; an Unarmed Strike is 1 plus Strength', () => {
  const attack = { id: 'x', name: 'Fist', bonus: 10, reach: 5, damage: [{ dice: null, flat: 6, type: 'Fire' }] }
  const resistant = { ...newcomer(), resistances: ['Fire'] }
  assert.match(attackWith(attack, goblin(), { name: 'A', state: resistant }, 1, scriptedRng([15])).text, /hits for 3 Fire damage/)
  assert.match(attackWith(attack, goblin(), { name: 'B', state: { ...newcomer(), immunities: ['Fire'] } }, 1, scriptedRng([15])).text, /hits for 0 Fire damage/)
  const vulnerable = { ...newcomer(), vulnerabilities: ['Fire'], hp: { value: 20, max: 20 } }
  assert.match(attackWith(attack, goblin(), { name: 'C', state: vulnerable }, 1, scriptedRng([15])).text, /12 Fire/)
  const both = { ...newcomer(), resistances: ['Fire'], vulnerabilities: ['Fire'], hp: { value: 20, max: 20 } }
  assert.match(attackWith({ ...attack, damage: [{ dice: null, flat: 7, type: 'Fire' }] }, goblin(), { name: 'D', state: both }, 1, scriptedRng([15])).text,
    /hits for 6 Fire/, 'halved to 3, then doubled')
  assert.deepEqual(unarmedStrike({ ...newcomer(), strength: 3 }).damage, [{ dice: null, flat: 4, type: 'Bludgeoning' }])
  assert.deepEqual(diceOf('2d6 + 3'), { dice: '2d6', flat: 3 })
})

test('a creature\'s Attack is its Multiattack, its listed attacks made on one target; a long rest gives a character its Hit Points back', () => {
  const bear = creatures.state('brown-bear')
  const target = { ...newcomer(), ac: 1, hp: { value: 100, max: 100 } }
  const done = actions.take(bear, 'attack', { name: 'Tamsin', state: target, squares: 1 }, scriptedRng([10, 4, 10, 2]))
  assert.ok('logged' in done)
  assert.deepEqual(done.logged.map(line => line.text), [
    'attacks Tamsin with Bite and hits for 7 Piercing damage.',
    'attacks Tamsin with Claw and hits for 5 Slashing damage.',
  ])
  const hurt = { ...newcomer(), hp: { value: 2, max: 10 } }
  actions.rest(hurt, 'long', 0)
  actions.restTick(hurt, 8 * 3600, 0)
  assert.equal(hurt.hp.value, 10)
  assert.deepEqual(actions.take(goblin(), 'attack', { name: 'a barrel', state: null }, scriptedRng([])), { refused: 'a barrel cannot be attacked.' })
})

test('Initiative is a d20 and the Initiative bonus; one leaving its reach draws its Opportunity Attack, its Reaction back as its turn starts', () => {
  const state = goblin()
  const rolled = actions.rollInitiative(state, scriptedRng([12]), false, {})
  assert.deepEqual([rolled.total, rolled.logged.text, rolled.logged.rolls?.[0]?.formula], [14, 'rolls Initiative: 14.', '1d20+2'])
  const surprised = actions.rollInitiative(state, scriptedRng([12, 5]), true, {})
  assert.deepEqual([surprised.total, surprised.logged.text, surprised.logged.rolls?.[0]?.formula],
    [7, 'rolls Initiative at Disadvantage (surprised): 7.', '2d20kl+2'],
    'surprised, at Disadvantage')
  assert.equal(actions.idleVerb, 'dodge', 'one doing nothing on its turn Dodges, as the SRD advises')
  assert.equal(actions.threatens(state), 1, 'its Scimitar\'s reach')
  const target = { name: 'Tamsin', state: { ...newcomer(), ac: 1, hp: { value: 20, max: 20 } }, squares: 1 }
  assert.deepEqual(actions.react(state, 'leaves', target, scriptedRng([10, 3]), [], 'g').map(line => line.text), [
    'makes an Opportunity Attack on Tamsin with Scimitar and hits for 5 Slashing damage.',
  ])
  assert.equal(actions.threatens(state), 0, 'its Reaction spent')
  assert.deepEqual(actions.react(state, 'leaves', target, scriptedRng([10, 3]), [], 'g'), [])
  actions.startTurn(state, scriptedRng([]), ALONE)
  assert.equal(actions.threatens(state), 1)
  state.hands = { main: 'Shortbow', off: null, both: true }
  assert.match(actions.react(state, 'leaves', target, scriptedRng([10]), [], 'g')[0]?.text ?? '', /with an Unarmed Strike/, 'a bow is no melee weapon')
})

test('damage taken while concentrating calls for a Constitution save against 10 or half the damage; down, concentration ends', () => {
  const concentrating = (): State => ({
    ...newcomer(), hp: { value: 30, max: 30 }, effects: [{ name: 'Expeditious Retreat', roundsLeft: 100, concentration: true, speedBonus: 0, grants: [] }],
  })
  const attack = { id: 'x', name: 'Fist', bonus: 10, reach: 5, damage: [{ dice: null, flat: 24, type: 'Bludgeoning' }] }
  const kept = concentrating()
  const held = attackWith(attack, goblin(), { name: 'Bo', state: kept }, 1, scriptedRng([15, 12]))
  assert.deepEqual([held.text.endsWith('Bo keeps concentrating on Expeditious Retreat.'), held.rolls?.at(-1)?.dc], [true, 12], 'half of 24')
  const lost = concentrating()
  assert.match(
    attackWith({ ...attack, damage: [{ dice: null, flat: 4, type: 'Bludgeoning' }] }, goblin(), { name: 'Bo', state: lost }, 1, scriptedRng([15, 9])).text,
    /Bo loses concentration on Expeditious Retreat\.$/,
  )
  assert.deepEqual(lost.effects, [], 'DC 10 at least')
  const dropped = { ...concentrating(), hp: { value: 3, max: 30 } }
  assert.match(attackWith(attack, goblin(), { name: 'Bo', state: dropped }, 1, scriptedRng([15])).text,
    /Bo falls Unconscious\. Bo stops concentrating on Expeditious Retreat\.$/)
})

test('a Game Master brings one down or dead back with 1 Hit Point, its death saves cleared, still Prone; one up is left be', () => {
  const dead = { ...newcomer(), hp: { value: 0, max: 10 }, dead: true, prone: true, deathSaves: { successes: 1, failures: 3 } }
  assert.deepEqual(actions.revive(dead), [{ text: 'is brought back with 1 Hit Point.' }])
  assert.deepEqual([dead.dead, dead.hp.value, dead.deathSaves, dead.prone, statusOf(dead)], [false, 1, { successes: 0, failures: 0 }, true, 'up'])
  assert.deepEqual(actions.revive(dead), [], 'up already')
})
