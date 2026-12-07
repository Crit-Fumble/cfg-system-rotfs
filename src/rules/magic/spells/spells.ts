/**
 * The Magic action's spells in the Realms of the Fifth System system: every cantrip and level-1 spell a character
 * may have from its class, each as config/spell-effects.ts shapes it. A spell of level 1 or more spends a spell
 * slot, one a turn; a spell needing Concentration ends the one its caster held, and one it lays on
 * another ends as soon as the caster's does (rules/combat/actions.ts `settle`).
 *
 * - An attack: a spell attack roll (with Innate Sorcery, at Advantage), its damage of the type given or
 *   chosen (the verb's options), and its rider.
 * - A saving throw: on a failure its damage, or half where the spell says, and its rider; a spell that
 *   names a creature type does nothing to another. Its DC is the caster's, 1 higher with Innate Sorcery;
 *   Dodging, a Dexterity one is made at Advantage.
 * - An area: each creature in it (the engine finds them, `Situation.inArea`, on the squares the system
 *   lays, rules/movement/areas.ts) makes the save against its damage, rolled once for all; Ice Knife's attack comes
 *   first; Thunderwave pushes 10 feet.
 * - Magic Missile's darts, all at one creature; healing; Temporary Hit Points; Spare the Dying.
 * - What lasts on the caster or another: Bless, Guidance, Shield of Faith, Mage Armor, Heroism,
 *   Divine Favor, Shillelagh, Resistance, Protection from Evil and Good, Longstrider, Expeditious
 *   Retreat (which takes the Dash on casting, rules/movement/walking.ts).
 * - The smites, cast right after a weapon hit this turn on the one hit; Hex, an ability chosen; True
 *   Strike, an attack with the weapon in hand by the spellcasting ability; Produce Flame, a flame hurled
 *   by a Magic action while it lasts.
 * - The rest (illusions, senses, familiars, Command's word) are cast and logged, and their text goes to
 *   the Game Master to resolve. Reactions (Shield, Hellish Rebuke, Feather Fall) are not offered yet.
 * - A spell cast over a minute or more takes its caster's Action each turn until it is done, holding
 *   its Concentration; its slot is spent as it is done, and none if its Concentration breaks first.
 * - What lasts to the end of a turn, and the saving throws repeated at the end of one's turns (Hideous
 *   Laughter, Sleep's second), are seen to as each turn ends (`effectsTurnEnd`).
 *
 * A harmful cantrip is cast again each round while it stays selected, as an attack is; any other spell once.
 */
import type { Verb } from '@crit-fumble/core-engine/types/actions'
import { listed } from '@crit-fumble/core-engine/utils/text'
import type { Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import type { Cast, SpellEffect } from '../../../types/magic.ts'
import type { Effect, State } from '../../../types/state.ts'
import { FEATURE_SPELLS, raging } from '../../character/features.ts'
import { armorStopsSpells } from '../../equipment/gear.ts'
import { interruptRest } from '../../character/rests.ts'
import { ABILITIES } from '../../../config/abilities.ts'
import type { SpellData } from '../../../types/sources.ts'
import { SPELL_EFFECTS } from '../../../config/spell-effects.ts'
import { FEET_PER_SQUARE } from '../../movement/movement.ts'
import { carryOut, spellAttack } from './carry-out.ts'
import { castId, costOf, needsSight, roundsOf, spellNamed, squaresOf } from './entries.ts'

const SPELL_ICON = 'book_open'
const HURL_FLAME = 'hurl-flame'
const FLAME_SQUARES = 12

/** Whether a smite may be cast now: right after a hit this turn, with a Melee weapon or an Unarmed Strike where it says so. */
const smites = (state: State, effect: Extract<SpellEffect, { kind: 'smite' }>): boolean => Boolean(state.lastHit && (!effect.melee || state.lastHit.melee))

/** Whether a verb casts a spell with a Verbal component, which gives away one hidden. */
export const verbal = (state: State, verb: string): boolean => {
  const id = verb.split('/')[0]!
  return Boolean(spellNamed(FEATURE_SPELLS[id] ?? state.spells.find(spell => castId(spell) === id) ?? '')?.components.includes('V'))
}

/** What a spell is taken on, as a verb: nothing, another, or another or itself. */
function targetOf(effect: SpellEffect, range: string): Verb['target'] {
  if (effect.kind === 'temp' || effect.kind === 'flame' || (effect.kind === 'lasting' && effect.on === 'self')) return 'none'
  if (effect.kind === 'heal' || effect.kind === 'lasting') return 'any'
  if (effect.kind === 'gm') return /^Self$/i.test(range) ? 'none' : 'any'
  return 'other'
}

/** Every spell it can cast now, as verbs, with Produce Flame's hurl while the flame lasts. */
export function spellVerbs(state: State): Verb[] {
  const verbs = state.spells.flatMap(name => spellVerb(state, name) ?? [])
  if (state.effects.some(effect => effect.name === 'Produce Flame')) {
    verbs.push({
      id: HURL_FLAME, label: 'Hurl the flame', short: 'Hurl', icon: 'fire', cost: 'action', target: 'other', reach: FLAME_SQUARES, repeats: true, hostile: true,
      source: 'Produce Flame',
    })
  }
  return verbs
}

/** A spell it can cast, as a verb. */
function spellVerb(state: State, name: string): Verb | null {
  const spell = spellNamed(name)
  const effect = SPELL_EFFECTS[name]
  const cost = spell ? costOf(spell.castingTime) : null
  if (!spell || !effect || !cost) return null
  const cantrip = spell.level === 0
  const harmful = ['attack', 'save', 'area', 'missiles', 'smite', 'hex', 'weapon'].includes(effect.kind)
  const target = targetOf(effect, spell.range)
  const reach = effect.kind === 'area' && effect.area.from === 'self' ? effect.area.feet / FEET_PER_SQUARE : squaresOf(spell.range)
  const options = effect.kind === 'attack' && effect.choose ? effect.choose.map(type => ({ id: type.toLowerCase(), label: type }))
    : effect.kind === 'hex' ? ABILITIES.map(ability => ({ id: ability.toLowerCase(), label: ability })) : undefined
  const why = raging(state) ? 'Raging, it cannot cast spells.' : armorStopsSpells(state)
    ?? (!cantrip && (!state.slots || state.slots.spent >= state.slots.most) ? `No level ${state.slots?.level ?? 1} spell slots left.`
      : !cantrip && state.slots?.thisTurn ? 'A spell slot is spent this turn already: one a turn.'
        : effect.kind === 'smite' && !smites(state, effect)
          ? `Cast it right after hitting with a ${effect.melee ? 'Melee weapon or an Unarmed Strike' : 'weapon'} this turn.`
          : null)
  return {
    id: castId(name), label: `Cast ${name}`, short: effect.short, icon: SPELL_ICON, cost, target,
    ...(target !== 'none' && reach !== undefined ? { reach } : {}), repeats: harmful && cantrip, source: 'Spellcasting',
    ...(harmful ? { hostile: true } : {}), ...(options ? { options } : {}), ...(why ? { unavailable: why } : {}),
    ...(effect.kind === 'area' ? { area: effect.area } : {}), ...(effect.targets ? { targets: effect.targets } : {}),
  }
}

/** Casts a spell it has, by its verb, on its target or itself, and on those in its area. */
export function cast(state: State, verb: string, target: Aimed<State> | null, rng: Rng, situation: Situation): Cast {
  const [id = '', option] = verb.split('/')
  if (id === HURL_FLAME) {
    return target?.state
      ? { logged: [spellAttack(state, 'Produce Flame', { dice: '1d8', type: 'Fire' }, target, rng, situation)] }
      : { refused: 'Hurl it at a creature.' }
  }
  const name = state.spells.find(each => castId(each) === id)!
  const spell = spellNamed(name)!
  const effect = SPELL_EFFECTS[name]!
  const on = target?.state ?? (target ? null : state)
  if (!on) return { refused: `${name} cannot change ${target?.name ?? 'that'}.` }
  if (effect.kind === 'smite' && (!smites(state, effect) || target?.id !== state.lastHit?.id)) return { refused: 'A smite falls on the one just hit.' }
  // A spell on "a creature you can see" cannot be cast on one unseen: in Darkness or Invisible to it, or hidden from its side.
  const unseen = target && (target.unseen || (target.hidden && target.side !== situation.side))
  if (unseen && needsSight(spell)) return { refused: `${name} needs a creature you can see, and you cannot see ${target.name}.` }
  if (effect.kind === 'lasting' && effect.effect.baseAc && on.worn) return { refused: `${name} is for one wearing no armor.` }
  const lines: Logged[] = []
  if (roundsOf(spell.castingTime)) return castLong(state, name, spell, effect, target)
  if (spell.concentration) {
    const ended = state.effects.find(each => each.concentration)
    if (ended) {
      state.effects = state.effects.filter(each => each !== ended)
      lines.push({ text: `stops concentrating on ${ended.name}.` })
    }
  }
  const slot = spell.level > 0 && state.slots ? spendSlot(state) : ''
  const named = { ...(target?.id ? { id: target.id } : {}), name: target?.name ?? 'itself', state: on }
  const done = carryOut(state, name, spell, effect, named, target, option, rng, situation)
  if ('refused' in done) return done
  if (effect.targets) onOthers(state, name, spell, effect, done, option, rng, situation)
  // One it concentrates on, on another or on nothing it keeps, it holds as an effect of its own.
  if (spell.concentration && !state.effects.some(each => each.name === name)) {
    state.effects.push({ name, roundsLeft: roundsOf(spell.duration), concentration: true, speedBonus: 0, grants: [] })
  }
  const [first, ...more] = done.logged
  const casts = first ? [{ ...first, text: first.text.replace(/\.(\s|$)/, `${slot}.$1`) }, ...more] : []
  return { logged: [...lines, ...casts], ...(done.outcomes?.length ? { outcomes: done.outcomes } : {}) }
}

/**
 * Starts casting a spell of a minute or more (Longer Casting Times): its Action each turn until it is done, holding its
 * Concentration, which broken, the spell fails and no slot is spent. Its slot is spent as it is done (`castingDone`). What
 * it does goes to the Game Master as it starts, as for any spell the engine leaves to them.
 */
function castLong(state: State, name: string, spell: SpellData, effect: SpellEffect, target: Aimed<State> | null): Cast {
  const rounds = roundsOf(spell.castingTime)!
  const ended = state.effects.find(each => each.concentration)
  state.effects = [
    ...state.effects.filter(each => each !== ended),
    { name: `casting ${name}`, roundsLeft: rounds, concentration: true, speedBonus: 0, grants: [], casting: { spell: name, slot: spell.level > 0 } },
  ]
  const at = target ? ` on ${target.name}` : ''
  const starts = { text: `starts casting ${name}${at}, which takes ${spell.castingTime}.` }
  const logged = [...(ended ? [{ text: `stops concentrating on ${ended.name}.` }] : []), starts]
  return effect.kind === 'gm' ? { logged, outcomes: [{ forGm: `${name}${at}, cast over ${spell.castingTime}: ${spell.text.join(' ')}` }] } : { logged }
}

/** A spell of a minute or more is cast at last: its slot spent, if it has one left. */
export function castingDone(state: State, casting: NonNullable<Effect['casting']>): Logged {
  if (!casting.slot || !state.slots) return { text: `finishes casting ${casting.spell}.` }
  if (state.slots.spent >= state.slots.most) return { text: `has no spell slot left, and ${casting.spell} fails.` }
  state.slots.spent += 1
  return { text: `finishes casting ${casting.spell}, a level ${state.slots.level} spell slot spent (${state.slots.most - state.slots.spent} left).` }
}

/**
 * A spell for several ("up to three creatures"), on its caster's other targets in range too (`Situation.also`), those it can
 * see where the spell says so: what lasts is told in one line, on them all, and each one's saving throw a line of its own.
 */
function onOthers(state: State, name: string, spell: SpellData, effect: SpellEffect, done: { logged: Logged[]; outcomes?: Outcome[] },
  option: string | undefined, rng: Rng, situation: Situation): void {
  const others = ((situation.also ?? []) as readonly Aimed<State>[])
    .filter(each => each.state && !(needsSight(spell) && (each.unseen || (each.hidden && each.side !== situation.side))))
  const names: string[] = []
  for (const each of others) {
    const named = { ...(each.id ? { id: each.id } : {}), name: each.name, state: each.state! }
    const also = carryOut(state, name, spell, effect, named, each, option, rng, situation)
    if ('refused' in also) continue
    names.push(each.name)
    if (effect.kind !== 'lasting') done.logged.push(...also.logged.map(line => ({ ...line, text: line.text.replace(/^casts [^,:]+ on /, '') })))
    if (also.outcomes?.length) done.outcomes = [...(done.outcomes ?? []), ...also.outcomes]
  }
  const first = done.logged[0]
  if (effect.kind === 'lasting' && first && names.length) first.text = first.text.replace(/ on (.+)\.$/, (_, one: string) => ` on ${listed([one, ...names])}.`)
}

/** Spends a spell slot: in words, ", a level 1 spell slot spent (1 left)". */
function spendSlot(state: State): string {
  const slots = state.slots!
  slots.spent += 1
  slots.thisTurn = true
  // Casting a spell other than a cantrip interrupts a rest.
  const said = interruptRest(state)
  const stopped = said ? `; ${said}` : ''
  return `, a level ${slots.level} spell slot spent (${slots.most - slots.spent} left)${stopped}`
}
