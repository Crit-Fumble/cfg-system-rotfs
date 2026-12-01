/**
 * How creatures move in the Realms of the Fifth System system, from the SRD 5.2.1: "Playing on a Grid",
 * "Movement and Position" and "Travel" in Playing the Game, "Travel Pace" in Gameplay Toolbox,
 * and the Rules Glossary. Distances are in feet, as the rules give them; a result with a
 * fraction is rounded down, as the SRD rounds.
 *
 * One rule here has no number to it: a creature can't willingly end a move in a space another
 * creature occupies.
 */
import { SCALE_ORDER, SCALES } from '@crit-fumble/core-engine/constants/scale'
import type { GridPreset } from '@crit-fumble/core-engine/models/scale'
import type { GridRules } from '@crit-fumble/core-engine/models/system'
import { gridOf } from '@crit-fumble/core-engine/utils/scale'

/** Playing on a Grid: each square represents 5 feet. */
export const FEET_PER_SQUARE = 5

/** The Rules Glossary's examples of Difficult Terrain, as the terrain names a world's tiles give. */
const DIFFICULT_TERRAIN = ['low-furniture', 'rubble', 'undergrowth', 'steep-stairs', 'snow', 'shallow-bog'] as const

/**
 * Playing on a Grid, as the engine's grid rules: entering a square costs 1 square of movement,
 * or 2 for a square of Difficult Terrain, and a diagonal can't cross the corner of something
 * that fills its space.
 *
 * A 5-foot square has four places, for the creatures and things in it. How many a creature takes
 * while exploring is the Game Master's call, by its size (walking.ts); one more that would not fit
 * finds the square crowded, which makes it Difficult Terrain for it and stops it entering at a dash.
 * Things placed in a square take some of the places: a small one one, a bulky one two, a big one all
 * four. Things taking two make the square Difficult Terrain on their own. On the larger scales
 * creatures share a cell without crowding it.
 */
export const GRID: GridRules = {
  cutsCorners: false,
  difficultCost: 2,
  // Rules Glossary, Difficult Terrain: "Low furniture, rubble, undergrowth, steep stairs, snow, and shallow bogs are examples".
  difficultTerrain: DIFFICULT_TERRAIN,
  crowdedAt: { personal: 4 },
  clutteredAt: { personal: 2 },
  dashesThroughCrowds: false,
  // Rules Glossary, Difficult Terrain: "A narrow opening sized for a creature one size smaller than you"; one size smaller is
  // one square narrower for Large and larger, while Small and Medium both fill a square.
  squeezes: true,
}

/**
 * The grids a scene of the Realms of the Fifth System system starts from: 5-foot squares, as Playing on a Grid has them, and the larger
 * scales a world is laid out at (@crit-fumble/core-engine/constants/scale), hexes from a mile across up, as journeys are told in miles.
 */
export const GRID_PRESETS: readonly GridPreset[] = SCALE_ORDER.map(id => ({
  id, label: `${SCALES[id].label}, ${SCALES[id].cellLabel}`, grid: gridOf(SCALES[id]), use: SCALES[id].use,
}))

/** A round is 6 seconds. */
export const ROUND_SECONDS = 6

/** A Speed in squares: the Speed divided by 5. */
export const squaresOf = (feet: number): number => Math.floor(feet / FEET_PER_SQUARE)

export const SIZES = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'] as const
export type Size = (typeof SIZES)[number]

/** Creature Size and Space: the side, in feet, of the square space a creature of each size occupies. */
export const SPACE_FEET: Record<Size, number> = { Tiny: 2.5, Small: 5, Medium: 5, Large: 10, Huge: 15, Gargantuan: 20 }

/** The squares along one side of a creature's space. A Tiny creature takes a square too, and shares it four to a square. */
export const squaresAcross = (size: Size): number => Math.max(1, SPACE_FEET[size] / FEET_PER_SQUARE)

export type Movement = 'walking' | 'climbing' | 'swimming' | 'crawling'

/**
 * The feet of movement it costs to move `feet`. Every foot in Difficult Terrain costs 1 extra
 * foot, and so does every foot climbed, swum or crawled, the two adding up. A Climb Speed used
 * to climb, or a Swim Speed used to swim, waives the extra foot for it.
 */
export function movementCost(feet: number, how: { movement: Movement; difficult: boolean; withItsOwnSpeed?: boolean }): number {
  const forMovement = how.movement !== 'walking' && !how.withItsOwnSpeed ? 1 : 0
  return feet * (1 + forMovement + (how.difficult ? 1 : 0))
}

/**
 * A creature's Speed after what slows it. It is 0 while the creature is held: Grappled,
 * Restrained, Paralyzed, Petrified or Unconscious. Each Exhaustion level takes 5 feet off it.
 * Dragging, lifting or pushing more than the creature can carry leaves it no more than 5 feet.
 */
export function speedAfter(speed: number, slowedBy: { held?: boolean; exhaustionLevels?: number; overloaded?: boolean }): number {
  if (slowedBy.held) return 0
  const tired = Math.max(0, speed - FEET_PER_SQUARE * (slowedBy.exhaustionLevels ?? 0))
  return slowedBy.overloaded ? Math.min(tired, FEET_PER_SQUARE) : tired
}

/** Prone: righting yourself costs movement equal to half your Speed. A creature whose Speed is 0 can't. */
export const standUpCost = (speed: number): number => Math.floor(speed / 2)

/** Mounting and Dismounting: either costs movement equal to half your Speed. */
export const mountCost = (speed: number): number => Math.floor(speed / 2)

/** Another creature, as one moving around it sees it. */
export type Other = { size: Size; ally: boolean; incapacitated: boolean }

/**
 * Moving around Other Creatures: a creature can pass through the space of an ally, of an
 * Incapacitated creature, of a Tiny creature, or of one two sizes larger or smaller than itself.
 */
export function canPassThrough(mover: Size, other: Other): boolean {
  const sizesApart = Math.abs(SIZES.indexOf(mover) - SIZES.indexOf(other.size))
  return other.ally || other.incapacitated || other.size === 'Tiny' || sizesApart >= 2
}

/** Another creature's space is Difficult Terrain to move through, unless that creature is Tiny or an ally. */
export const spaceIsDifficult = (other: Other): boolean => other.size !== 'Tiny' && !other.ally

/** Long Jump: up to the creature's Strength score in feet with a running start, half that standing. Each foot jumped costs a foot of movement. */
export const longJump = (strengthScore: number, runningStart: boolean): number => (runningStart ? strengthScore : Math.floor(strengthScore / 2))

/** High Jump: 3 feet plus the creature's Strength modifier, never less than 0, with a running start; half that standing. */
export function highJump(strengthModifier: number, runningStart: boolean): number {
  const running = Math.max(0, 3 + strengthModifier)
  return runningStart ? running : Math.floor(running / 2)
}

export const PACES = ['slow', 'normal', 'fast'] as const
export type Pace = (typeof PACES)[number]
export type PaceCheck = 'Perception' | 'Survival' | 'Stealth'

/**
 * Travel Pace: how far a group moves outside combat, and what the pace does to its Wisdom
 * (Perception or Survival) and Dexterity (Stealth) checks. Mounts double the distance for one
 * hour, after which they need a rest.
 */
export const TRAVEL_PACE: Record<Pace, {
  feetPerMinute: number
  milesPerHour: number
  milesPerDay: number
  advantage: readonly PaceCheck[]
  disadvantage: readonly PaceCheck[]
}> = {
  fast: { feetPerMinute: 400, milesPerHour: 4, milesPerDay: 30, advantage: [], disadvantage: ['Perception', 'Survival', 'Stealth'] },
  normal: { feetPerMinute: 300, milesPerHour: 3, milesPerDay: 24, advantage: [], disadvantage: ['Stealth'] },
  slow: { feetPerMinute: 200, milesPerHour: 2, milesPerDay: 18, advantage: ['Perception', 'Survival'], disadvantage: [] },
}

/**
 * The seconds a journey of so many miles takes at a travel pace, by its distance an hour (owner, 2026-11-27): a mile of
 * 5,280 feet takes 20 minutes at a Normal pace, longer than its distance a minute gives, as a mile is seldom clear going.
 */
export const secondsToJourney = (miles: number, pace: Pace): number => (miles / TRAVEL_PACE[pace].milesPerHour) * 3600

/**
 * Travel Terrain: the fastest pace the predominant terrain allows. A Fast pace across Arctic
 * terrain needs equipment for it, such as skis. Waterborne travel has no pace: it goes at the
 * speed of the vessel.
 */
export const TERRAIN_MAX_PACE = {
  Arctic: 'fast', Coastal: 'normal', Desert: 'normal', Forest: 'normal', Grassland: 'fast', Hill: 'normal', Mountain: 'slow', Swamp: 'slow',
  Underdark: 'normal', Urban: 'normal',
} as const satisfies Record<string, Pace>
export type TravelTerrain = keyof typeof TERRAIN_MAX_PACE

/**
 * The fastest pace a group can keep on a journey: the terrain's, one step faster on a good
 * road, and Slow whatever the terrain if any member's Speed is down to half its normal or less.
 */
export function fastestPace(terrain: TravelTerrain, journey: { goodRoad: boolean; slowedMember: boolean }): Pace {
  if (journey.slowedMember) return 'slow'
  const step = PACES.indexOf(TERRAIN_MAX_PACE[terrain]) + (journey.goodRoad ? 1 : 0)
  return PACES[Math.min(step, PACES.length - 1)]!
}

/** The hours a group can travel in a day before each further hour risks tiring it. */
export const TRAVEL_HOURS_PER_DAY = 8

/** Extended Travel: the DC of the Constitution save at the end of an hour of travel past the eighth; failing it is 1 Exhaustion level. */
export const extendedTravelDc = (hoursTraveled: number): number => 10 + (hoursTraveled - TRAVEL_HOURS_PER_DAY)

