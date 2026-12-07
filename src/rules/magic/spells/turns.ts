/**
 * What lasting spells do as a creature's turn starts and as it ends (rules/combat/actions.ts calls each): Heroism's Temporary Hit Points, a
 * burn's damage, the saving throws repeated at a turn's end, and what lasts to a turn's start or end counted down.
 */
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { State } from '../../../types/state.ts'
import { NO_EDGE } from '../../combat/checks.ts'
import { saveAgain, savingThrow, takeDamage } from '../../combat/combat.ts'
import { fit } from '../../equipment/gear.ts'

/**
 * What lasting spells do as a creature's turn starts: on itself, Heroism's Temporary Hit Points and a burn's damage (ended
 * by a saving throw where it has one); on others, what it laid on them until its next turn ends. What its Concentration held
 * ends as soon as it stops concentrating (rules/combat/actions.ts `settle`).
 */
export function effectsTurn(state: State, id: string, others: readonly { id: string; state: State }[], rng: Rng): Logged[] {
  const lines: Logged[] = []
  for (const effect of [...state.effects]) {
    if (effect.tempEachTurn) state.tempHp = Math.max(state.tempHp ?? 0, effect.tempEachTurn)
    if (!effect.burn) continue
    const rolled = rollKnown(effect.burn.dice, rng)
    const took = takeDamage(state, [{ amount: rolled.total, type: effect.burn.type }], rng)
    const text = `takes ${took.taken} ${effect.burn.type} damage from ${effect.name}${took.after.length ? `, and ${took.after.join(', and ')}` : ''}.`
    lines.push({ text, rolls: [{ label: effect.name, ...rolled, total: took.taken }, ...took.rolls] })
    if (effect.burn.save && savingThrow(state, effect.burn.save.ability, effect.burn.save.dc, rng).success) {
      state.effects = state.effects.filter(each => each !== effect)
      lines.push({ text: `is free of ${effect.name}.` })
    }
  }
  countDown([state, ...others.map(other => other.state)], id, 'start')
  return lines
}

/** What lasts to so many of one's turn starts, or ends, by its id, counts one down, on everyone: and ends at the last. */
function countDown(states: readonly State[], id: string, at: 'start' | 'end'): void {
  for (const each of states) {
    const before = each.effects.length
    each.effects = each.effects.flatMap(effect => {
      if (effect.until?.id !== id || (effect.until.at === 'end') !== (at === 'end')) return [effect]
      return effect.until.turns > 1 ? [{ ...effect, until: { ...effect.until, turns: effect.until.turns - 1 } }] : []
    })
    if (each.effects.length !== before) fit(each)
  }
}

/**
 * What lasting spells do as a creature's turn ends: what lasts to the end of one of its turns, on it or on others, counts
 * down; and it makes the saving throw an effect on it calls for at the end of each of its turns (Hideous Laughter, Sleep).
 */
export function effectsTurnEnd(state: State, id: string, others: readonly { id: string; state: State }[], rng: Rng): Logged[] {
  const lines: Logged[] = []
  for (const effect of state.effects.filter(each => each.repeatSave)) lines.push(...saveAgain(state, effect, rng, NO_EDGE))
  countDown([state, ...others.map(other => other.state)], id, 'end')
  return lines
}
