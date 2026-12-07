import assert from 'node:assert/strict'
import { test } from 'node:test'
import { actions } from '../combat/actions.ts'
import { creatures } from '../documents/creatures.ts'
import { characters } from '../character/characters.ts'
import { START_FIELDS } from '../../config/start.ts'
import { PREGENS } from '../../config/pregens.ts'
import { walking } from '../movement/walking.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { defaultOptions } from '@crit-fumble/core-engine/utils/options'

/** A turn started with no one else about. */
const ALONE = { id: 'self', others: [] }

/** A pregen's state in play, as it comes in, but for what rolls more dice for its origin (Savage Attacker, Heroic Inspiration): its own tests have those. */
function pregen(id: string): State {
  const built = characters.build(defaultOptions(START_FIELDS), PREGENS.find(each => each.id === id)!.answers)
  assert.ok('sheet' in built)
  const state = characters.state(built.sheet)
  return { ...state, features: state.features.filter(name => name !== 'Savage Attacker'), heroic: false }
}
const at = (state: State, name: string) => actions.gear(state).items.find(item => item.name === name)
const target = (squares: number, hp = 100) => ({ name: 'Bo', state: { ...newcomer(), ac: 1, hp: { value: hp, max: hp } }, squares })
const lines = (done: ReturnType<typeof actions.take>) => ('logged' in done ? done.logged : [])
const endRound = (state: State) => actions.startTurn(state, scriptedRng([]), ALONE)

test('a character comes in with its armor and Shield on and its kit\'s first weapon in hand, its Armor Class as its sheet says', () => {
  const tamsin = pregen('tamsin-vale')
  assert.deepEqual([tamsin.worn, tamsin.hands, tamsin.ac], ['Chain Mail', { main: 'Greatsword', off: null, both: true }, 16], 'a Two-Handed weapon in both')
  const orsa = pregen('orsa-deepdelve')
  assert.deepEqual([orsa.worn, orsa.hands], ['Chain Shirt', { main: 'Mace', off: 'Shield', both: false }])
  assert.deepEqual(at(tamsin, 'Greatsword'), {
    name: 'Greatsword', count: 1, about: '2d6 Slashing, Heavy, Two-Handed', at: ['both'], places: [{ id: 'both', label: 'Both hands' }], kind: 'weapon',
  })
  assert.equal(at(tamsin, 'Chain Mail')?.kind, 'worn', 'armor is worn, as a Shield is')
  assert.deepEqual(at(tamsin, 'Spear')?.places.map(place => place.id), ['main', 'off', 'both'], 'a Versatile weapon in one hand or both')
  assert.deepEqual(at(orsa, 'Shield')?.at, ['off'])
  const pell = pregen('pell-underbough')
  assert.equal(at(pell, 'Daggers')?.count, 4, 'the same things from both kits are put together')
})

test('Attack is made with the weapon in the main hand, or an Unarmed Strike with none', () => {
  const tamsin = pregen('tamsin-vale')
  const hostile = actions.verbs(tamsin).filter(verb => verb.hostile)
  assert.deepEqual(hostile.map(verb => [verb.id, verb.label, verb.cost, verb.reach])[0], ['attack', 'Attack', 'action', 1])
  const swing = lines(actions.take(tamsin, 'attack', target(1), scriptedRng([10, 3, 4])))
  assert.deepEqual(swing.map(line => [line.text, line.rolls?.map(roll => roll.formula)]), [
    ['attacks Bo with Greatsword and hits for 10 Slashing damage.', ['1d20+5', '2d6min3+3']], // Great Weapon Fighting
  ])
  assert.deepEqual(actions.equip(tamsin, 'Greatsword', null, []), { logged: [{ text: 'stows a Greatsword.' }] })
  const punch = lines(actions.take(tamsin, 'attack', target(1), scriptedRng([10])))[0]
  assert.equal(punch?.text, 'attacks Bo with an Unarmed Strike and hits for 4 Bludgeoning damage.')
})

test('one weapon is drawn or stowed a round, and one more with the Attack action selected', () => {
  const tamsin = pregen('tamsin-vale')
  const refused = { refused: 'One weapon is drawn or stowed a round, and one more with the Attack action.' }
  assert.deepEqual(actions.equip(tamsin, 'Flail', 'main', []), refused, 'stowing the Greatsword and drawing the Flail is two')
  assert.deepEqual(actions.equip(tamsin, 'Flail', 'main', ['attack']), { logged: [{ text: 'holds a Flail in the main hand.' }] })
  assert.deepEqual(actions.equip(tamsin, 'Spear', 'off', ['attack']), refused, 'and that was both this round')
  endRound(tamsin)
  assert.deepEqual(actions.equip(tamsin, 'Spear', 'off', []), { logged: [{ text: 'holds a Spear in the off hand.' }] })
  assert.deepEqual(tamsin.hands, { main: 'Flail', off: 'Spear', both: false })
  assert.deepEqual(actions.equip(tamsin, 'Spear', 'main', []), refused, 'the Flail it puts away is a second')
  assert.deepEqual(actions.equip(tamsin, 'Spear', 'main', ['attack']), { logged: [{ text: 'holds a Spear in the main hand.' }] })
  assert.deepEqual(tamsin.hands, { main: 'Spear', off: null, both: false })
  endRound(tamsin)
  actions.equip(tamsin, 'Spear', 'off', [])
  assert.deepEqual(actions.equip(tamsin, 'Spear', 'main', []), { logged: [{ text: 'holds a Spear in the main hand.' }] }, 'from hand to hand is free')
  actions.equip(tamsin, 'Spear', 'both', [])
  assert.deepEqual(lines(actions.take(tamsin, 'attack', target(1), scriptedRng([10, 5])))[0]?.rolls?.[1]?.formula, '1d8min3+3',
    'a Versatile weapon in both hands, with Great Weapon Fighting')
})

test('a thrown weapon is used up, at Disadvantage beyond its normal range; a bow shoots its arrows, and without any it cannot', () => {
  const tamsin = pregen('tamsin-vale')
  actions.equip(tamsin, 'Javelins', 'main', ['attack'])
  assert.equal(actions.verbs(tamsin).find(verb => verb.id === 'attack')?.reach, 24, 'its long range')
  const thrown = lines(actions.take(tamsin, 'attack', target(4), scriptedRng([10, 3])))[0]
  assert.equal(thrown?.text, 'attacks Bo with Javelin (thrown) and hits for 6 Piercing damage. Its Slow takes 10 feet off Bo\'s Speed.', 'her Javelin mastery')
  assert.equal(at(tamsin, 'Javelins')?.count, 7)
  const far = lines(actions.take(tamsin, 'attack', target(10), scriptedRng([15, 3, 3])))[0]
  assert.match(far?.text ?? '', /^attacks Bo with Javelin \(thrown\) at Disadvantage \(long range\) and hits/)
  assert.deepEqual(far?.rolls?.[0]?.faces, [15, 3])
  const stab = lines(actions.take(tamsin, 'attack', target(1), scriptedRng([10, 3])))[0]
  assert.match(stab?.text ?? '', /^attacks Bo with Javelin and hits for 6 Piercing damage\./, 'in reach, a stab')
  endRound(tamsin)
  actions.equip(tamsin, 'Shortbow', 'both', ['attack'])
  tamsin.gear.find(item => item.name === 'Arrows')!.count = 1
  assert.equal(lines(actions.take(tamsin, 'attack', target(6), scriptedRng([10, 3])))[0]?.text, 'attacks Bo with Shortbow and hits for 4 Piercing damage.')
  assert.equal(at(tamsin, 'Arrows'), undefined, 'the last arrow gone')
  assert.equal(actions.verbs(tamsin).find(verb => verb.id === 'attack')?.unavailable, 'No Arrows left.')
})

test('an Off-Hand Attack follows an Attack with a Light weapon, with another in the off hand, adding no modifier to its damage', () => {
  const pell = pregen('pell-underbough')
  assert.deepEqual(pell.hands.main, 'Daggers')
  assert.equal(actions.verbs(pell).some(verb => verb.id === 'off-hand-attack'), false, 'nothing in the off hand')
  actions.equip(pell, 'Shortsword', 'off', [])
  const off = actions.verbs(pell).find(verb => verb.id === 'off-hand-attack')
  assert.deepEqual([off?.label, off?.cost], ['Off-Hand Attack', 'bonus'])
  assert.deepEqual(lines(actions.take(pell, 'off-hand-attack', target(1), scriptedRng([10, 4]))), [], 'no Attack yet this round')
  lines(actions.take(pell, 'attack', target(1), scriptedRng([10, 2])))
  const second = lines(actions.take(pell, 'off-hand-attack', target(1), scriptedRng([10, 4])))[0]
  assert.equal(second?.text, 'attacks Bo with Shortsword and hits for 4 Piercing damage.', 'Dexterity not added')
})

test('armor takes minutes to put on and take off, the character doing nothing else meanwhile; a Shield takes the turn\'s Action, at once', () => {
  const tamsin = pregen('tamsin-vale')
  assert.deepEqual(actions.equip(tamsin, 'Chain Mail', null, []), { logged: [{ text: 'starts taking off Chain Mail, which takes 5 minutes.' }] })
  assert.deepEqual(actions.gear(tamsin).busy, { text: 'Taking off Chain Mail', item: 'Chain Mail', roundsLeft: 50 })
  assert.equal(actions.verbs(tamsin).every(verb => verb.unavailable === 'Busy taking off Chain Mail.'), true)
  assert.equal(walking.pace(tamsin, []).walk, null, 'it stays where it is')
  assert.deepEqual(actions.equip(tamsin, 'Flail', 'main', ['attack']), { refused: 'It is busy taking off Chain Mail.' })
  for (let round = 0; round < 49; round++) endRound(tamsin)
  assert.equal(tamsin.worn, 'Chain Mail', 'still on until the last round')
  assert.deepEqual(endRound(tamsin).map(line => line.text), ['takes off Chain Mail.'])
  assert.deepEqual([tamsin.worn, tamsin.ac, actions.gear(tamsin).busy], [null, 11, null])
  actions.equip(tamsin, 'Chain Mail', 'worn', [])
  assert.deepEqual(actions.equip(tamsin, 'Chain Mail', 'worn', []), { logged: [{ text: 'stops putting on Chain Mail.' }] }, 'again, it stops')
  const orsa = pregen('orsa-deepdelve')
  const ac = orsa.ac
  assert.deepEqual(actions.equip(orsa, 'Shield', null, []), { logged: [{ text: 'sets down a Shield.' }] })
  assert.equal(orsa.ac, ac - 2, 'its Armor Class goes down at once')
  assert.equal(actions.verbs(orsa).find(verb => verb.id === 'attack')?.unavailable, 'Busy setting down a Shield.')
  assert.equal(actions.verbs(orsa).find(verb => verb.id === 'dash')?.unavailable, 'Busy setting down a Shield.', 'its Action')
  assert.deepEqual(endRound(orsa).map(line => line.text), [])
  assert.equal(actions.verbs(orsa).find(verb => verb.id === 'attack')?.unavailable, undefined, 'its next turn, it may act')
  assert.deepEqual(actions.equip(orsa, 'Shield', 'off', []), { logged: [{ text: 'takes up a Shield.' }] })
  assert.equal(orsa.ac, ac, 'and up again at once')
  assert.equal(at(pregen('ilwen-ashgrove'), 'Robe')?.places.length, 0, 'clothes go nowhere')
})

test('a creature swings the weapon in its hand; to shoot, it draws its bow first', () => {
  const goblin = creatures.state('goblin-warrior')
  assert.equal(lines(actions.take(goblin, 'attack', target(1), scriptedRng([10, 3])))[0]?.text, 'attacks Bo with Scimitar and hits for 5 Slashing damage.')
  assert.deepEqual(lines(actions.take(goblin, 'attack', target(10), scriptedRng([]))), [], 'a Scimitar does not reach')
  assert.deepEqual(actions.equip(goblin, 'Shortbow', 'both', ['attack']), { logged: [{ text: 'holds a Shortbow in both hands.' }] })
  assert.equal(lines(actions.take(goblin, 'attack', target(10), scriptedRng([10, 3])))[0]?.text, 'attacks Bo with Shortbow and hits for 5 Piercing damage.')
  assert.equal(at(goblin, 'Shortbow')?.count, 1, 'a creature\'s arrows are not counted')
})
