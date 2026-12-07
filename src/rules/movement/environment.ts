/**
 * What the world does to a character or a creature in the Realms of the Fifth System rules, as a region's hazard
 * or an event's step has it (owner, 2026-11-27): the SRD's Environmental Effects (SRD 5.2.1,
 * "Environmental Effects"), a saving throw, and damage of a type.
 *
 * A region's hazard is judged on every character and creature in it, as it comes into it for the first
 * time on a turn, as each of its turns starts there (in an encounter, its own turn; out of one, each
 * 6-second round), and as the table's time passes at once (a rest: each hour or minute ended in it), by
 * the rounds it has spent there in all (10 to a minute, 600 to an hour), kept though it leaves and comes
 * back:
 * - Slippery Ice: as one moves onto it for the first time on a turn, and as it starts a turn there, a
 *   DC 10 Dexterity save or Prone.
 * - Extreme Cold: at the end of each hour, a DC 10 Constitution save or 1 Exhaustion level; one with
 *   Resistance or Immunity to Cold damage succeeds.
 * - Extreme Heat: at the end of each hour, for one without drinkable water (one carrying a Waterskin has
 *   it: what a Waterskin holds is not kept), a Constitution save, DC 5 and 1 more each hour after, at
 *   Disadvantage in Medium or Heavy armor, or 1 Exhaustion level; one with Resistance or Immunity to
 *   Fire damage succeeds.
 * - Frigid Water: after as many minutes as its Constitution score, each minute a DC 10 Constitution save
 *   or 1 Exhaustion level; one with Resistance or Immunity to Cold damage succeeds.
 * - Deep Water: after each hour, one swimming there without a Swim Speed makes a DC 10 Constitution save
 *   or gains 1 Exhaustion level.
 * - Heavy Precipitation, Strong Wind, High Altitude and Thin Ice are told as one enters; what they do
 *   (Lightly Obscured, ranged attacks, travel, breaking ice) waits, in the coverage ledger.
 *
 * A sixth level of Exhaustion kills (Rules Glossary, "Exhaustion").
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollFormula } from '@crit-fumble/core-engine/utils/formula'
import type { EnvironmentRules, HazardAt } from '@crit-fumble/core-engine/types/system/system'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import { NO_EDGE } from '../combat/checks.ts'
import { followed, savingThrow, takeDamage } from '../combat/combat.ts'
import { EQUIPMENT } from '../../config/compendium.ts'
import { exhaust, setCondition } from '../combat/conditions.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability } from '../../types/sources.ts'
import type { State } from '../../types/state.ts'

const ROUNDS_A_MINUTE = 10
const ROUNDS_AN_HOUR = 600
const WATERSKIN = 'Waterskin'
const DAMAGE_TYPES = [
  'Acid', 'Bludgeoning', 'Cold', 'Fire', 'Force', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder',
]

type Hazard = { id: string; label: string; about: string; judge?(state: State, at: HazardAt, rng: Rng): Logged[] }

const shrugs = (state: State, type: string): boolean => state.resistances.includes(type) || state.immunities.includes(type)

/** A Constitution save or a level of Exhaustion, in the words of what caused it. */
export function exhausting(state: State, dc: number, why: string, rng: Rng, edge = NO_EDGE): Logged[] {
  const save = savingThrow(state, 'Constitution', dc, rng, edge)
  if (save.success) return [{ text: `endures the ${why}.`, rolls: save.rolls }]
  const died = exhaust(state)
  return [{ text: died ? `gains a sixth level of Exhaustion from the ${why}, and dies.` : `gains a level of Exhaustion from the ${why}.`, rolls: save.rolls }]
}

/** The rounds spent there at which each hour, or each minute from `after`, ended in the time just passed, in order. */
function marks(at: HazardAt, every: number, after = 0): number[] {
  const ended: number[] = []
  for (let mark = after + every * (Math.floor((Math.max(at.from, after) - after) / every) + 1); mark <= at.rounds; mark += every) ended.push(mark)
  return ended
}

/** Saves for each mark in turn, while it lives. */
function eachMark(state: State, ended: readonly number[], save: (mark: number) => Logged[]): Logged[] {
  const lines: Logged[] = []
  for (const mark of ended) if (!state.dead) lines.push(...save(mark))
  return lines
}

const HAZARDS: readonly Hazard[] = [
  {
    id: 'slippery-ice', label: 'Slippery Ice', about: 'Difficult Terrain; a DC 10 Dexterity save on entering, and each round there, or Prone.',
    // Moving onto it for the first time on a turn, or starting a turn there.
    judge(state, at, rng) {
      if (state.prone || (!at.entering && at.rounds - at.from !== 1)) return []
      const save = savingThrow(state, 'Dexterity', 10, rng)
      if (save.success) return [{ text: 'keeps its footing on the ice.', rolls: save.rolls }]
      setCondition(state, 'prone', true)
      return [{ text: 'slips on the ice and falls Prone.', rolls: save.rolls }]
    },
  },
  {
    id: 'extreme-cold', label: 'Extreme Cold', about: 'A DC 10 Constitution save at the end of each hour, or 1 Exhaustion level.',
    judge: (state, at, rng) => (shrugs(state, 'Cold') ? [] : eachMark(state, marks(at, ROUNDS_AN_HOUR), () => exhausting(state, 10, 'cold', rng))),
  },
  {
    id: 'extreme-heat', label: 'Extreme Heat', about: 'A Constitution save at the end of each hour, DC 5 and rising, or 1 Exhaustion level.',
    judge(state, at, rng) {
      if (shrugs(state, 'Fire') || state.gear.some(item => item.name === WATERSKIN && item.count > 0)) return []
      const armor = EQUIPMENT.armor.find(each => each.name === state.worn)
      const heavy = armor?.category === 'Medium' || armor?.category === 'Heavy' ? { advantage: [], disadvantage: ['armor'] } : NO_EDGE
      return eachMark(state, marks(at, ROUNDS_AN_HOUR), mark => exhausting(state, 5 + mark / ROUNDS_AN_HOUR - 1, 'heat', rng, heavy))
    },
  },
  {
    id: 'frigid-water', label: 'Frigid Water', about: 'After its Constitution score in minutes, a DC 10 Constitution save each minute, or 1 Exhaustion level.',
    judge(state, at, rng) {
      const after = (state.scores.constitution ?? 10) * ROUNDS_A_MINUTE
      return shrugs(state, 'Cold') ? [] : eachMark(state, marks(at, ROUNDS_A_MINUTE, after), () => exhausting(state, 10, 'icy water', rng))
    },
  },
  {
    id: 'deep-water', label: 'Deep Water',
    about: 'After each hour of swimming, one without a Swim Speed makes a DC 10 Constitution save, or 1 Exhaustion level.',
    judge: (state, at, rng) =>
      (at.swimming && !state.speeds.swim ? eachMark(state, marks(at, ROUNDS_AN_HOUR), () => exhausting(state, 10, 'deep water', rng)) : []),
  },
  { id: 'heavy-precipitation', label: 'Heavy Precipitation', about: 'Lightly Obscured; Disadvantage on Perception; open flames go out.' },
  { id: 'strong-wind', label: 'Strong Wind', about: 'Disadvantage on ranged weapon attacks; open flames go out; fliers must land or fall.' },
  { id: 'high-altitude', label: 'High Altitude', about: 'Each hour of travel counts as two.' },
  { id: 'thin-ice', label: 'Thin Ice', about: 'It bears 3d10 × 10 pounds a 10-foot square, and breaks under more.' },
]

export const environment: EnvironmentRules<State> = {
  hazards: HAZARDS.map(({ id, label, about }) => ({ id, label, about })),
  hazard(state, id, at, rng) {
    const hazard = HAZARDS.find(each => each.id === id)
    if (!hazard || state.dead) return []
    if (!hazard.judge) return at.entering ? [{ text: `is in ${hazard.label}: ${hazard.about}` }] : []
    return hazard.judge(state, at, rng)
  },
  saves: ABILITIES,
  save(state, ability, dc, rng): { success: boolean; rolls: RollView[] } {
    return ABILITIES.includes(ability as Ability) ? savingThrow(state, ability as Ability, dc, rng) : { success: false, rolls: [] }
  },
  damageTypes: DAMAGE_TYPES,
  harm(state, formula, type, rng) {
    // A Game Master's formula, checked as it was kept, may still roll to no number (a division by a die that came up zero).
    const rolled = rollFormula(formula, rng)
    if ('error' in rolled) return { text: `takes no damage: ${formula} does not roll (${rolled.error})`, rolls: [] }
    const { faces, total } = rolled
    const took = takeDamage(state, [{ amount: total, type }], rng)
    const text = [`takes ${took.taken} ${type} damage.`, ...followed('It', took)].join(' ')
    return { text, rolls: [{ label: `${type} damage`, formula, faces, total: took.taken }, ...took.rolls] }
  },
}
