/**
 * Rolls, conditions, cover and damage.
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'

/** Why a roll has Advantage, and why Disadvantage: each a short reason ("Help", "long range"). */
export type Edge = { advantage: string[]; disadvantage: string[] }

export type ConditionId =
  | 'blinded' | 'charmed' | 'deafened' | 'exhaustion' | 'frightened' | 'grappled' | 'incapacitated' | 'invisible'
  | 'paralyzed' | 'petrified' | 'poisoned' | 'prone' | 'restrained' | 'stunned' | 'unconscious'

export type CoverId = 'half-cover' | 'three-quarters-cover' | 'total-cover'

/** What damage taken came to: how much, after its defenses; what followed, each in words to follow its name; and the rolls it took. */
export type Taken = { taken: number; after: string[]; rolls: RollView[] }
