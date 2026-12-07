/**
 * D20 Tests in the Realms of the Fifth System system, as the SRD's "Playing the Game" gives them: a d20 plus a
 * bonus against a number. Advantage rolls two d20s and keeps the higher, Disadvantage the lower;
 * with both, neither (one d20). Exhaustion takes 2 a level off every D20 Test (Rules Glossary,
 * "Exhaustion"). Each roll comes back as the game log shows it.
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import { rollDice } from '@crit-fumble/core-engine/utils/dice'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import { SKILLS } from '../../config/compendium.ts'
import type { PaceCheck } from '../../types/movement.ts'
import type { State } from '../../types/state.ts'
import { TRAVEL_PACE } from '../movement/movement.ts'
import { edgesOf } from './conditions.ts'
import { inspiration, raging } from '../character/features.ts'
import { untrainedArmor } from '../equipment/gear.ts'
import { chooses } from './prompts.ts'
import { heroicReroll, lucky } from '../character/species.ts'
import type { Edge } from '../../types/combat.ts'

export const NO_EDGE: Edge = { advantage: [], disadvantage: [] }
const D20 = 20
const EXHAUSTION_D20_PENALTY = 2

/** What a creature's Exhaustion takes off each of its D20 Tests: 2 for each level. */
export const exhaustionPenalty = (by: { exhaustion: number }): number => EXHAUSTION_D20_PENALTY * by.exhaustion

/** A modifier as a formula writes it: +2, -1, or nothing at 0. */
export const signed = (value: number): string => (value > 0 ? `+${value}` : value < 0 ? `${value}` : '')

/** Which way a roll leans once Advantage and Disadvantage cancel: 'advantage', 'disadvantage' or none. */
export function leaning(edge: Edge): 'advantage' | 'disadvantage' | null {
  const up = edge.advantage.length > 0
  const down = edge.disadvantage.length > 0
  return up === down ? null : up ? 'advantage' : 'disadvantage'
}

/** In words, for the game log: " at Advantage (Help)", " at Disadvantage (long range)", or nothing. */
export function edgeText(edge: Edge): string {
  const lean = leaning(edge)
  if (!lean) return ''
  const why = lean === 'advantage' ? edge.advantage : edge.disadvantage
  return ` at ${lean === 'advantage' ? 'Advantage' : 'Disadvantage'} (${why.join(', ')})`
}

/** Rolls a d20 for a test, two with Advantage or Disadvantage: the face kept, and every face rolled. */
export function d20(rng: Rng, edge: Edge = NO_EDGE, by?: State): { face: number; faces: number[]; formula: string } {
  const lean = leaning(edge)
  // Luck: a 1 may be rolled again, and the new roll used, as its player chooses (rules/combat/prompts.ts).
  const faces = rollDice(rng, lean ? 2 : 1, D20).map(face => (by && lucky(by) && face === 1 && chooses(by, 'luck') ? rng(D20) : face))
  const face = lean === 'advantage' ? Math.max(...faces) : Math.min(...faces)
  return { face, faces, formula: lean === 'advantage' ? '2d20kh' : lean === 'disadvantage' ? '2d20kl' : '1d20' }
}

/** The Disadvantage every ability check of an ability has: its conditions' (Poisoned, Frightened), and Hex's on the ability it named. */
export const checkDisadvantages = (by: State, ability: string): string[] =>
  [...edgesOf(by, 'checks', 'disadvantage'), ...(by.effects.some(effect => effect.hexedAbility === ability) ? ['Hex'] : []), ...armorDisadvantage(by, ability)]

/** Armor Training: in armor it lacks training with, Disadvantage on a D20 Test with Strength or Dexterity. */
export const armorDisadvantage = (by: State, ability: string): string[] =>
  (untrainedArmor(by) && (ability === 'Strength' || ability === 'Dexterity') ? ['untrained armor'] : [])

/** Travel Pace: the edge its pace gives a check of a skill while it travels at one (`State.travelPace`), by the pace's name. */
function paceEdge(by: State, skill: string, edge: 'advantage' | 'disadvantage'): string[] {
  const pace = by.travelPace ? TRAVEL_PACE[by.travelPace] : undefined
  return pace?.[edge].includes(skill as PaceCheck) ? [`${by.travelPace} pace`] : []
}

/** What weighs on an ability check by a creature beside the edge given: an ally's Help, used up; Rage; Hex; its conditions (Poisoned); Guidance's die. */
function weighed(by: State, label: string, edge: Edge): { edge: Edge; guided: string | undefined } {
  const helped = Boolean(by.helped)
  by.helped = null
  const ability = SKILLS.find(skill => skill.name === label)?.ability ?? label
  // Raging: Advantage on Strength checks (a skill's by its ability).
  const strength = ability === 'Strength' && raging(by)
  return {
    edge: {
      advantage: [...edge.advantage, ...(helped ? ['Help'] : []), ...(strength ? ['Rage'] : []), ...paceEdge(by, label, 'advantage')],
      disadvantage: [...edge.disadvantage, ...checkDisadvantages(by, ability), ...paceEdge(by, label, 'disadvantage')],
    },
    // Guidance: its die added to the check.
    guided: by.effects.find(effect => effect.checkDie)?.checkDie,
  }
}

/** Heroic Inspiration's d20 rolled again in a roll: alone, it is the roll; of two, the lower is rolled again, and the one its edge keeps is kept. */
export function rerollOne(rolled: { faces: readonly number[]; formula: string }, again: number): number {
  if (!rolled.formula.startsWith('2d20')) return again
  const higher = Math.max(rolled.faces[0]!, rolled.faces[1]!)
  return rolled.formula === '2d20kh' ? Math.max(higher, again) : Math.min(higher, again)
}

/** A roll's d20s written once one was rolled again. */
export const againFormula = (formula: string): string => (formula === '1d20' ? '1d20 again' : `${formula}, the lower again`)

/** An ability check against a DC by a creature, with what weighs on it (above). */
export function abilityCheck(
  by: State, label: string, bonus: number, dc: number, rng: Rng, edge: Edge = NO_EDGE,
): { success: boolean; total: number; roll: RollView } {
  const { edge: weighing, guided } = weighed(by, label, edge)
  return test(by, label, bonus, dc, rng, weighing, guided)
}

/**
 * One ability check judged two ways at once, as a Search is against those it sees clearly and those it sees only in Dim
 * Light: two d20s rolled, the plain total keeping the die its edge keeps (the first with neither Advantage nor
 * Disadvantage), the other the die its edge keeps with one Disadvantage more (`why`).
 */
export function checkTwoWays(by: State, label: string, bonus: number, rng: Rng, why: string): { plain: number; worse: number; roll: RollView } {
  const { edge, guided } = weighed(by, label, NO_EDGE)
  const faces = rollDice(rng, 2, D20).map(face => (lucky(by) && face === 1 && chooses(by, 'luck') ? rng(D20) : face))
  const kept = (lean: ReturnType<typeof leaning>): number =>
    (lean === 'advantage' ? Math.max(...faces) : lean === 'disadvantage' ? Math.min(...faces) : faces[0]!)
  const added = guided ? rollKnown(guided, rng) : null
  const rest = bonus - exhaustionPenalty(by) + (added?.total ?? 0)
  const plain = kept(leaning(edge)) + rest
  const worse = kept(leaning({ ...edge, disadvantage: [...edge.disadvantage, why] })) + rest
  const formula = `2d20${signed(bonus)}${signed(-exhaustionPenalty(by))}${added ? `${guided!.startsWith('-') ? '' : '+'}${guided}` : ''}`
  return { plain, worse, roll: { label, formula, faces: [...faces, ...(added?.faces ?? [])], total: plain } }
}

/** An ability check or a saving throw against a DC by a creature, its Exhaustion taken off: whether it succeeds, and its roll. */
export function test(
  by: { exhaustion: number; inspired?: { die: string } | null; heroic?: boolean; features?: readonly string[] },
  label: string, bonus: number, dc: number, rng: Rng, edge: Edge = NO_EDGE,
  extra?: string,
): { success: boolean; total: number; roll: RollView } {
  const rolled = d20(rng, edge, by as State)
  const { face, faces, formula } = { ...rolled, faces: [...rolled.faces] }
  const penalty = exhaustionPenalty(by)
  // A die more or less from a spell (Bless, Bane, Guidance).
  const added = extra ? rollKnown(extra, rng) : null
  const plus = added?.total ?? 0
  if (added) faces.push(...added.faces)
  let total = face + bonus - penalty + plus
  let written = `${formula}${signed(bonus)}${signed(-penalty)}${added ? `${extra!.startsWith('-') ? '' : '+'}${extra}` : ''}`
  // Heroic Inspiration, held, rolls one d20 again on a failure (the lower of two); the new roll is used.
  const again = total < dc ? heroicReroll(by as State, rng) : null
  if (again !== null) {
    total = rerollOne(rolled, again) + bonus - penalty + plus
    written = `${againFormula(formula)}${signed(bonus)}${signed(-penalty)}${added ? `${extra!.startsWith('-') ? '' : '+'}${extra}` : ''}`
    faces.push(again)
  }
  // A Bardic Inspiration die held is rolled and added to a failed D20 Test.
  const inspired = total < dc ? inspiration(by as State, rng) : null
  if (inspired) {
    total += inspired.face
    written += `+1${inspired.die}`
    faces.push(inspired.face)
  }
  const success = total >= dc
  return { success, total, roll: { label, formula: written, faces, total, dc, success } }
}
