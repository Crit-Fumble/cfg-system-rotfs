/**
 * How the Realms of the Fifth System system reads what a dnd5e Actor keeps, which its members may write anything into through the
 * documents API: an object, or none; and a number, as play may use it: finite, within plus or minus 99,999, and to four
 * places, so a formula built from it reads (no exponent, as 1e+22 would print).
 */

import type { Bag } from '../types/documents.ts'

/** The most a number read from an Actor may be, either way. */
const MOST_READ = 99_999

export const bag = (value: unknown): Bag => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Bag) : {})

export function num(value: unknown, fallback: number): number {
  const read = typeof value === 'string' && value.trim() !== '' ? Number(value) : value
  if (typeof read !== 'number' || !Number.isFinite(read)) return fallback
  return Math.min(MOST_READ, Math.max(-MOST_READ, Math.round(read * 10_000) / 10_000))
}
