/**
 * The creature sizes, smallest first (Rules Glossary, "Creature Size"). The world settings offer one for each that fits in a
 * square, and moving past another weighs how many sizes apart two creatures are.
 */
import type { EveryOf } from '@crit-fumble/core-engine/types/lists'
import type { Size } from '../types/movement.ts'

const sizes = ['Tiny', 'Small', 'Medium', 'Large', 'Huge', 'Gargantuan'] as const
export const SIZES: EveryOf<Size, typeof sizes> = sizes
