/**
 * Species traits and origin feats that act in play, in the Realms of the Fifth System system, as the SRD gives
 * them, beside those the sheet carries out (resistances, Dwarven Toughness, skills, Speed):
 *
 * - Gnomish Cunning: Advantage on Intelligence, Wisdom and Charisma saving throws. Fey Ancestry, Brave
 *   and Dwarven Resilience: Advantage on saves to avoid or end Charmed, Frightened, and Poisoned.
 * - Luck (Halfling): a 1 on the d20 of a D20 Test is rolled again, the new roll used.
 * - Halfling Nimbleness: through the space of a creature larger than it (rules/movement/walking.ts).
 * - Powerful Build (Goliath): Advantage on checks to end the Grappled condition.
 * - Giant Ancestry (Goliath), its Proficiency Bonus a Long Rest, on an attack roll's hit that deals
 *   damage: Fire's Burn, 1d10 Fire more; Frost's Chill, 1d6 Cold more and 10 feet off its Speed until
 *   the Goliath's next turn; Hill's Tumble, a Large or smaller target Prone.
 * - Adrenaline Rush (Orc, its Proficiency Bonus a Short Rest): the Dash as a Bonus Action, with its
 *   Proficiency Bonus in Temporary Hit Points. Relentless Endurance (once a Long Rest): dropped to 0
 *   Hit Points but not killed outright, it drops to 1 instead (rules/combat/combat.ts).
 * - Resourceful (Human): Heroic Inspiration after a Long Rest, spent to roll again the d20 of a D20 Test
 *   it fails, the new roll used.
 * - Savage Attacker (an Origin feat), once a turn: a weapon's damage dice rolled twice, the higher used.
 *
 * What a player may choose to do (use a boon now or keep it) is taken for them as above: the first hit,
 * the first failure. Not played yet, and in the coverage ledger: Breath Weapon and the lineages'
 * spells (with spells and areas), Cloud's Jaunt, Stone's Endurance and Storm's Thunder, Stonecunning,
 * and Alert's Initiative Swap. Darkvision is read with the senses (rules/movement/senses.ts).
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import type { Logged } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import type { ConditionId, Taken } from '../../types/combat.ts'
import type { State } from '../../types/state.ts'
import { followed } from '../combat/combat.ts'
import { SIZES } from '../../config/sizes.ts'
import { chooses } from '../combat/prompts.ts'
import type { Ability } from '../../types/sources.ts'

export const ADRENALINE_RUSH = 'adrenaline-rush'
const MIND_SAVES: readonly Ability[] = ['Intelligence', 'Wisdom', 'Charisma']
/** The trait that gives Advantage on saves to avoid or end each condition. */
const RESISTS: Readonly<Partial<Record<ConditionId, string>>> = { charmed: 'Fey Ancestry', frightened: 'Brave', poisoned: 'Dwarven Resilience' }
const TUMBLED_AT_MOST = SIZES.indexOf('Large')

const has = (state: State, name: string): boolean => state.features.includes(name)
const left = (state: State, name: string): number => {
  const use = state.uses?.[name]
  return use ? use.most - use.spent : 0
}
const spend = (state: State, name: string): void => {
  const use = state.uses?.[name]
  if (use) use.spent += 1
}

/** Its species' and feats' uses, by name. */
export function speciesUses(features: readonly string[], proficiencyBonus: number): NonNullable<State['uses']> {
  const uses: NonNullable<State['uses']> = {}
  if (features.includes('Adrenaline Rush')) uses['Adrenaline Rush'] = { most: proficiencyBonus, spent: 0, short: 'all' }
  if (features.includes('Relentless Endurance')) uses['Relentless Endurance'] = { most: 1, spent: 0 }
  if (features.includes('Giant Ancestry')) uses['Giant Ancestry'] = { most: proficiencyBonus, spent: 0 }
  return uses
}

/** The Advantage its species gives a saving throw: on a mental one (Gnomish Cunning), or against a condition. */
export function speciesSaveEdge(state: State, ability: Ability, against?: ConditionId): string[] {
  const trait = against ? RESISTS[against] : undefined
  return [...(has(state, 'Gnomish Cunning') && MIND_SAVES.includes(ability) ? ['Gnomish Cunning'] : []), ...(trait && has(state, trait) ? [trait] : [])]
}

/** Whether a d20 that came up 1 is rolled again for it (Luck). */
export const lucky = (state: { features?: readonly string[] }): boolean => Boolean(state.features?.includes('Luck'))

/** Heroic Inspiration spent on a failed D20 Test, as its player chooses: the d20 rolled again, or null with none held or spent. */
export function heroicReroll(state: State, rng: Rng): number | null {
  if (!state.heroic || !chooses(state, 'heroic')) return null
  state.heroic = false
  return rng(20)
}

/** Its species' verbs: Adrenaline Rush. */
export function speciesVerbs(state: State): Verb[] {
  if (!has(state, 'Adrenaline Rush')) return []
  return [{
    id: ADRENALINE_RUSH, label: 'Dash (Adrenaline Rush)', short: 'Rush', icon: 'pawn_right', cost: 'bonus', target: 'none', repeats: false, moves: true,
    source: 'Adrenaline Rush', ...(left(state, 'Adrenaline Rush') ? {} : { unavailable: 'Adrenaline Rush is spent.' }),
  }]
}

/** Takes Adrenaline Rush: its Dash is its pace's (rules/movement/walking.ts); Temporary Hit Points, the higher of these and those it has. */
export function takeSpecies(state: State, verb: string): { logged: Logged[] } | null {
  if (verb !== ADRENALINE_RUSH) return null
  spend(state, 'Adrenaline Rush')
  state.tempHp = Math.max(state.tempHp ?? 0, state.proficiencyBonus)
  return { logged: [{ text: `rushes on, with ${state.proficiencyBonus} Temporary Hit Points.` }] }
}

/** Relentless Endurance: dropped to 0 Hit Points but not killed outright, it drops to 1 instead, once a Long Rest. Returns whether it did. */
export function relentless(state: State): boolean {
  if (!has(state, 'Relentless Endurance') || !left(state, 'Relentless Endurance') || !chooses(state, 'relentless')) return false
  spend(state, 'Relentless Endurance')
  state.hp.value = 1
  return true
}

/** Giant Ancestry's boon, on an attack roll's hit that deals damage, its uses its Proficiency Bonus: what the game log adds, with its roll. Null for none. */
export function giantBoon(
  state: State, target: { name: string; state: State }, by: string, rng: Rng, harmed: (amount: number, type: string) => Taken,
): { text: string; rolls: RollView[] } | null {
  const boon = state.ancestry
  if (!has(state, 'Giant Ancestry') || !boon || !left(state, 'Giant Ancestry')) return null
  const on = target.state
  const tumbles = boon.startsWith('Hill') && SIZES.indexOf(on.size as (typeof SIZES)[number]) <= TUMBLED_AT_MOST && !on.prone
  if (!(boon.startsWith('Fire') || boon.startsWith('Frost') || tumbles) || !chooses(state, 'boon')) return null
  if (boon.startsWith('Fire') || boon.startsWith('Frost')) {
    const fire = boon.startsWith('Fire')
    const rolled = rollKnown(fire ? '1d10' : '1d6', rng)
    spend(state, 'Giant Ancestry')
    // Frost's Chill: 10 feet off its Speed until the start of the Goliath's next turn, beside any other slowing.
    if (!fire) on.effects.push({ name: 'Frost\'s Chill', roundsLeft: null, concentration: false, speedBonus: -10, grants: [], until: { id: by, turns: 1 } })
    const took = harmed(rolled.total, fire ? 'Fire' : 'Cold')
    const what = fire ? `Its Fire's Burn deals ${took.taken} Fire damage more`
      : `Its Frost's Chill deals ${took.taken} Cold damage more and slows ${target.name}`
    const roll = { label: fire ? 'Fire\'s Burn' : 'Frost\'s Chill', ...rolled }
    return { text: [`${what}.`, ...followed(target.name, took)].join(' '), rolls: [roll, ...took.rolls] }
  }
  spend(state, 'Giant Ancestry')
  on.prone = true
  return { text: `Its Hill's Tumble knocks ${target.name} Prone.`, rolls: [] }
}
