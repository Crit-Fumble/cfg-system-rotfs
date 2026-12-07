/**
 * The SRD's 15 conditions as data (Rules Glossary, each tagged Condition): what each does to the one
 * who has it, read by attacks, saving throws, ability checks, Speed and what it may do, each through
 * one function here. A creature has a condition three ways: a Game Master set it (its token HUD's
 * Conditions, as Foundry's status effects), a rule set it (`state.conditions`), or it follows from what
 * plays already: Prone and Grappled from their own fields, Unconscious from being down at 0 Hit Points,
 * Exhaustion from its level. A condition includes others (Paralyzed is Incapacitated too), and a stat
 * block's condition immunities, and Petrified's to Poisoned, keep it from having one.
 *
 * What the engine has no way to know yet is left to the Game Master and listed in the coverage
 * ledger: a Charmed creature's charmer, a Frightened one's source (its Disadvantage applies wherever
 * the source is), and checks that need sight or hearing.
 */
import type { EveryOf } from '@crit-fumble/core-engine/types/lists'
import type { Ability } from '../../types/sources.ts'
import type { State } from '../../types/state.ts'
import type { ConditionId } from '../../types/combat.ts'

const conditionIds = [
  'blinded', 'charmed', 'deafened', 'exhaustion', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified',
  'poisoned', 'prone', 'restrained', 'stunned', 'unconscious',
] as const
export const CONDITION_IDS: EveryOf<ConditionId, typeof conditionIds> = conditionIds

type Edge = 'advantage' | 'disadvantage'

/** What a condition does to the one who has it. */
type ConditionRule = {
  name: string
  /** The Board Game Icons name its token HUD button shows. */
  icon: string
  /** The conditions it brings with it. */
  includes?: readonly ConditionId[]
  /** No action, Bonus Action or Reaction, and its Concentration broken. */
  incapacitated?: true
  speedZero?: true
  /** Attack rolls against it, and its own. */
  attacked?: Edge
  attacks?: Edge
  /** Its ability checks. */
  checks?: Edge
  /** Saving throws it fails without rolling, and those it makes at Disadvantage. */
  fails?: readonly Ability[]
  savesAtDisadvantage?: readonly Ability[]
  /** A hit on it from within 5 feet is a Critical Hit. */
  criticalWithin5?: true
  /** Resistance to all damage. */
  resistsAll?: true
  /** Conditions it cannot have while it has this one. */
  immuneTo?: readonly ConditionId[]
  /** Its Initiative roll. */
  initiative?: Edge
}

const STR_DEX: readonly Ability[] = ['Strength', 'Dexterity']

export const CONDITIONS: Readonly<Record<ConditionId, ConditionRule>> = {
  blinded: { name: 'Blinded', icon: 'flip_tails', attacked: 'advantage', attacks: 'disadvantage' },
  charmed: { name: 'Charmed', icon: 'suit_hearts' },
  deafened: { name: 'Deafened', icon: 'hexagon_question' },
  exhaustion: { name: 'Exhaustion', icon: 'tokens_stack' },
  frightened: { name: 'Frightened', icon: 'skull', checks: 'disadvantage', attacks: 'disadvantage' },
  grappled: { name: 'Grappled', icon: 'hand_hexagon', speedZero: true },
  incapacitated: { name: 'Incapacitated', icon: 'lock_closed', incapacitated: true, initiative: 'disadvantage' },
  // Its attack edges hold only against one that does not see it, so follow from sight (rules/movement/senses.ts, rules/combat/attacks.ts).
  invisible: { name: 'Invisible', icon: 'flip_empty', initiative: 'advantage' },
  paralyzed: {
    name: 'Paralyzed', icon: 'dice_close', includes: ['incapacitated'], speedZero: true, fails: STR_DEX, attacked: 'advantage', criticalWithin5: true,
  },
  petrified: {
    name: 'Petrified', icon: 'structure_tower', includes: ['incapacitated'], speedZero: true, attacked: 'advantage', fails: STR_DEX, resistsAll: true,
    immuneTo: ['poisoned'],
  },
  poisoned: { name: 'Poisoned', icon: 'flask_half', attacks: 'disadvantage', checks: 'disadvantage' },
  prone: { name: 'Prone', icon: 'pawn_down', attacks: 'disadvantage' },
  restrained: { name: 'Restrained', icon: 'hand_cross', speedZero: true, attacked: 'advantage', attacks: 'disadvantage', savesAtDisadvantage: ['Dexterity'] },
  stunned: { name: 'Stunned', icon: 'spinner', includes: ['incapacitated'], fails: STR_DEX, attacked: 'advantage' },
  unconscious: {
    name: 'Unconscious', icon: 'hourglass_bottom', includes: ['incapacitated', 'prone'], speedZero: true, attacked: 'advantage', fails: STR_DEX,
    criticalWithin5: true,
  },
}

/** The Exhaustion level one dies at, and so the highest. */
const DEADLY_EXHAUSTION = 6

/** It gains a level of Exhaustion ("This condition is cumulative"), and dies at level 6. Returns whether that killed it. */
export function exhaust(state: State): boolean {
  state.exhaustion = Math.min(DEADLY_EXHAUSTION, state.exhaustion + 1)
  if (state.exhaustion < DEADLY_EXHAUSTION || state.dead) return false
  state.dead = true
  return true
}

/** The conditions a Game Master sets by hand, as Foundry's status effects: all but those that follow from play alone. */
export const SETTABLE: readonly ConditionId[] = CONDITION_IDS.filter(id => id !== 'exhaustion' && id !== 'grappled')

const isCondition = (id: string): id is ConditionId => (CONDITION_IDS as readonly string[]).includes(id)

/** Every condition a creature has now, each once, with those its conditions bring and none it is immune to. */
export function conditionsOf(state: State): Set<ConditionId> {
  // Those set, and those a spell's lasting effect gives (Hideous Laughter, Ray of Sickness).
  const had = new Set<ConditionId>([...(state.conditions ?? []), ...state.effects.flatMap(effect => effect.conditions ?? [])].filter(isCondition))
  if (state.prone) had.add('prone')
  if (state.grappled) had.add('grappled')
  if (state.exhaustion > 0) had.add('exhaustion')
  if (!state.dead && state.hp.value <= 0) had.add('unconscious')
  // "During sleep, you have the Unconscious condition" (Long Rest): one asleep, not on watch.
  if (state.resting?.kind === 'long' && !state.resting.watching) had.add('unconscious')
  for (const id of [...had]) for (const more of CONDITIONS[id].includes ?? []) had.add(more)
  const immune = new Set([
    ...(state.conditionImmunities ?? []).map(name => name.toLowerCase()), ...[...had].flatMap(id => CONDITIONS[id].immuneTo ?? []),
    // Heroism keeps off Frightened; Starry Wisp's light, Invisible.
    ...state.effects.flatMap(effect => [...(effect.immune ?? []), ...(effect.visible ? ['invisible'] : [])]),
  ])
  return new Set([...had].filter(id => !immune.has(id)))
}

/** The conditions a creature has now, each its rule. */
const rulesOf = (state: State): ConditionRule[] => [...conditionsOf(state)].map(id => CONDITIONS[id])

/** Whether it can take no action, Bonus Action or Reaction. */
export const incapacitated = (state: State): boolean => rulesOf(state).some(rule => rule.incapacitated)

/** Whether its Speed is 0, and cannot increase. */
export const speedZero = (state: State): boolean => rulesOf(state).some(rule => rule.speedZero)

/** The names of its conditions that give an edge of a kind: on attacks against it, its attacks, its checks, its Initiative. */
export function edgesOf(state: State, of: 'attacked' | 'attacks' | 'checks' | 'initiative', edge: Edge): string[] {
  return rulesOf(state).filter(rule => rule[of] === edge).map(rule => rule.name)
}

/** The condition that makes it fail a saving throw without rolling, if one does. */
export const failsSave = (state: State, ability: Ability): string | null => rulesOf(state).find(rule => rule.fails?.includes(ability))?.name ?? null

/** The conditions that give it Disadvantage on a saving throw. */
export const saveDisadvantages = (state: State, ability: Ability): string[] =>
  rulesOf(state).filter(rule => rule.savesAtDisadvantage?.includes(ability)).map(rule => rule.name)

/** Whether a hit on it from within 5 feet is a Critical Hit. */
export const criticalWithin5 = (state: State): boolean => rulesOf(state).some(rule => rule.criticalWithin5)

/** Whether it resists all damage. */
export const resistsAll = (state: State): boolean => rulesOf(state).some(rule => rule.resistsAll)

/**
 * A Game Master sets or clears a condition by hand. Setting one that incapacitates breaks its Concentration; Unconscious
 * drops what it holds; Prone and Unconscious are kept as play keeps them. Returns what the game log says.
 */
export function setCondition(state: State, id: string, on: boolean): string | null {
  if (!isCondition(id) || !SETTABLE.includes(id)) return null
  const name = CONDITIONS[id].name
  if (id === 'prone') {
    if (state.prone === on) return null
    state.prone = on
    return on ? 'is knocked Prone.' : 'is no longer Prone.'
  }
  const own = state.conditions ?? []
  if (own.includes(id) === on) return null
  if (!on) {
    state.conditions = own.filter(each => each !== id)
    return id === 'unconscious' ? 'comes to, still Prone.' : `is no longer ${name}.`
  }
  state.conditions = [...own, id]
  if (!conditionsOf(state).has(id)) {
    state.conditions = own
    return `is immune to being ${name}.`
  }
  if (id === 'unconscious') {
    state.prone = true
    state.hands = { main: null, off: null, both: false }
  }
  if (incapacitated(state)) state.effects = state.effects.filter(effect => !effect.concentration)
  return `is ${name}.`
}
