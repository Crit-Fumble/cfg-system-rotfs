/**
 * Weapon mastery properties (Equipment, "Mastery Properties"), for a character who has a weapon's
 * mastery (its class's Weapon Mastery, chosen at creation), as the attack it makes with it comes out:
 *
 * - Graze: a miss still deals the attack's ability modifier in the weapon's damage type.
 * - Push: a hit pushes a target Large or smaller 10 feet straight away.
 * - Sap: a hit gives the target Disadvantage on its next attack roll before the attacker's next turn.
 * - Slow: a hit that deals damage takes 10 feet off the target's Speed until the attacker's next turn.
 * - Topple: a hit makes the target pass a Constitution saving throw (8, the ability modifier and the
 *   Proficiency Bonus) or fall Prone.
 * - Vex: a hit that deals damage gives Advantage on the attacker's next attack roll on it before the
 *   end of its next turn.
 * - Nick: the Light weapon's extra attack is part of the Attack action (rules/combat/attacks.ts).
 *
 * Not played yet, and in the coverage ledger: Cleave, which wants a second creature beside the first.
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import type { Outcome } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { followed, savingThrow, takeDamage } from './combat.ts'
import { SIZES } from '../../config/sizes.ts'
import type { Attack, State } from '../../types/state.ts'

const VEX_TURNS = 2
const PUSH_FEET = 10
const FEET_PER_SQUARE = 5
const PUSHED_AT_MOST = SIZES.indexOf('Large')

/** What a weapon's mastery does once its attack on a target is made, hit or not: what the game log adds, and what the engine carries out. */
export function mastered(
  state: State, attack: Attack, target: { id?: string; name: string; state: State }, hit: { hits: boolean; damage: number }, rng: Rng, by: string,
): { text: string; rolls: RollView[]; outcomes: Outcome[] } | null {
  const weapon = attack.weapon
  const on = target.state
  if (!weapon?.mastery) return null
  const mastery = weapon.mastery
  if (mastery === 'Graze' && !hit.hits && weapon.mod > 0) {
    const type = attack.damage[0]?.type ?? ''
    const took = takeDamage(on, [{ amount: weapon.mod, type }], rng)
    return { text: [`Its Graze deals ${took.taken} ${type} damage all the same.`, ...followed(target.name, took)].join(' '), rolls: took.rolls, outcomes: [] }
  }
  if (!hit.hits) return null
  if (mastery === 'Push' && SIZES.indexOf(on.size as (typeof SIZES)[number]) <= PUSHED_AT_MOST) {
    return { text: 'Its Push drives the target back.', rolls: [], outcomes: [{ pushed: PUSH_FEET / FEET_PER_SQUARE }] }
  }
  if (mastery === 'Sap') {
    on.sapped = by
    return { text: `Its Sap leaves ${target.name} at Disadvantage on its next attack roll.`, rolls: [], outcomes: [] }
  }
  if (mastery === 'Slow' && hit.damage > 0) {
    on.slowed = by
    return { text: `Its Slow takes 10 feet off ${target.name}'s Speed.`, rolls: [], outcomes: [] }
  }
  if (mastery === 'Topple') {
    const save = savingThrow(on, 'Constitution', 8 + weapon.mod + state.proficiencyBonus, rng)
    if (save.success) return { text: `${target.name} keeps its feet against its Topple.`, rolls: save.rolls, outcomes: [] }
    on.prone = true
    return { text: `Its Topple knocks ${target.name} Prone.`, rolls: save.rolls, outcomes: [] }
  }
  if (mastery === 'Vex' && hit.damage > 0 && target.id) {
    state.vexing = { on: target.id, turns: VEX_TURNS }
    return { text: `Its Vex gives it Advantage on its next attack on ${target.name}.`, rolls: [], outcomes: [] }
  }
  return null
}
