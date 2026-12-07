/**
 * What a spell does in play: config/spell-effects.ts gives each one's, and rules/magic/spells/spells.ts carries it out.
 */
import type { Logged, Outcome } from '@crit-fumble/core-engine/types/system/actions'
import type { ConditionId } from './combat.ts'
import type { Ability } from './sources.ts'
import type { Effect } from './state.ts'

/** What a hit or a failed save does beyond its damage. */
export type Rider =
  | { noHealing: true }
  | { slowed: true }
  | { noOpportunityAttacks: true }
  | { visible: true }
  | { marked: true }
  | { outlined: true }
  | { mocked: true }
  | {
    conditions: readonly ConditionId[]; rounds: number | null; until?: number; held?: true
    /** Saved against again at the end of each of its turns, and what a failed second save gives (Sleep); what damage does. */
    repeat?: { then?: readonly ConditionId[] }; onDamage?: 'ends' | 'save'
    /** Those that do not sleep (an Elf's Trance, immune to Exhaustion) make its save. */
    sleeps?: true
  }
  | { d20: string; rounds: number; held: true }

/** `targets`: how many creatures it is cast on at most ("up to three creatures"), its target and its caster's others in range. */
export type SpellEffect = { short: string; targets?: number } & (
  | { kind: 'attack'; melee?: true; dice: string; type: string; choose?: readonly string[]; rider?: Rider }
  /** `ignoresCover`: the target gains no benefit from Half Cover or Three-Quarters Cover (Sacred Flame). */
  | { kind: 'save'; ability: Ability; dice?: string; type?: string; half?: true; rider?: Rider; only?: readonly string[]; gm?: true; ignoresCover?: true }
  | {
    kind: 'area'; area: { shape: 'sphere' | 'cube' | 'cone' | 'emanation'; feet: number; from: 'self' | 'target' }
    ability: Ability; dice?: string; type?: string
    half?: true; rider?: Rider; push?: number; attack?: { dice: string; type: string }
    /** "Each creature of your choice": its caster's allies are spared. */
    choice?: true
  }
  | { kind: 'missiles'; dice: string; count: number; type: string }
  | { kind: 'heal'; dice: string }
  | { kind: 'stabilize' }
  | { kind: 'temp'; formula: string }
  | { kind: 'lasting'; on: 'self' | 'other'; effect: Partial<Effect> }
  | {
    kind: 'smite'; dice?: string; type?: string; more?: { dice: string; types: readonly string[] }; burn?: { dice: string; type: string }; ensnare?: true
    /** Cast only after a hit with a Melee weapon or an Unarmed Strike. */
    melee?: true
  }
  | { kind: 'weapon' }
  | { kind: 'hex' }
  | { kind: 'flame' }
  | { kind: 'gm' }
)

/** What casting a spell comes to: what is logged and what follows, or why it is refused. */
export type Cast = { logged: Logged[]; outcomes?: Outcome[] } | { refused: string }
