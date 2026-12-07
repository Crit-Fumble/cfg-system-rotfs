import assert from 'node:assert/strict'
import { test } from 'node:test'
import { scriptedRng } from '@crit-fumble/core-engine/utils/dice'
import { abilityCheck } from '../combat/checks.ts'
import { travel } from './travel.ts'
import { walking } from './walking.ts'
import type { State } from '../../types/state.ts'
import { newcomer } from '../character/state.ts'

const DASH = ['dash']
const BOTH = ['dash', 'dash-bonus']

test('a character with no sheet moves as a level 1 character: Speed 30, a square a second, half that with Dash selected', () => {
  const state = newcomer()
  assert.deepEqual(walking.pace(state, []), { walk: 1, hurried: null }, 'nothing selected hurries it')
  assert.deepEqual(walking.pace(state, DASH), { walk: 1, hurried: 0.5 })
  assert.deepEqual(walking.describe(state), ['Speed 30 ft.'])
})

test('a Dash as the Action and another as the Bonus Action run at three times the walk, round after round, at no cost', () => {
  const state = newcomer()
  assert.deepEqual(walking.pace(state, BOTH), { walk: 1, hurried: 1 / 3 })
  assert.deepEqual({ ...state }, newcomer(), 'reading the pace changes nothing about the character')
})

test('each Exhaustion level takes 5 feet off the Speed, and one with no Speed left does not move', () => {
  const tired: State = { ...newcomer(), exhaustion: 2 }
  assert.deepEqual(walking.pace(tired, DASH), { walk: 1.5, hurried: 0.75 }, 'a Speed of 20 takes a second and a half a square')
  assert.deepEqual(walking.describe(tired), ['Speed 20 ft.', 'Exhaustion 2.'])
  const worn: State = { ...newcomer(), exhaustion: 5 }
  assert.deepEqual(walking.pace(worn, DASH), { walk: 6, hurried: 3 }, 'a Speed of 5: a square a round, two with Dash')
  assert.deepEqual(walking.pace({ ...worn, exhaustion: 6 }, DASH), { walk: null, hurried: null })
})

test('climbing and swimming cost a foot more for each foot, with no Climb or Swim Speed; flying and burrowing need a Speed of their own', () => {
  const state = newcomer()
  const walk = walking.pace(state, []).walk!
  assert.deepEqual(walking.actions(state), ['walk', 'climb', 'swim'])
  assert.equal(walking.pace(state, [], 'climb').walk, walk * 2)
  assert.equal(walking.pace(state, ['dash'], 'swim').hurried, walk)
  assert.deepEqual([walking.pace(state, [], 'fly'), walking.pace(state, [], 'burrow')], [{ walk: null, hurried: null }, { walk: null, hurried: null }])
  assert.deepEqual(walking.describe(state, ['walk', 'swim']).at(0), 'Speed 30 ft, Swim 15 ft.', 'a Swim Speed of half its Speed, where it can swim')
  assert.deepEqual(walking.describe(state, ['walk', 'climb', 'fly']).at(0), 'Speed 30 ft, Climb 15 ft.', 'and none for a way it does not have')
})

test('a fall does 1d6 Bludgeoning damage for every 10 feet, 20d6 at most, and leaves the faller Prone', () => {
  const state = newcomer()
  assert.deepEqual(walking.fell(state, 25, scriptedRng([3, 4])), [{
    text: 'falls 25 feet, takes 7 Bludgeoning damage and lands Prone.', rolls: [{ label: 'Falling', formula: '2d6', faces: [3, 4], total: 7 }],
  }])
  assert.deepEqual(walking.fell(state, 5, scriptedRng([])), [{ text: 'drops 5 feet, unhurt.' }])
  assert.equal(walking.fell(state, 500, scriptedRng(Array<number>(20).fill(1)))[0]?.rolls?.[0]?.formula, '20d6')
})

test('on its turn a character moves its Speed in feet, its Speed again for each Dash taken; a square costs 5 feet, 10 climbed or in Difficult Terrain', () => {
  const state = newcomer()
  assert.equal(walking.turnMovement(state, [], 'walk'), 30)
  assert.equal(walking.turnMovement(state, BOTH, 'walk'), 90)
  assert.deepEqual(
    [walking.stepCost(state, 'walk', 1), walking.stepCost(state, 'walk', 2), walking.stepCost(state, 'climb', 1), walking.stepCost(state, 'climb', 2)],
    [5, 10, 10, 15],
    'climbing in Difficult Terrain costs both extra feet',
  )
  assert.equal(walking.turnMovement(state, [], 'fly'), null, 'no Fly Speed, no flying')
  assert.deepEqual(walking.describe(state, [], 15), ['Speed 30 ft.', 'Movement left 15 ft.'])
})

test('a Speed of its own for a way of moving is used moving that way, with no foot more', () => {
  const bat: State = { ...newcomer(), speed: 5, speeds: { fly: 30 } }
  assert.deepEqual(walking.actions(bat), ['walk', 'climb', 'swim', 'fly'])
  assert.equal(walking.turnMovement(bat, [], 'fly'), 30)
  assert.equal(walking.stepCost(bat, 'fly', 1), 5)
  assert.deepEqual(walking.pace(bat, [], 'fly'), { walk: 1, hurried: null }, 'flying 30 feet a round, a square a second')
})

test('moving around others on its turn: an ally\'s or a Tiny creature\'s space is open, a foe\'s closed, one two sizes apart Difficult Terrain', () => {
  const me = newcomer()
  const foe = newcomer()
  assert.equal(walking.passing(me, { state: foe, ally: true }), 'open')
  assert.equal(walking.passing(me, { state: foe, ally: false }), 'closed')
  assert.equal(walking.passing(me, { state: { ...foe, size: 'Tiny' }, ally: false }), 'open')
  assert.equal(walking.passing(me, { state: { ...foe, size: 'Huge' }, ally: false }), 'difficult')
  assert.equal(walking.passing(me, { state: { ...foe, hp: { value: 0, max: 10 } }, ally: false }), 'difficult', 'an Incapacitated one, down at 0 Hit Points')
})

test('ending its turn in another\'s space a creature falls Prone, unless it is Tiny or larger than the other', () => {
  const me = newcomer()
  assert.deepEqual(walking.sharing(me, [newcomer()]), [{ text: 'ends its turn in another\'s space, and falls Prone.' }])
  assert.ok(me.prone)
  assert.deepEqual(walking.sharing({ ...newcomer(), size: 'Large' }, [newcomer()]), [])
  assert.deepEqual(walking.sharing({ ...newcomer(), size: 'Tiny' }, [newcomer()]), [])
})

test('exploring, how many creatures share a square is the Game Master\'s call by size, four Small or Medium by default; Large and larger fill theirs', () => {
  const medium = newcomer()
  assert.equal(walking.places(medium, {}), 1, 'four to a square, cramped')
  assert.equal(walking.places(medium, { 'srd52.squareShare.medium': '1' }), 4, 'set to one, as the SRD gives each its own square')
  assert.equal(walking.places({ ...medium, size: 'Small' }, { 'srd52.squareShare.medium': '1', 'srd52.squareShare.small': '2' }), 2)
  assert.equal(walking.places({ ...medium, size: 'Tiny' }, { 'srd52.squareShare.tiny': '4' }), 1)
  assert.equal(walking.places({ ...medium, size: 'Large' }, {}), 4, 'a Large creature fills each square of its space')
  assert.equal(walking.places({ ...medium, size: 'Gargantuan' }, { 'srd52.squareShare.gargantuan': '4' }), 4, 'which no setting shares')
  assert.equal(walking.places(medium, { 'srd52.squareShare.medium': '3' }), 1, 'a value not among the choices is the default')
})

test('a creature\'s space is as many squares across as the SRD\'s Creature Size table gives it in feet: Medium and smaller one, Large two', async () => {
  const { creatures } = await import('../documents/creatures.ts')
  const across = ['imp', 'goblin-warrior', 'ogre', 'balor', 'ancient-black-dragon'].map(id => walking.space(creatures.state(id)))
  assert.deepEqual(across, [1, 1, 2, 3, 4], 'Tiny, Medium (or Small), Large, Huge, Gargantuan')
  assert.equal(walking.space(newcomer()), 1, 'a character, of a Small or Medium species')
})

test('on the map a Small creature stands at three quarters of a Medium one and a Tiny one at half, larger than true scale to be seen', async () => {
  const { creatures } = await import('../documents/creatures.ts')
  const drawn = ['imp', 'goblin-warrior', 'ogre'].map(id => walking.drawnScale(creatures.state(id)))
  assert.deepEqual(drawn, [0.5, 0.75, 1], 'Tiny, Small, Large; a larger one is drawn by its space')
  assert.equal(walking.drawnScale({ ...newcomer(), size: 'Small' }), 0.75, 'a Small character, as a halfling or gnome')
  assert.equal(walking.drawnScale(newcomer()), 1, 'a Medium one')
})

test('Slower Travelers: one whose Speed is reduced to half or less of normal holds its group to a Slow pace', () => {
  const state = newcomer()
  assert.deepEqual([travel.paces.map(pace => pace.id), travel.initial, travel.hours], [['slow', 'normal', 'fast'], 'normal', 8], 'as dnd5e names them')
  assert.equal(travel.holds(state), null)
  state.exhaustion = 2
  assert.equal(travel.holds(state), null, 'Speed 20 of 30')
  state.exhaustion = 3
  assert.equal(travel.holds(state), 'slow', 'Speed 15 of 30')
})

test('Travel Terrain: the predominant terrain sets the fastest pace, a good road one step faster; a country it does not name sets none', () => {
  const fastest = (terrain: string, road = false): string | null => travel.fastest(terrain, road)
  assert.deepEqual([fastest('Mountain'), fastest('Hill'), fastest('Hill', true), fastest('Grassland')], ['slow', 'normal', 'fast', 'fast'])
  assert.equal(travel.fastest('Moonscape', false), null)
  assert.equal(travel.journeySeconds('normal', 1), 20 * 60, 'a mile in 20 minutes at a Normal pace')
})

test('Extended Travel: each hour of travel past 8 since a Long Rest ends in a Constitution save, DC 10 plus the hours past 8, or Exhaustion', () => {
  const state = newcomer()
  state.traveled = 7.5 * 3600
  const lines = travel.traveled(state, 2 * 3600, scriptedRng([1]))
  assert.equal(lines.length, 1, 'the ninth hour ended; the eighth asks nothing')
  assert.match(lines[0]!.text, /gains a level of Exhaustion from the forced march/)
  assert.deepEqual([state.exhaustion, state.traveled], [1, 9.5 * 3600])
  assert.equal(travel.traveled(state, 1800, scriptedRng([20])).length, 1, 'the tenth hour, DC 12: a 20 endures it')
})

test('Travel Pace weighs on checks while traveling: Fast, Disadvantage on Perception, Survival and Stealth; Slow, Advantage on Perception and Survival', () => {
  const state = newcomer()
  const roll = (skill: string): string => abilityCheck(state, skill, 0, 10, scriptedRng([5, 15])).roll.formula
  travel.pacing(state, 'fast')
  assert.deepEqual([roll('Perception'), roll('Stealth'), roll('Athletics')], ['2d20kl', '2d20kl', '1d20'])
  travel.pacing(state, 'slow')
  assert.deepEqual([roll('Survival'), roll('Stealth')], ['2d20kh', '1d20'])
  travel.pacing(state, 'normal')
  assert.equal(roll('Stealth'), '2d20kl', 'Normal: Stealth alone')
  travel.pacing(state, null)
  assert.equal(roll('Perception'), '1d20', 'off a map travelers cross, nothing')
})
