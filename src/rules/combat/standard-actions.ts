/**
 * The SRD's standard actions beside Attack, Dash and Magic, in the Realms of the Fifth System system, as Active
 * mode plays them: a verb selected is what the character does this round, what it does to its
 * moving and to attacks on it lasting while it stays selected, its cost spent at the round's end.
 *
 * - Disengage: while selected, its steps draw no Opportunity Attacks.
 * - Dodge: while selected, attack rolls against it have Disadvantage, while it can move.
 * - Help, on another within 5 feet, until the helper's next turn starts: one at 0 Hit Points and not
 *   Stable it tries to stabilize (DC 10 Wisdom (Medicine)); an ally has Advantage on its next ability
 *   check; anyone else it distracts: the next attack roll on it by anyone else has Advantage.
 * - Hide, out of every foe's sight, however far, those hidden too (Heavily Obscured, in Darkness to it,
 *   or behind walls): a DC 15 Dexterity (Stealth) check, at Disadvantage in armor that says so; on a
 *   success it is hidden, so Invisible, its total the number to find it. An attack roll, casting a
 *   spell with a Verbal component, or speaking aloud gives it away.
 * - Search: a Wisdom (Perception) check, judged against each hidden foe it sees, at Disadvantage
 *   against one in Dim Light to it, which its Darkvision does not brighten: each whose number it
 *   reaches is found. One in Darkness to it cannot be found.
 * - Study, on a creature: an Intelligence check of the skill that knows its type (Arcana, History,
 *   Nature or Religion). What it calls to mind is the Game Master's to say: the check goes to them.
 * - Influence, on a creature, with the skill its taker chooses (Deception, Intimidation, Performance,
 *   Persuasion or Animal Handling), against 15 or its Intelligence score, whichever is higher, at
 *   Advantage if the creature is Friendly to it and at Disadvantage if Hostile. On a success it does as
 *   urged, which the Game Master says; on a failure it will not hear the same one urge it that way for
 *   24 hours of the table's game time.
 * - Ready: while selected, the first foe to come within its reach draws an attack, its Reaction.
 * - Grapple and Shove, Unarmed Strike's other options: the target makes a Strength or Dexterity
 *   saving throw, whichever is better, against 8 plus the Strength modifier and the Proficiency
 *   Bonus, on a target no more than one size larger. A grapple needs a hand free and gives the Grappled condition (Speed 0, and Disadvantage on
 *   attacks on anyone but the grappler) until it escapes (its Action: Athletics or Acrobatics against
 *   the DC) or the grappler is no longer beside it. A shove pushes it a square away, or knocks it
 *   Prone: it crawls, each square taking twice as long, until it stands up for half its Speed.
 * - Stand Up, for half its Speed (it wants that much movement left), and Drop Prone, for none: not
 *   actions, but its movement's.
 * - Nimble Escape (a goblin's) takes Disengage or Hide as a Bonus Action.
 *
 * Not played: the skill a Help assists (any ability check takes it), dragging one grappled, what
 * Influence urges in words, and Three-Quarters Cover for Hide, which does not read cover yet.
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import type { Side } from '@crit-fumble/core-engine/types/encounter'
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import type { Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { abilityCheck, checkTwoWays, NO_EDGE } from './checks.ts'
import { enemyOf } from './attacks.ts'
import { martialArtsNow, stealthHindered } from '../equipment/gear.ts'
import { speedZero } from './conditions.ts'
import { SIZES } from '../../config/sizes.ts'
import { standUpCost } from '../movement/movement.ts'
import { savingThrow, stabilize, statusOf } from './combat.ts'
import type { State } from '../../types/state.ts'
import { speedOf, walking } from '../movement/walking.ts'

const HIDE_DC = 15
const STABILIZE_DC = 10
const INFLUENCE_LEAST_DC = 15
/** Influence: "you must wait 24 hours ... before urging it in the same way again", in seconds of game time. */
const URGE_AGAIN_SECONDS = 24 * 3600
/** One verb, one key: Stand Up from Prone, for half one's Speed, or Drop Prone, for nothing. Neither is an action. */
const PRONE = 'prone'
/** The ways to urge a creature, the Influence Checks table's skills: deceiving, intimidating, amusing, persuading, or coaxing a beast. */
const URGINGS = ['Deception', 'Intimidation', 'Performance', 'Persuasion', 'Animal Handling']
const skillId = (skill: string): string => skill.toLowerCase().replaceAll(' ', '-')
/** The ability each urging skill is a check of, where a creature has no bonus of its own for it. */
const INFLUENCE_ABILITY: Readonly<Record<string, 'Charisma' | 'Wisdom'>> = {
  'Deception': 'Charisma', 'Intimidation': 'Charisma', 'Performance': 'Charisma', 'Persuasion': 'Charisma', 'Animal Handling': 'Wisdom',
}
const FRIENDLY = { advantage: ['Friendly'], disadvantage: [] }
const HOSTILE = { advantage: [], disadvantage: ['Hostile'] }

/** The skill that knows a creature of each type ("Areas of Knowledge"). */
const KNOWLEDGE: Readonly<Record<string, string>> = {
  Aberration: 'Arcana', Construct: 'Arcana', Elemental: 'Arcana', Fey: 'Arcana', Monstrosity: 'Arcana',
  Giant: 'History', Humanoid: 'History', Beast: 'Nature', Dragon: 'Nature', Ooze: 'Nature', Plant: 'Nature',
  Celestial: 'Religion', Fiend: 'Religion', Undead: 'Religion',
}

/** A skill's bonus: its own, or its ability's modifier. */
const bonusOf = (state: State, skill: string): number => state.skills[skill] ?? state.mods[INFLUENCE_ABILITY[skill] ?? 'Charisma']

/** Where a size stands among the SRD's, smallest first; Medium for one it does not know. */
function sizeIndex(size: string): number {
  const found = SIZES.indexOf(size as (typeof SIZES)[number])
  return found < 0 ? SIZES.indexOf('Medium') : found
}

/** Whether two sides are allies, and whether foes, as encounters.ts has them: the party and the hostile fight each other. */
const allied = (a: Side, b: Side | undefined): boolean => a === b && a !== 'neutral'
const foes = (a: Side, b: Side | undefined): boolean => (a === 'party' && b === 'hostile') || (a === 'hostile' && b === 'party')

/** Whether it has any Speed to stand up or drop Prone with: none while Grappled. */
const speedNow = (state: State): boolean => !speedZero(state) && speedOf(state) > 0

const self = (id: string, label: string, cost: string, extra: Partial<Verb> = {}): Verb =>
  ({ id, label, short: label, icon: ICON[id.replace(/-bonus$/, '')], cost, target: 'none', repeats: true, ...extra })
const other = (id: string, label: string, reach: number | null, extra: Partial<Verb> = {}): Verb =>
  ({ id, label, short: label, icon: ICON[id], cost: 'action', target: 'other', ...(reach === null ? {} : { reach }), repeats: false, ...extra })

/** Board Game Icons for each, by name, as a game draws them (PlayTable's kenney/board-game-icons). */
const ICON: Readonly<Record<string, string>> = {
  disengage: 'pawn_reverse', dodge: 'shield', help: 'pawn_table', hide: 'card_down', search: 'dice_question', ready: 'hourglass',
  study: 'cards_seek', influence: 'token_give', grapple: 'hand_cube', shove: 'arrow_right_curve', 'knock-prone': 'pawn_counterclockwise', escape: 'lock_open',
  [PRONE]: 'pawn_up',
}

/** The standard actions the character may take now. */
export function standardVerbs(state: State): Verb[] {
  const nimble = state.features.includes('Nimble Escape')
  const handFree = !state.hands.both && (!state.hands.main || !state.hands.off)
  return [
    // Disengage works for the rest of the turn it is taken in; Dodge and Ready to the start of the next.
    self('disengage', 'Disengage', 'action', { repeats: false, lasts: 'turn' }),
    self('dodge', 'Dodge', 'action', { repeats: false }),
    self('hide', 'Hide', 'action', { repeats: false }),
    self('search', 'Search', 'action', { repeats: false }),
    self('ready', 'Ready an Attack', 'action', { short: 'Ready', repeats: false }),
    ...(nimble ? [
      self('disengage-bonus', 'Disengage', 'bonus', { source: 'Nimble Escape', repeats: false, lasts: 'turn' }),
      self('hide-bonus', 'Hide', 'bonus', { source: 'Nimble Escape', repeats: false }),
    ] : []),
    ...(state.grappled ? [self('escape', 'Escape the Grapple', 'action', { short: 'Escape', repeats: false })] : []),
    state.prone
      ? self(PRONE, 'Stand Up', 'move', {
        short: 'Stand', icon: 'pawn_up', repeats: false, rises: true, ...(speedNow(state) ? {} : { unavailable: 'With a Speed of 0, it cannot stand.' }),
      })
      : self(PRONE, 'Drop Prone', 'move', {
        short: 'Drop', icon: 'pawn_flip', repeats: false, ...(speedNow(state) ? {} : { unavailable: 'With a Speed of 0, it cannot drop Prone.' }),
      }),
    other('help', 'Help', 1),
    other('study', 'Study', null),
    other('influence', 'Influence', null, { options: URGINGS.map(skill => ({ id: skillId(skill), label: skill })) }),
    other('grapple', 'Grapple', 1, { hostile: true, ...(handFree ? {} : { unavailable: 'A hand must be free to grapple.' }) }),
    other('shove', 'Shove Away', 1, { short: 'Shove', hostile: true }),
    other('knock-prone', 'Knock Prone', 1, { short: 'Trip', hostile: true }),
  ]
}

type Done = { logged: Logged[]; outcomes?: Outcome[] } | { refused: string }

/** What the game log says of one taking an action that works by being taken. */
const TAKES: Readonly<Record<string, string>> = {
  disengage: 'disengages: its movement draws no Opportunity Attacks this turn.',
  dodge: 'dodges: attacks on it have Disadvantage until its next turn.',
  ready: 'readies an attack on the first foe to come within reach.',
}

/** Takes a standard action, or null for a verb that is none. */
export function takeStandard(state: State, verb: string, target: Aimed<State> | null, rng: Rng, situation: Situation): Done | null {
  const [id = '', option] = verb.replace(/-bonus$/, '').split('/')
  const takes = TAKES[id]
  if (id === PRONE) return prone(state, situation)
  if (takes) return { logged: [{ text: takes }] }
  if (id === 'hide') return hide(state, rng, situation)
  if (id === 'search') return search(state, rng, situation)
  if (id === 'escape') return escape(state, rng)
  if (!target) return null
  if (id === 'help') return help(state, target, rng, situation)
  if (id === 'study') return study(state, target, rng)
  if (id === 'influence') return influence(state, target, rng, situation, URGINGS.find(skill => skillId(skill) === option))
  if (id === 'grapple' || id === 'shove' || id === 'knock-prone') return unarmed(state, id, target, rng, situation)
  return null
}

/**
 * Stands up, for half its Speed, rounded down (rules/movement/walking.ts charges it to the turn), if its turn's movement has that much left; or
 * drops Prone, for none.
 */
function prone(state: State, situation: Situation): Done {
  if (!state.prone) {
    state.prone = true
    return { logged: [{ text: 'drops Prone.' }] }
  }
  const total = walking.turnMovement(state, situation.selected, 'walk')
  if (situation.moved !== null && total !== null && total - situation.moved < standUpCost(speedOf(state))) {
    return { refused: 'Not enough movement left to stand: it takes half your Speed.' }
  }
  state.prone = false
  state.stoodUp = true
  return { logged: [{ text: 'stands up.' }] }
}

function hide(state: State, rng: Rng, situation: Situation): Done {
  if (situation.seen) return { refused: 'A foe can see you: get out of its sight to hide.' }
  const armor = stealthHindered(state) ? { advantage: [], disadvantage: ['armor'] } : NO_EDGE
  const check = abilityCheck(state, 'Stealth', state.skills.Stealth ?? state.mods.Dexterity, HIDE_DC, rng, armor)
  if (!check.success) return { logged: [{ text: 'tries to hide, and fails.', rolls: [check.roll] }] }
  return { logged: [{ text: 'hides.', rolls: [check.roll] }], outcomes: [{ hidden: check.total }] }
}

/**
 * Searches for those hiding that it sees: one in Dim Light to it is Lightly Obscured, so the check, relying on sight, has
 * Disadvantage against it alone; one in Darkness to it, or out of its line of sight, is not among them (Heavily Obscured, it
 * is as Blinded). Against some of each, one check is judged both ways.
 */
function search(state: State, rng: Rng, situation: Situation): Done {
  const bonus = state.skills.Perception ?? state.mods.Wisdom
  const dim = situation.hiding.filter(one => one.dimly)
  const mixed = dim.length > 0 && dim.length < situation.hiding.length
  let totalOf: (one: Situation['hiding'][number]) => number
  let roll: RollView
  let both = ''
  if (mixed) {
    const check = checkTwoWays(state, 'Perception', bonus, rng, 'Dim Light')
    ;[totalOf, roll, both] = [one => (one.dimly ? check.worse : check.plain), check.roll, ` (${check.plain}, or ${check.worse} into Dim Light)`]
  } else {
    const check = abilityCheck(state, 'Perception', bonus, 0, rng, dim.length ? { advantage: [], disadvantage: ['Dim Light'] } : NO_EDGE)
    const { dc: _dc, success: _success, ...shown } = check.roll
    ;[totalOf, roll] = [() => check.total, shown]
  }
  const found = situation.hiding.filter(one => totalOf(one) >= one.dc)
  const text = found.length ? `searches${both}, and finds ${found.map(one => one.name).join(' and ')}.` : `searches${both}, and finds nobody hidden.`
  return { logged: [{ text, rolls: [roll] }], outcomes: found.length ? [{ found: found.map(one => one.id) }] : [] }
}

function help(state: State, target: Aimed<State>, rng: Rng, situation: Situation): Done {
  const on = target.state
  if (!on) return { refused: `${target.name} cannot be helped.` }
  if (statusOf(on) === 'down' && !on.stable) {
    const check = abilityCheck(state, 'Medicine', state.skills.Medicine ?? state.mods.Wisdom, STABILIZE_DC, rng)
    if (check.success) stabilize(on)
    return { logged: [{ text: check.success ? `stabilizes ${target.name}.` : `tries to stabilize ${target.name}, and fails.`, rolls: [check.roll] }] }
  }
  if (allied(situation.side, target.side)) {
    on.helped = { by: situation.id }
    return { logged: [{ text: `helps ${target.name}: its next ability check has Advantage.` }] }
  }
  on.distracted = { by: situation.id }
  return { logged: [{ text: `distracts ${target.name}: the next attack on it by another has Advantage.` }] }
}

/** Study, on a creature: its check, by the skill that knows its kind; what it calls to mind is the Game Master's to say. */
function study(state: State, target: Aimed<State>, rng: Rng): Done {
  const on = target.state
  if (!on?.type) return { refused: `Nothing more is learned of ${target.name} by studying.` }
  const skill = KNOWLEDGE[on.type] ?? 'Arcana'
  const check = abilityCheck(state, skill, state.skills[skill] ?? state.mods.Intelligence, 0, rng)
  const { dc: _dc, success: _success, ...roll } = check.roll
  const forGm = `${target.name} is studied, ${skill} ${check.total}: what is called to mind of it is yours to say.`
  return { logged: [{ text: `studies ${target.name}.`, rolls: [roll] }], outcomes: [{ forGm }] }
}

/**
 * Influence by the skill its taker chose, the way it urges: what a success does, the creature's events decide, or with none
 * a Game Master (owner, 2026-11-27); a failure bars urging the creature that way again, not every way, for 24 hours of
 * the table's game time.
 */
function influence(state: State, target: Aimed<State>, rng: Rng, situation: Situation, skill: string | undefined): Done {
  const on = target.state
  if (!on?.type) return { refused: `${target.name} is no creature to urge.` }
  if (!skill) return { refused: 'Choose how you urge it: Deception, Intimidation, Performance, Persuasion or Animal Handling.' }
  const way = `${situation.id}/${skillId(skill)}`
  const now = situation.time ?? 0
  on.refused = on.refused.filter(each => typeof each === 'object' && each.until > now)
  if (on.refused.some(each => each.way === way)) return { refused: `${target.name} will not hear that from you again yet: try another way.` }
  const attitude = allied(situation.side, target.side) ? FRIENDLY : foes(situation.side, target.side) ? HOSTILE : NO_EDGE
  const check = abilityCheck(state, skill, bonusOf(state, skill), Math.max(INFLUENCE_LEAST_DC, on.intelligence), rng, attitude)
  const how = skill.toLowerCase()
  const urged: Outcome[] = target.id ? [{ influenced: { id: target.id, name: target.name, way: skill, success: check.success, total: check.total } }] : []
  if (!check.success) {
    on.refused.push({ way, until: now + URGE_AGAIN_SECONDS })
    return { logged: [{ text: `urges ${target.name} with ${how}, and it will not have it.`, rolls: [check.roll] }], outcomes: urged }
  }
  return { logged: [{ text: `urges ${target.name} with ${how}, and it works.`, rolls: [check.roll] }], outcomes: urged }
}

/** Grapple, Shove Away and Knock Prone: the target's better of a Strength and a Dexterity saving throw against the DC. */
function unarmed(state: State, id: string, target: Aimed<State>, rng: Rng, situation: Situation): Done {
  const on = target.state
  if (!on) return { refused: `${target.name} cannot be ${id === 'grapple' ? 'grappled' : 'shoved'}.` }
  if (id === 'grapple' && (state.hands.both || (state.hands.main && state.hands.off))) return { refused: 'A hand must be free to grapple.' }
  if (sizeIndex(on.size) > sizeIndex(state.size) + 1) return { refused: `${target.name} is too big: no more than one size larger.` }
  // Martial Arts: its Dexterity modifier instead of its Strength for the DC.
  const dc = 8 + (martialArtsNow(state) ? Math.max(state.strength, state.dexterity) : state.strength) + state.proficiencyBonus
  // Forcing an enemy's saving throw keeps a Rage going.
  if (state.rage && enemyOf(situation, target)) state.rage.kept = true
  const ability = on.saves.Strength >= on.saves.Dexterity ? 'Strength' : 'Dexterity'
  const save = savingThrow(on, ability, dc, rng)
  const doing = id === 'grapple' ? 'grapple' : id === 'shove' ? 'shove away' : 'knock Prone'
  if (save.success) return { logged: [{ text: `tries to ${doing} ${target.name}, who slips free.`, rolls: save.rolls }] }
  if (id === 'grapple') {
    on.grappled = { by: situation.id, dc }
    return { logged: [{ text: `grapples ${target.name}.`, rolls: save.rolls }] }
  }
  if (id === 'knock-prone') {
    on.prone = true
    return { logged: [{ text: `knocks ${target.name} Prone.`, rolls: save.rolls }] }
  }
  return { logged: [{ text: `shoves ${target.name} away.`, rolls: save.rolls }], outcomes: [{ pushed: 1 }] }
}

function escape(state: State, rng: Rng): Done {
  const held = state.grappled
  if (!held) return { refused: 'Nothing holds you.' }
  const skill = (state.skills.Athletics ?? state.mods.Strength) >= (state.skills.Acrobatics ?? state.mods.Dexterity) ? 'Athletics' : 'Acrobatics'
  // Powerful Build: Advantage on checks to end the Grappled condition.
  const build = state.features.includes('Powerful Build') ? { advantage: ['Powerful Build'], disadvantage: [] } : NO_EDGE
  const check = abilityCheck(state, skill, state.skills[skill] ?? 0, held.dc, rng, build)
  if (check.success) state.grappled = null
  return { logged: [{ text: check.success ? 'escapes the grapple.' : 'struggles, and is still held.', rolls: [check.roll] }] }
}


