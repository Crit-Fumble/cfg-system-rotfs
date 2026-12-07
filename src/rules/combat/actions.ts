/**
 * What a character may do round by round in the Realms of the Fifth System system. Its rounds are counted in the
 * SRD's Action, Bonus Action and Reaction; a character selects a verb for each, and takes it at each
 * round's end while it stays selected, or once for a verb taken once (a spell).
 *
 * - Dash, as the Action, every character: its Speed again each round (rules/movement/walking.ts). Dash as the Bonus
 *   Action, for one whose feature or a spell on it says so: a Rogue's Cunning Action (Rogue level 2),
 *   or Expeditious Retreat while it lasts. Both on, a character runs at three times its walk.
 * - Attack and Off-Hand Attack (rules/combat/attacks.ts), with what is in hand (rules/equipment/gear.ts).
 * - Magic: the spells this game plays (rules/magic/spells/spells.ts).
 * - Disengage, Dodge, Help, Hide, Search, Study, Influence, Ready, and Unarmed Strike's Grapple and
 *   Shove (rules/combat/standard-actions.ts).
 * - Opportunity Attack, the Reaction: one of the other side leaving its reach draws one melee attack,
 *   unless it Disengages; with Ready selected, one coming into its reach draws one. It has its Reaction
 *   back at each round's end.
 * - Initiative is a d20 plus the Initiative bonus, rolled as it joins an encounter.
 * - Doing something with a thing: Utilize, Search and Study take the Action; a free object
 *   interaction its own once a round. A check names a skill (its bonus) or an ability (its modifier).
 *
 * A character or a creature down at 0 Hit Points, or dead, takes nothing; one putting on or taking
 * off armor takes nothing either, and one taking up or setting down a Shield takes no Action. An
 * attack or a harmful spell gives away one hidden. Durations are the SRD's, in 6-second rounds.
 */
import { BY_HAND, give, setBar } from './by-hand.ts'
import { rollDataOf } from '../documents/roll-data.ts'
import type { Cost, EffectView, Verb } from '@crit-fumble/core-engine/types/actions'
import { optionVerbs } from '@crit-fumble/core-engine/utils/verbs'
import { NOBODY_ABOUT } from '@crit-fumble/core-engine/config/system'
import type { ActionRules, Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { attackAction, attackVerbs, martialArtsStrike, meleeReach, OFF_HAND, offHandAttack, reactionAttack } from './attacks.ts'
import { abilityCheck, checkDisadvantages, edgeText, leaning, test } from './checks.ts'
import { CONDITIONS, conditionsOf, edgesOf, incapacitated, setCondition, SETTABLE } from './conditions.ts'
import { COVER, COVER_IDS, coverOf, isCover, setCover } from './cover.ts'
import { barsOf, deathSave, heal, statusOf } from './combat.ts'
import { ATTACK, doing, equip, gearRound, gearView, fit } from '../equipment/gear.ts'
import { setting, SRD52_SETTING } from '../../config/settings.ts'
import { featureTurn, featureVerbs, MARTIAL_ARTS_STRIKE, rageCut, rageTurnEnd, takeFeature } from '../character/features.ts'
import { areaSquares } from '../movement/areas.ts'
import { interruptRest, passTime, rest, restKind, restLeft, RESTS, restTick, restVerbs, takeRest } from '../character/rests.ts'
import { burnLights, lightVerbs, takeLight } from '../equipment/lights.ts'
import { choicesOf, deciding } from './prompts.ts'
import { speciesVerbs, takeSpecies } from '../character/species.ts'
import { effectsTurn, effectsTurnEnd } from '../magic/spells/turns.ts'
import { cast, castingDone, spellVerbs, verbal } from '../magic/spells/spells.ts'
import { standardVerbs, takeStandard } from './standard-actions.ts'
import { SKILLS } from '../../config/compendium.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability } from '../../types/sources.ts'
import type { State } from '../../types/state.ts'

export const COSTS: readonly Cost[] = [
  { id: 'action', label: 'Action', tone: 'red' },
  { id: 'bonus', label: 'Bonus Action', tone: 'amber' },
  { id: 'reaction', label: 'Reaction', tone: 'violet' },
  { id: 'object', label: 'Object Interaction', tone: 'green' },
  // Not an action: what is done with one's movement, Standing Up and Dropping Prone.
  { id: 'move', label: 'Movement', tone: 'blue' },
  // A Short Rest's: spending Hit Point Dice and finishing it (rules/character/rests.ts).
  { id: 'rest', label: 'Rest', tone: 'slate' },
]

/** The features that let a character Dash as a Bonus Action. */
const BONUS_DASH_FEATURES = ['Cunning Action']
/** An Initiative score: 10 plus the Initiative modifier, and 5 more or less with Advantage or Disadvantage (Rules Glossary, "Initiative"). */
const INITIATIVE_SCORE_BASE = 10
const INITIATIVE_SCORE_EDGE = 5
const DASH_ICON = 'pawn_right'

/** What lets the character Dash as a Bonus Action, if anything does. */
function bonusDash(state: State): string | null {
  const feature = BONUS_DASH_FEATURES.find(each => state.features.includes(each))
  return feature ?? state.effects.find(effect => effect.grants.includes('dash-bonus'))?.name ?? null
}

/** Whether what a verb did gives away one hidden: an attack roll made, or a spell with a Verbal component cast. */
const givesAway = (state: State, verb: string, logged: readonly Logged[]): boolean =>
  verbal(state, verb) || logged.some(line => line.rolls?.some(roll => roll.label.endsWith(' attack')))

type Taken = { logged: Logged[]; outcomes?: Outcome[] } | { refused: string }

/** Takes a verb, if it may be taken now. */
function taken(state: State, verb: string, target: Aimed<State> | null, rng: Rng, situation: Situation | undefined): Taken {
  const offered = actions.verbs(state).flatMap(optionVerbs).find(each => each.id === verb)
  if (!offered) return { refused: 'That is nothing this character can do now.' }
  if (offered.unavailable) return { refused: offered.unavailable }
  // Total Cover: it can't be targeted directly by an attack or a spell.
  const direct = [ATTACK, OFF_HAND, MARTIAL_ARTS_STRIKE, 'hurl-flame'].includes(verb) || verb.startsWith('cast:')
  if (direct && target?.state && offered.target !== 'none' && coverOf(target) === 'total-cover') return { refused: `${target.name} has Total Cover from you.` }
  if (verb === ATTACK || verb === OFF_HAND) {
    if (!target?.state) return { refused: `${target?.name ?? 'That'} cannot be attacked.` }
    const { logged, outcomes } = verb === ATTACK ? attackAction(state, target, rng, situation) : offHandAttack(state, target, rng, situation)
    return outcomes.length ? { logged, outcomes } : { logged }
  }
  if (verb.startsWith('cast:') || verb === 'hurl-flame') return cast(state, verb, offered.target === 'none' ? null : target, rng, situation ?? NOBODY_ABOUT)
  const rested = takeRest(state, verb, rng, situation?.time ?? 0)
  if (rested) return rested
  if (verb === MARTIAL_ARTS_STRIKE) {
    if (!target?.state) return { refused: `${target?.name ?? 'That'} cannot be struck.` }
    return { logged: martialArtsStrike(state, target, rng, situation) }
  }
  return takeSpecies(state, verb) ?? takeLight(state, verb) ?? takeFeature(state, verb, target, rng, situation ?? NOBODY_ABOUT)
    ?? takeStandard(state, verb, target, rng, situation ?? NOBODY_ABOUT)
    // A Dash's effect is its pace (rules/movement/walking.ts).
    ?? { logged: [] }
}

export const actions: ActionRules<State> = {
  costs: COSTS,
  // Doing Nothing on Your Turn: the SRD suggests the defensive Dodge action.
  idleVerb: 'dodge',
  // SRD 5.2.1 Controlling a Mount: "it has only three action options: Dash, Disengage, and Dodge."
  mountActions: ['dash', 'disengage', 'dodge'],
  attackVerb: 'attack',

  verbs(state) {
    if (statusOf(state) !== 'up') return []
    // Incapacitated: no action, Bonus Action or Reaction; it may still move, and so stand up or drop Prone; asleep, it may wake, keep watch or stop resting.
    if (incapacitated(state)) return [...standardVerbs(state).filter(verb => verb.cost === 'move'), ...restVerbs(state)]
    const verbs: Verb[] = [{ id: 'dash', label: 'Dash', icon: DASH_ICON, cost: 'action', target: 'none', repeats: true, moves: true }, ...attackVerbs(state)]
    const by = bonusDash(state)
    if (by) {
      verbs.push({ id: 'dash-bonus', label: 'Dash', short: 'Dash', icon: DASH_ICON, cost: 'bonus', target: 'none', repeats: true, moves: true, source: by })
    }
    verbs.push(...standardVerbs(state), ...featureVerbs(state), ...speciesVerbs(state), ...restVerbs(state), ...lightVerbs(state))
    verbs.push(...spellVerbs(state))
    // Busy with armor it does nothing else; with a Shield, or casting a spell of a minute or more, its Action is spent on it.
    const busy = state.busy
    const casting = state.effects.find(effect => effect.casting)?.casting
    if (!busy && !casting) return verbs
    const why = busy ? `Busy ${doing(busy)}.` : `Casting ${casting!.spell}.`
    return verbs.map(verb => (busy?.still || verb.cost === 'action' ? { ...verb, unavailable: why } : verb))
  },

  take(state, verb, target, rng, situation) {
    const done = taken(state, verb, target, rng, situation)
    // Hide: "You stop being hidden immediately after ... you make an attack roll, or you cast a spell with a Verbal component."
    if ('refused' in done || !situation?.hidden || !givesAway(state, verb, done.logged)) return done
    return { ...done, outcomes: [...(done.outcomes ?? []), { revealed: true }] }
  },

  startTurn(state, rng, { id, others }) {
    state.reactionSpent = false
    if (state.slots) state.slots.thisTurn = false
    state.stoodUp = false
    state.leapt = false
    // Help lasts "before the start of your next turn": the distraction this one gave ends as its turn starts.
    for (const other of others) {
      if (other.state.distracted?.by === id) other.state.distracted = null
      if (other.state.helped?.by === id) other.state.helped = null
    }
    featureTurn(state, id, others)
    const lines: Logged[] = [...gearRound(state), ...burnLights(state, 1)]
    const saved = deathSave(state, rng)
    if (saved) lines.push(saved)
    lines.push(...effectsTurn(state, id, others, rng))
    state.effects = state.effects.flatMap(effect => {
      if (effect.roundsLeft === null) return [effect]
      const roundsLeft = effect.roundsLeft - 1
      if (roundsLeft > 0) return [{ ...effect, roundsLeft }]
      lines.push(effect.casting ? castingDone(state, effect.casting) : { text: `is no longer under ${effect.name}.` })
      return []
    })
    fit(state)
    return lines
  },

  endTurn(state, rng, { id, others }) {
    return [...rageTurnEnd(state), ...effectsTurnEnd(state, id, others, rng)]
  },

  // A Game Master's token HUD sets the SRD's conditions (rules/combat/conditions.ts), and a degree of cover (rules/combat/cover.ts), as dnd5e's status effects.
  statuses: [
    ...SETTABLE.map(id => ({ id, label: CONDITIONS[id].name, icon: CONDITIONS[id].icon })),
    ...COVER_IDS.map(id => ({ id, label: COVER[id].name, icon: COVER[id].icon })),
  ],
  statusesOf: state => [...conditionsOf(state), ...(state.cover ? [state.cover] : [])],
  setStatus(state, id, on) {
    const said = isCover(id) ? setCover(state, id, on) : setCondition(state, id, on)
    return said ? [{ text: said }] : []
  },

  // Its conditions first, then what lasts on it.
  effects: state => [
    ...[...conditionsOf(state)].map((id): EffectView => ({
      name: id === 'exhaustion' ? `Exhaustion ${state.exhaustion}` : CONDITIONS[id].name, roundsLeft: null, concentration: false,
    })),
    ...state.effects.map(({ name, roundsLeft, concentration }): EffectView => ({ name, roundsLeft, concentration })),
  ],

  rests: RESTS,
  rest,
  restKind,
  restLeft,
  restTick,
  passTime,
  choicesOf,
  deciding,

  initiative: state => state.initiative,

  // "For a group of identical creatures, the GM makes a single roll, so each member of the group has the same Initiative."
  groupInitiative: true,

  // Hide: "You stop being hidden immediately after ... you make a sound louder than a whisper."
  heardAloud: true,

  areaSquares,

  // Surprise: one surprised as combat starts has Disadvantage on its Initiative roll; one Invisible, hidden among them, Advantage;
  // one Incapacitated, Disadvantage (rules/combat/conditions.ts); and as a Dexterity check, what any Dexterity check has (Poisoned, Hex). A Game
  // Master may use Initiative scores instead (config/settings.ts): 10 plus the modifier, 5 more with Advantage and 5 less with Disadvantage.
  rollInitiative(state, rng, surprised, settings, hidden = false) {
    const edge = {
      advantage: [...(hidden ? ['hidden'] : []), ...edgesOf(state, 'initiative', 'advantage')],
      disadvantage: [...(surprised ? ['surprised'] : []), ...edgesOf(state, 'initiative', 'disadvantage'), ...checkDisadvantages(state, 'Dexterity')],
    }
    const scores = setting(settings, SRD52_SETTING.initiativeScores)
    if (scores === 'everyone' || (scores === 'monsters' && state.monster)) {
      const lean = leaning(edge)
      const edged = lean === 'advantage' ? INITIATIVE_SCORE_EDGE : lean === 'disadvantage' ? -INITIATIVE_SCORE_EDGE : 0
      const score = INITIATIVE_SCORE_BASE + state.initiative + edged
      return { total: score, logged: { text: `takes its Initiative score${edgeText(edge)}: ${score}.` } }
    }
    const { total, roll } = test(state, 'Initiative', state.initiative, 0, rng, edge)
    const { dc: _dc, success: _success, ...shown } = roll
    const said = interruptRest(state)
    const stopped = said ? ` ${said[0]!.toUpperCase()}${said.slice(1)}.` : ''
    return { total, logged: { text: `rolls Initiative${edgeText(edge)}: ${total}.${stopped}`, rolls: [shown] } }
  },

  threatens: state => (statusOf(state) !== 'up' || incapacitated(state) || state.reactionSpent || state.busy?.still ? 0 : meleeReach(state)),

  reaction(state, trigger, other, selected) {
    if (!other.state || !actions.threatens(state)) return null
    // Disengaging, one leaves a reach freely; Ready taken, one coming into it draws an attack.
    if (trigger === 'leaves' && other.selected?.some(verb => verb.startsWith('disengage'))) return null
    // Shocking Grasp: no Opportunity Attacks until its next turn starts.
    if (trigger === 'leaves' && state.effects.some(effect => effect.noOpportunityAttacks)) return null
    if (trigger === 'enters' && !selected.includes('ready')) return null
    return trigger === 'leaves' ? 'Opportunity Attack' : 'Readied attack'
  },

  react(state, trigger, other, rng, selected, id) {
    if (!actions.reaction(state, trigger, other, selected)) return []
    return reactionAttack(state, other, rng, trigger === 'enters', id)
  },

  able: state => statusOf(state) === 'up' && !incapacitated(state),

  settle(all) {
    const said: { id: string; line: Logged }[] = []
    // Incapacitated, it can no longer concentrate.
    for (const { id, state } of all) {
      const held = state.effects.find(effect => effect.concentration)
      if (!held || !incapacitated(state)) continue
      state.effects = state.effects.filter(effect => effect !== held)
      said.push({ id, line: { text: `stops concentrating on ${held.name}.` } })
    }
    // A Rage ends at once in Heavy armor, or Incapacitated.
    for (const { id, state } of all) {
      const cut = rageCut(state)
      if (cut) said.push({ id, line: cut })
    }
    // What one's Concentration held on others ends as it stops concentrating, and Hex's mark with it.
    const holding = new Map(all.map(({ id, state }) => [id, new Set(state.effects.filter(effect => effect.concentration).map(effect => effect.name))]))
    for (const { id, state } of all) {
      const kept = state.effects.filter(effect => !effect.heldBy || holding.get(effect.heldBy)?.has(effect.name) !== false)
      if (kept.length !== state.effects.length) {
        state.effects = kept
        fit(state)
      }
      if (state.hexing && !holding.get(id)?.has('Hex')) state.hexing = null
    }
    return said
  },

  // Down, Prone, or asleep on a Long Rest.
  lying: state => statusOf(state) !== 'up' || state.prone || (state.resting?.kind === 'long' && !state.resting.watching),

  interactionCost: kind => (kind === 'interact' ? 'object' : 'action'),

  attempt(state, check, rng) {
    if (statusOf(state) !== 'up') return { refused: 'Down, it can do nothing.' }
    if (state.busy?.still) return { refused: `Busy ${doing(state.busy)}.` }
    if (!check) return { success: true, rolls: [] }
    const bonus = state.skills[check.skill] ?? state.mods[check.skill as Ability] ?? 0
    const done = abilityCheck(state, check.skill, bonus, check.dc, rng)
    return { success: done.success, rolls: [done.roll] }
  },

  // A Game Master calls for a check by an ability or a skill, as the SRD's ability checks are.
  checks: [...ABILITIES, ...SKILLS.map(skill => skill.name)],
  rollData: rollDataOf,

  apart(state, id) {
    if (state.grappled?.by !== id) return []
    state.grappled = null
    return [{ text: 'is no longer Grappled.' }]
  },

  status: statusOf,
  revive(state) {
    if (statusOf(state) === 'up') return []
    state.dead = false
    state.hp.value = 0
    heal(state, 1)
    return [{ text: 'is brought back with 1 Hit Point.' }]
  },
  bars: barsOf,
  settable: BY_HAND,
  setBar,
  give,
  gear: gearView,
  equip,
}
