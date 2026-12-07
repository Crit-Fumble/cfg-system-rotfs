/**
 * How a group travels in the Realms of the Fifth System system, from the SRD 5.2.1's Travel Pace in Playing the Game and Gameplay Toolbox:
 * at a Fast, Normal or Slow pace, as Foundry's dnd5e system names them, 8 hours a day before it pushes on. Slower Travelers:
 * the group must move at a Slow pace if any member's Speed is reduced to half or less of normal. Extended Travel: at the
 * end of each hour of travel beyond 8 since its last Long Rest, each character makes a Constitution saving throw, DC 10
 * plus 1 for each hour past 8, or gains a level of Exhaustion (owner, 2026-11-29: rolled by the system).
 */
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { TravelRules } from '@crit-fumble/core-engine/types/system/system'
import { exhausting } from './environment.ts'
import type { Pace, TravelTerrain } from '../../types/movement.ts'
import type { State } from '../../types/state.ts'
import { extendedTravelDc, fastestPace, PACES, secondsToJourney, TERRAIN_MAX_PACE, TRAVEL_HOURS_PER_DAY } from './movement.ts'
import { speedOf } from './walking.ts'

const HOUR = 3600

export const travel: TravelRules<State> = {
  paces: [{ id: 'slow', label: 'Slow' }, { id: 'normal', label: 'Normal' }, { id: 'fast', label: 'Fast' }],
  initial: 'normal',
  hours: TRAVEL_HOURS_PER_DAY,
  holds: state => (speedOf(state) <= state.speed / 2 ? 'slow' : null),
  // Travel Terrain's Maximum Pace; a country the table does not name sets none.
  fastest(terrain, road) {
    const named = Object.keys(TERRAIN_MAX_PACE).find(each => each.toLowerCase() === terrain.toLowerCase()) as TravelTerrain | undefined
    return named ? fastestPace(named, { goodRoad: road, slowedMember: false }) : null
  },
  pacing(state, pace) {
    state.travelPace = pace !== null && (PACES as readonly string[]).includes(pace) ? (pace as Pace) : null
  },
  traveled(state, seconds, rng) {
    const before = state.traveled ?? 0
    state.traveled = before + seconds
    const lines: Logged[] = []
    for (let hour = Math.floor(before / HOUR) + 1; hour <= Math.floor(state.traveled / HOUR); hour++) {
      if (hour > TRAVEL_HOURS_PER_DAY && !state.dead) lines.push(...exhausting(state, extendedTravelDc(hour), 'forced march', rng))
    }
    return lines
  },
  journeySeconds: (pace, miles) => secondsToJourney(miles, (PACES as readonly string[]).includes(pace) ? (pace as Pace) : 'normal'),
  // Travel Pace: "if riding horses or other mounts, the group can move twice that distance for 1 hour, after which the mounts need
  // a Short or Long Rest before they can move at that increased pace again"; "A Short Rest is a 1-hour period of downtime".
  hardRide: { factor: 2, seconds: HOUR, rest: HOUR },
}
