import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SCALES } from '@crit-fumble/core-engine/config/scale'
import { SIZES } from '../../config/sizes.ts'
import {
  FEET_PER_SQUARE, GRID, ROUND_SECONDS, SPACE_FEET, TERRAIN_MAX_PACE, TRAVEL_PACE, canPassThrough, extendedTravelDc, fastestPace, highJump, longJump,
  mountCost, movementCost, secondsToJourney, spaceIsDifficult, speedAfter, squaresAcross, squaresOf, standUpCost,
} from './movement.ts'

const ally = { size: 'Medium', ally: true, incapacitated: false } as const
const foe = { size: 'Medium', ally: false, incapacitated: false } as const

test('Playing on a Grid: a square is 5 feet, a Speed of 30 is 6 squares, Difficult Terrain costs 2 to enter and corners are not cut', () => {
  assert.equal(FEET_PER_SQUARE, 5)
  assert.equal(SCALES.personal.feetPerCell, FEET_PER_SQUARE, 'the Personal Scale map square is the rules\' square')
  assert.equal(squaresOf(30), 6)
  assert.equal(squaresOf(35), 7)
  assert.equal(squaresOf(5), 1)
  assert.equal(GRID.cutsCorners, false)
  assert.equal(GRID.difficultCost, 2)
  assert.deepEqual(GRID.difficultTerrain, ['low-furniture', 'rubble', 'undergrowth', 'steep-stairs', 'snow', 'shallow-bog'])
  assert.equal(ROUND_SECONDS, 6)
})

test('this game\'s ruling on crowding: four share a 5-foot square, a fifth finds it Difficult Terrain and cannot dash in', () => {
  assert.deepEqual(GRID.crowdedAt, { personal: 4 }, 'only the Personal Scale crowds; on the larger scales creatures share freely')
  assert.equal(GRID.dashesThroughCrowds, false)
})

test('Creature Size and Space: 2½, 5, 5, 10, 15 and 20 feet a side, a square at the least', () => {
  assert.deepEqual(SIZES.map(size => SPACE_FEET[size]), [2.5, 5, 5, 10, 15, 20])
  assert.deepEqual(SIZES.map(squaresAcross), [1, 1, 1, 2, 3, 4])
})

test('Difficult Terrain, climbing, swimming and crawling each cost 1 extra foot a foot, and add up', () => {
  assert.equal(movementCost(5, { movement: 'walking', difficult: false }), 5)
  assert.equal(movementCost(5, { movement: 'walking', difficult: true }), 10, 'moving 5 feet through Difficult Terrain costs 10')
  for (const movement of ['climbing', 'swimming', 'crawling'] as const) {
    assert.equal(movementCost(5, { movement, difficult: false }), 10, movement)
    assert.equal(movementCost(5, { movement, difficult: true }), 15, `${movement}: 2 extra feet in Difficult Terrain`)
  }
  assert.equal(movementCost(5, { movement: 'climbing', difficult: false, withItsOwnSpeed: true }), 5, 'a Climb Speed waives the extra foot')
  assert.equal(movementCost(5, { movement: 'swimming', difficult: true, withItsOwnSpeed: true }), 10, 'a Swim Speed does not waive the terrain\'s')
})

test('Speed: 0 while held, 5 feet less for each Exhaustion level, and no more than 5 feet while overloaded', () => {
  assert.equal(speedAfter(30, {}), 30)
  assert.equal(speedAfter(30, { held: true }), 0, 'Grappled, Restrained, Paralyzed, Petrified or Unconscious')
  assert.equal(speedAfter(30, { exhaustionLevels: 2 }), 20)
  assert.equal(speedAfter(30, { exhaustionLevels: 9 }), 0, 'never below 0')
  assert.equal(speedAfter(30, { overloaded: true }), 5)
  assert.equal(speedAfter(30, { overloaded: true, exhaustionLevels: 6 }), 0)
  assert.equal(speedAfter(30, { held: true, exhaustionLevels: 1, overloaded: true }), 0)
})

test('standing up and mounting each cost half the Speed, rounded down', () => {
  assert.equal(standUpCost(30), 15)
  assert.equal(standUpCost(25), 12, 'rounded down')
  assert.equal(mountCost(30), 15)
})

test('Moving around Other Creatures: through an ally, an Incapacitated or Tiny creature, or one two sizes apart; nobody else', () => {
  assert.equal(canPassThrough('Medium', ally), true)
  assert.equal(canPassThrough('Medium', foe), false, 'the control: an able foe of the same size')
  assert.equal(canPassThrough('Medium', { ...foe, incapacitated: true }), true)
  assert.equal(canPassThrough('Medium', { ...foe, size: 'Tiny' }), true)
  assert.equal(canPassThrough('Medium', { ...foe, size: 'Huge' }), true, 'two sizes larger')
  assert.equal(canPassThrough('Medium', { ...foe, size: 'Large' }), false, 'one size larger')
  assert.equal(canPassThrough('Huge', { ...foe, size: 'Medium' }), true, 'two sizes smaller')
  assert.equal(canPassThrough('Small', foe), false, 'Small and Medium are one size apart')
})

test('another creature\'s space is Difficult Terrain unless it is Tiny or an ally', () => {
  assert.equal(spaceIsDifficult(foe), true)
  assert.equal(spaceIsDifficult({ ...foe, incapacitated: true }), true, 'passable, and still Difficult Terrain')
  assert.equal(spaceIsDifficult(ally), false)
  assert.equal(spaceIsDifficult({ ...foe, size: 'Tiny' }), false)
})

test('a Long Jump is the Strength score in feet and a High Jump 3 plus the modifier, each halved from a standing start', () => {
  assert.equal(longJump(15, true), 15)
  assert.equal(longJump(15, false), 7)
  assert.equal(highJump(2, true), 5)
  assert.equal(highJump(2, false), 2)
  assert.equal(highJump(-4, true), 0, 'never less than 0 feet')
})

test('Travel Pace: 400, 300 and 200 feet a minute; 4, 3 and 2 miles an hour; 30, 24 and 18 miles a day; each with its effect on checks', () => {
  assert.deepEqual(TRAVEL_PACE.fast,
    { feetPerMinute: 400, milesPerHour: 4, milesPerDay: 30, advantage: [], disadvantage: ['Perception', 'Survival', 'Stealth'] })
  assert.deepEqual(TRAVEL_PACE.normal, { feetPerMinute: 300, milesPerHour: 3, milesPerDay: 24, advantage: [], disadvantage: ['Stealth'] })
  assert.deepEqual(TRAVEL_PACE.slow, { feetPerMinute: 200, milesPerHour: 2, milesPerDay: 18, advantage: ['Perception', 'Survival'], disadvantage: [] })
})

test('a journey goes by the Travel Pace table\'s miles an hour: a mile, the width of a Provincial Scale hex, in 15, 20 or 30 minutes', () => {
  assert.deepEqual((['fast', 'normal', 'slow'] as const).map(pace => secondsToJourney(1, pace) / 60), [15, 20, 30])
  assert.equal(secondsToJourney(24, 'normal') / 3600, 8, 'a day\'s travel at a Normal pace')
})

test('the fastest pace is the terrain\'s, a step faster on a good road, and Slow with a slowed member', () => {
  assert.equal(TERRAIN_MAX_PACE.Grassland, 'fast')
  assert.equal(TERRAIN_MAX_PACE.Forest, 'normal')
  assert.equal(TERRAIN_MAX_PACE.Mountain, 'slow')
  const plain = { goodRoad: false, slowedMember: false }
  assert.equal(fastestPace('Forest', plain), 'normal')
  assert.equal(fastestPace('Forest', { ...plain, goodRoad: true }), 'fast')
  assert.equal(fastestPace('Swamp', { ...plain, goodRoad: true }), 'normal')
  assert.equal(fastestPace('Grassland', { ...plain, goodRoad: true }), 'fast', 'there is no pace past Fast')
  assert.equal(fastestPace('Grassland', { goodRoad: true, slowedMember: true }), 'slow')
})

test('Extended Travel: the save at the end of each hour past the eighth is DC 10 plus 1 for each such hour', () => {
  assert.equal(extendedTravelDc(9), 11)
  assert.equal(extendedTravelDc(12), 14)
})
