/**
 * The areas of effect the Realms of the Fifth System system lays on a grid of squares, as the squares each covers.
 */
import type { Vec } from '@crit-fumble/core-engine/types/grid'
import { centerOf } from '@crit-fumble/core-engine/utils/footprint'
import type { Space } from '@crit-fumble/core-engine/types/footprint'

/** A 15-foot cone pointing east and one pointing south-east, as offsets from its origin square. */
const CONE_15FT_EAST: readonly Vec[] = [
  { x: 1, y: 0 }, { x: 2, y: -1 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 3, y: -1 }, { x: 3, y: 0 }, { x: 3, y: 1 },
]
const CONE_15FT_SOUTH_EAST: readonly Vec[] = [
  { x: 1, y: 1 }, { x: 2, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 3 },
]

const quarterTurns = (v: Vec, turns: number): Vec => {
  let turned = v
  for (let i = 0; i < turns; i++) turned = { x: -turned.y, y: turned.x }
  return turned
}

const CONE_DIRECTIONS = ['East', 'South-east', 'South', 'South-west', 'West', 'North-west', 'North', 'North-east'] as const

/** The squares of a 15-foot cone from `origin` for each of the eight directions it can point. */
export function cones15ft(origin: Vec): { label: string; tiles: Vec[] }[] {
  return CONE_DIRECTIONS.map((label, index) => {
    const template = index % 2 === 0 ? CONE_15FT_EAST : CONE_15FT_SOUTH_EAST
    const tiles = template.map(offset => {
      const turned = quarterTurns(offset, Math.floor(index / 2))
      return { x: origin.x + turned.x, y: origin.y + turned.y }
    })
    return { label, tiles }
  })
}

/** The direction from one square toward another, as one of the eight a cone points (CONE_DIRECTIONS' index). */
const directionOf = (from: Vec, toward: Vec): number => (Math.round(Math.atan2(toward.y - from.y, toward.x - from.x) / (Math.PI / 4)) + 8) % 8

/** The step along an axis from one square toward another: -1, 0 or 1. */
const stepOf = (from: number, toward: number): number => Math.sign(toward - from)

/**
 * The squares an area of effect covers (Rules Glossary, "Area of Effect"), laid on the grid a square at a time: a Sphere
 * or an Emanation, the squares within its radius of the target's space (a creature's, as large as it is, or a point's
 * square); a Cube, its side round the target, or from the caster toward the target, its near face beside the caster; a
 * Cone, from the caster toward the target (15 feet, as every one a level-1 character makes is). The caster stands on one
 * square, as every character does.
 */
export function areaSquares(area: { shape: string; feet: number; from: 'self' | 'target' }, from: Vec, toward: Space): Vec[] {
  const squares = Math.max(1, Math.round(area.feet / 5))
  const [me, aim] = [centerOf({ at: from, size: 1 }), centerOf(toward)]
  if (area.shape === 'cone') return cones15ft(from)[directionOf(me, aim)]!.tiles
  const covered: Vec[] = []
  const { at, size } = toward
  if (area.shape === 'cube' && area.from === 'self') {
    const dx = stepOf(me.x, aim.x)
    const dy = stepOf(me.y, aim.y)
    const along = (step: number, at: number): number[] => (step === 0
      ? Array.from({ length: squares }, (_, index) => at - Math.floor((squares - 1) / 2) + index)
      : Array.from({ length: squares }, (_, index) => at + step * (index + 1)))
    for (const x of along(dx, from.x)) for (const y of along(dy, from.y)) covered.push({ x, y })
    return covered
  }
  if (area.shape === 'cube') {
    const low = Math.floor((squares - size) / 2)
    for (let x = 0; x < squares; x++) for (let y = 0; y < squares; y++) covered.push({ x: at.x - low + x, y: at.y - low + y })
    return covered
  }
  for (let x = -squares; x < size + squares; x++) for (let y = -squares; y < size + squares; y++) covered.push({ x: at.x + x, y: at.y + y })
  return covered
}
