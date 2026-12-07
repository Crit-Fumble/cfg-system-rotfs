/**
 * How a character walks and dashes in the Realms of the Fifth System system.
 *
 * Walking and dashing are the SRD's: a character covers its Speed each round, and its Speed again
 * for each Dash it takes in the round, its Action's and, where a feature or a spell lets it, its
 * Bonus Action's (rules/combat/actions.ts). Out of a fight, Dash selected stays on round after round, for as long
 * as it is selected, so a character with both runs at three times its walk. On its turn in an
 * encounter it moves its Speed in feet, and its Speed again for each Dash it took that turn: a square
 * costs 5 feet, and a foot climbed, swum or crawled, or in Difficult Terrain, a foot more, the two
 * adding up. A Speed of its own for a way of moving (a Fly Speed) is used moving that way, with no
 * foot more; what it has moved already that turn comes off it.
 *
 * Moving around Other Creatures, on its turn: it passes through the space of an ally, of one
 * Incapacitated, of a Tiny creature, or of one two sizes larger or smaller, and another's space is
 * Difficult Terrain unless that one is Tiny or an ally. Ending its turn in another's space, it falls
 * Prone, unless it is Tiny or larger than the other.
 *
 * Exploring, how many creatures share a 5-foot square is the Game Master's call, by size (World
 * Settings): four Tiny ones, as the SRD fits them, and by default four Small or Medium ones too,
 * cramped, where the SRD gives each its own square. A Large one or larger has a square to itself,
 * its space being more than one.
 *
 * One down, Grappled (Speed 0), or putting on or taking off armor does not move; one Prone crawls,
 * each square taking twice as long; Heavy armor it lacks the Strength for costs 10 feet (rules/equipment/gear.ts).
 */
import { SQUARE_PLACES } from '@crit-fumble/core-engine/config/map'
import { MOVEMENT_NAME } from '@crit-fumble/core-engine/config/movement'
import type { MovementAction } from '@crit-fumble/core-engine/types/movement'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { MovementRules } from '@crit-fumble/core-engine/types/system/movement'
import { followed, statusOf, takeDamage } from '../combat/combat.ts'
import { incapacitated, speedZero } from '../combat/conditions.ts'
import { clearsObstacle, jumpOf, jumpsOf, landedIn } from './jumping.ts'
import { unseated } from '../combat/mounted.ts'
import { ADRENALINE_RUSH } from '../character/species.ts'
import { castId } from '../magic/spells/entries.ts'
import type { Movement, Size } from '../../types/movement.ts'
import type { State } from '../../types/state.ts'
import { SIZES } from '../../config/sizes.ts'
import {
  canPassThrough, FEET_PER_SQUARE, mountCost, movementCost, ROUND_SECONDS, SPACE_FEET, spaceIsDifficult, speedAfter, squaresAcross,
  standUpCost,
} from './movement.ts'
import { LARGER, setting, squareShareKey } from '../../config/settings.ts'
import { newcomer } from '../character/state.ts'


/** How large a Small or Tiny creature stands on the map beside a Medium one (owner, 2026-11-30); larger than true scale, to be seen. */
const DRAWN_SCALE: Partial<Record<string, number>> = { Small: 0.75, Tiny: 0.5 }
/** The verbs that hurry a character, each taken once a round: a Dash as its Action, and as its Bonus Action. */
const DASHES: readonly string[] = ['dash', 'dash-bonus', ADRENALINE_RUSH]
/** Casting Expeditious Retreat takes the Dash action as well. */
const DASHING_SPELLS: readonly string[] = ['Expeditious Retreat']

/** The Mounts and Other Animals table's animals, by their stat blocks' ids: trained to accept a rider. */
const TRAINED_MOUNTS: readonly string[] = ['camel', 'draft-horse', 'elephant', 'mastiff', 'mule', 'pony', 'riding-horse', 'warhorse']

/** How each way of moving is named in the SRD's rules for what it costs (rules/movement/movement.ts). */
const MOVING: Readonly<Record<MovementAction, Movement>> = { walk: 'walking', climb: 'climbing', swim: 'swimming', fly: 'walking', burrow: 'walking' }
const FALLING_FEET_PER_DIE = 10
const MOST_FALLING_DICE = 20

/** The character's Speed now: its own, with what lasts on it added, less what Heavy armor and its Exhaustion take (rules/equipment/gear.ts). */
export const speedOf = (state: State): number =>
  speedAfter(state.speed - state.armorSlow + state.effects.reduce((sum, effect) => sum + effect.speedBonus, 0) - (state.slowed ? SLOWED_FEET : 0), {
    exhaustionLevels: state.exhaustion,
  })
/** The Slow mastery's toll on a Speed. */
const SLOWED_FEET = 10

/** Its Speed of its own for a way of moving, slowed as its Speed is; null for none. */
function ownSpeedOf(state: State, way: MovementAction): number | null {
  const own = way === 'walk' ? undefined : state.speeds[way]
  return own ? Math.max(0, own - (state.speed - speedOf(state))) : null
}

/** The feet a step costs moving a way, Prone or not, into Difficult Terrain or not (rules/movement/movement.ts). */
const feetFor = (state: State, way: MovementAction, difficult: boolean): number =>
  movementCost(FEET_PER_SQUARE, { movement: state.prone ? 'crawling' : MOVING[way], difficult, withItsOwnSpeed: ownSpeedOf(state, way) !== null })

/** The feet it moves in a round a way: its own Speed for it, or else its Speed. */
const roundFeetOf = (state: State, way: MovementAction): number => ownSpeedOf(state, way) ?? speedOf(state)

/** A character's Speed moving a way, in feet, as its player is told it: what a round of moving that way covers. */
const speedFor = (state: State, way: MovementAction): number => Math.floor((roundFeetOf(state, way) * FEET_PER_SQUARE) / feetFor(state, way, false))

/** The Dashes among the verbs selected. */
const dashesIn = (selected: readonly string[]): string[] => DASHES.filter(dash => selected.includes(dash))

/** Whether it cannot move at all now: down or dead, putting on or taking off armor, Grappled, or with no Speed left. */
const still = (state: State): boolean => statusOf(state) !== 'up' || Boolean(state.busy?.still) || speedZero(state) || speedOf(state) <= 0

const sizeOf = (state: State | null): Size => ((SIZES as readonly string[]).includes(state?.size ?? '') ? state!.size : 'Medium') as Size

export const walking: MovementRules<State> = {
  newcomer,

  pace(state, selected, action = 'walk') {
    if (still(state) || !walking.actions(state).includes(action)) return { walk: null, hurried: null }
    const walk = (ROUND_SECONDS * feetFor(state, action, false)) / roundFeetOf(state, action)
    const dashes = dashesIn(selected).length
    return { walk, hurried: dashes > 0 ? walk / (1 + dashes) : null }
  },

  places(state, settings) {
    const size = sizeOf(state)
    // Large and larger fill each square of their space; a smaller one takes its share of its square.
    return LARGER.includes(size) ? SQUARE_PLACES : SQUARE_PLACES / Number(setting(settings, squareShareKey(size)))
  },

  // A creature's space by its size, as the SRD's Creature Size table gives it in feet (Playing on a Grid).
  space: state => squaresAcross(sizeOf(state)),
  // Foundry's 5e system writes a token as wide as the Creature Size table's space in squares: a Tiny one's half a square.
  tokenSize: state => SPACE_FEET[sizeOf(state)] / FEET_PER_SQUARE,
  drawnScale: state => DRAWN_SCALE[sizeOf(state)] ?? 1,

  // Climbing and swimming at a cost anyone may; flying and burrowing need a Speed of their own.
  actions: state => ['walk', 'climb', 'swim', ...(state.speeds.fly ? ['fly' as const] : []), ...(state.speeds.burrow ? ['burrow' as const] : [])],

  turnMovement(state, taken, action) {
    if (still(state) || !walking.actions(state).includes(action)) return null
    const dashes = dashesIn(taken).length + DASHING_SPELLS.filter(spell => taken.includes(castId(spell))).length
    return roundFeetOf(state, action) * (1 + dashes) - (state.stoodUp ? standUpCost(speedOf(state)) : 0)
  },

  unit: 'ft',

  stepCost: (state, action, entry) => feetFor(state, action, entry > 1),

  passing(state, other) {
    const stopped = other.state !== null && (statusOf(other.state) !== 'up' || incapacitated(other.state))
    const them = { size: sizeOf(other.state), ally: other.ally, incapacitated: stopped }
    // Halfling Nimbleness: through the space of a creature larger than it.
    const nimble = state.features.includes('Halfling Nimbleness') && SIZES.indexOf(them.size) > SIZES.indexOf(sizeOf(state))
    if (!nimble && !canPassThrough(sizeOf(state), them)) return 'closed'
    return spaceIsDifficult(them) ? 'difficult' : 'open'
  },

  sharing(state, others) {
    const mine = SIZES.indexOf(sizeOf(state))
    if (sizeOf(state) === 'Tiny' || state.prone || others.every(other => mine > SIZES.indexOf(sizeOf(other)))) return []
    state.prone = true
    return [{ text: 'ends its turn in another\'s space, and falls Prone.' }]
  },

  fell(state, feet, rng) {
    // Falling: 1d6 Bludgeoning damage for every 10 feet, to 20d6 at most, and Prone unless it takes no damage from it.
    const dice = Math.min(MOST_FALLING_DICE, Math.floor(feet / FALLING_FEET_PER_DIE))
    if (dice === 0) return [{ text: `drops ${feet} feet, unhurt.` }]
    const { faces, total, formula } = rollKnown(`${dice}d6`, rng)
    const took = takeDamage(state, [{ amount: total, type: 'Bludgeoning' }], rng)
    const roll = { label: 'Falling', formula, faces, total: took.taken }
    const hurt = took.taken > 0
    if (hurt && statusOf(state) !== 'dead') state.prone = true
    const text = hurt ? `falls ${feet} feet, takes ${took.taken} Bludgeoning damage and lands Prone.` : `falls ${feet} feet, and takes no damage.`
    return [{ text: [text, ...followed('It', took)].join(' '), rolls: [roll, ...took.rolls] }]
  },

  // Mounted Combat: mounting or dismounting costs half its Speed; a mount is at least a size larger than its rider; the Mounts
  // and Other Animals table's riding animals are trained to accept a rider ("domesticated horses, mules, and similar creatures").
  mountCost: state => mountCost(speedOf(state)),
  rides: (rider, mount) => (SIZES.indexOf(sizeOf(mount)) > SIZES.indexOf(sizeOf(rider)) ? null : 'It is not large enough to ride.'),
  trainedMount: statBlock => statBlock !== null && TRAINED_MOUNTS.includes(statBlock),
  unseated,

  // Jumping (rules/movement/jumping.ts): one Prone only crawls, and one that cannot move does not jump.
  jumps: state => (still(state) || state.prone ? null : jumpsOf(state)),
  jump: jumpOf,
  landed: landedIn,
  clears: clearsObstacle,

  describe(state, here = [], left = null) {
    // A Speed for each way it can move from where it stands: climbing and swimming, at half its Speed with none of their own.
    const others = here.flatMap(way => (way === 'walk' || !walking.actions(state).includes(way) ? [] : [`${MOVEMENT_NAME[way]} ${speedFor(state, way)} ft`]))
    const lines = [`${[`Speed ${speedOf(state)} ft`, ...others].join(', ')}.`]
    if (state.exhaustion > 0) lines.push(`Exhaustion ${state.exhaustion}.`)
    if (left !== null) lines.push(`Movement left ${Math.max(0, left)} ft.`)
    return lines
  },
}
