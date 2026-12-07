/**
 * The Magic action's spells in the Realms of the Fifth System system: every cantrip and level-1 spell a character
 * may have from its class, each as spell-effects.ts shapes it. A spell of level 1 or more spends a spell
 * slot, one a turn; a spell needing Concentration ends the one its caster held, and one it lays on
 * another ends as soon as the caster's does (actions.ts `settle`).
 *
 * - An attack: a spell attack roll (with Innate Sorcery, at Advantage), its damage of the type given or
 *   chosen (the verb's options), and its rider.
 * - A saving throw: on a failure its damage, or half where the spell says, and its rider; a spell that
 *   names a creature type does nothing to another. Its DC is the caster's, 1 higher with Innate Sorcery;
 *   Dodging, a Dexterity one is made at Advantage.
 * - An area: each creature in it (the engine finds them, `Situation.inArea`, on the squares the system
 *   lays, areas.ts) makes the save against its damage, rolled once for all; Ice Knife's attack comes
 *   first; Thunderwave pushes 10 feet.
 * - Magic Missile's darts, all at one creature; healing; Temporary Hit Points; Spare the Dying.
 * - What lasts on the caster or another: Bless, Guidance, Shield of Faith, Mage Armor, Heroism,
 *   Divine Favor, Shillelagh, Resistance, Protection from Evil and Good, Longstrider, Expeditious
 *   Retreat (which takes the Dash on casting, walking.ts).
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
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import { OPEN } from '@crit-fumble/core-engine/utils/cover'
import type { Cover } from '@crit-fumble/core-engine/types/cover'
import { listed } from '@crit-fumble/core-engine/utils/text'
import type { Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import { dodges, edgeOf, spendEdges, strikeWith } from '../../combat/attacks.ts'
import { giantBoon } from '../../character/species.ts'
import type { Edge, Taken } from '../../../types/combat.ts'
import type { Rider, SpellEffect } from '../../../types/magic.ts'
import type { Effect, State } from '../../../types/state.ts'
import { NO_EDGE, signed } from '../../combat/checks.ts'
import { attackWith, followed, heal, saveAgain, savingThrow, stabilize, statusOf, takeDamage } from '../../combat/combat.ts'
import { coverBonus, coverOf } from '../../combat/cover.ts'
import { SPELLS } from '../../../config/compendium.ts'
import { empowered, FEATURE_SPELLS, raging } from '../../character/features.ts'
import { armorStopsSpells, attackIn, fit } from '../../equipment/gear.ts'
import { interruptRest } from '../../character/rests.ts'
import { ABILITIES } from '../../../config/abilities.ts'
import type { Ability, SpellData } from '../../../types/sources.ts'
import { SPELL_EFFECTS } from '../../../config/spell-effects.ts'

const ROUNDS_PER_MINUTE = 10
const FEET_PER_SQUARE = 5
const TOUCH_SQUARES = 1
const SPELL_ICON = 'book_open'
const HURL_FLAME = 'hurl-flame'
const FLAME_SQUARES = 12

export const PLAYED_SPELLS: ReadonlySet<string> = new Set(Object.keys(SPELL_EFFECTS))

const spellNamed = (name: string): SpellData | undefined => SPELLS.find(spell => spell.name === name)
export const castId = (name: string): string => `cast:${name.toLowerCase().replaceAll(/[’' ]/g, '-')}`

/** An SRD duration in rounds: a minute is 10, an hour 600; null for one that does not run out by time. */
export function roundsOf(duration: string): number | null {
  const measured = /^(?:Up to )?(\d+) (round|minute|hour|day)s?$/i.exec(duration.trim())
  if (!measured) return /^Instantaneous$/i.test(duration.trim()) ? 0 : null
  const per = { round: 1, minute: ROUNDS_PER_MINUTE, hour: 60 * ROUNDS_PER_MINUTE, day: 24 * 60 * ROUNDS_PER_MINUTE }[measured[2]!.toLowerCase() as 'minute']
  return Number(measured[1]) * per
}

/** The cost a casting time takes: an Action, or a Bonus Action; one of a minute or more, its Action each turn (`castLong`); none for a Reaction. */
const costOf = (castingTime: string): string | null => (/^Bonus Action/.test(castingTime) ? 'bonus' : /^Reaction/.test(castingTime) ? null : 'action')

/** A spell's range in squares: 1 for Touch, its feet for one at a distance, none for Self. */
const squaresOf = (range: string): number | undefined =>
  /^Touch$/i.test(range) ? TOUCH_SQUARES : /^(\d+) feet$/i.exec(range) ? Number(/^(\d+)/.exec(range)![1]) / FEET_PER_SQUARE : undefined

/** Whether its Innate Sorcery is unleashed. */
const sorcerous = (state: State): boolean => state.effects.some(effect => effect.name === 'Innate Sorcery')

/** Whether a smite may be cast now: right after a hit this turn, with a Melee weapon or an Unarmed Strike where it says so. */
const smites = (state: State, effect: Extract<SpellEffect, { kind: 'smite' }>): boolean => Boolean(state.lastHit && (!effect.melee || state.lastHit.melee))

/** Whether a spell is cast on a creature its caster sees ("one creature you can see within range", "a Humanoid you can see"). */
const needsSight = (spell: SpellData): boolean => /\b(?:creatures?|Humanoids?|Beasts?|targets?)\b[^.]{0,40}\byou can see\b/i.test(spell.text.join(' '))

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

type Cast = { logged: Logged[]; outcomes?: Outcome[] } | { refused: string }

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

/** Carries a spell's shape out. */
function carryOut(
  state: State, name: string, spell: SpellData, effect: SpellEffect, named: { id?: string; name: string; state: State }, target: Aimed<State> | null,
  option: string | undefined, rng: Rng, situation: Situation,
): Cast {
  const casting = state.casting ?? { attack: 0, dc: 10, mod: 0 }
  const dc = casting.dc + (sorcerous(state) ? 1 : 0)
  const on = named.state
  const rounds = roundsOf(spell.duration)
  const by = situation.id
  const lasting = (extra: Partial<Effect>): Effect => ({
    name, roundsLeft: rounds, concentration: spell.concentration && on === state, speedBonus: 0, grants: [],
    ...(spell.concentration && on !== state ? { heldBy: by } : {}), ...extra,
  })
  // Dodge: Advantage on Dexterity saves, unless Incapacitated or its Speed is 0.
  const dodging = (aimed: Aimed<State> | null): Edge =>
    (aimed?.state && dodges(aimed.state, aimed.selected ?? []) ? { advantage: ['Dodging'], disadvantage: [] } : NO_EDGE)
  switch (effect.kind) {
    case 'attack': {
      if (!target?.state) return { refused: `${name} wants a creature to hit.` }
      const type = effect.choose?.find(each => each.toLowerCase() === option) ?? effect.type
      const line = spellAttack(state, name, { dice: effect.dice, type, ...(effect.melee ? { melee: true } : {}) }, target, rng, situation)
      if (line.rolls?.[0]?.success && effect.rider) ride(effect.rider, named.state, by, name, target.id)
      return { logged: [line] }
    }
    case 'save': {
      if (effect.only && !effect.only.includes(on.type ?? 'Humanoid')) return { logged: [{ text: `casts ${name} on ${named.name}, which it cannot touch.` }] }
      const covered = { ...named, ...(target?.cover === undefined ? {} : { cover: target.cover }) }
      const line = saveAgainst(name, effect, covered, dc, rng, by, effect.ability === 'Dexterity' ? dodging(target) : NO_EDGE)
      return effect.gm ? { logged: [line], outcomes: [{ forGm: `${name} on ${named.name}: ${line.text}` }] } : { logged: [line] }
    }
    case 'area': {
      const inArea = (situation.inArea ?? []) as readonly Aimed<State>[]
      const caught = [
        ...(effect.area.from === 'target' && target?.state ? [target] : []),
        ...inArea.filter(each => each.id !== target?.id || effect.area.from === 'self'),
      ]
      // Its damage is rolled once, for all it catches.
      const rolled = effect.dice && caught.length ? rollKnown(effect.dice, rng) : undefined
      const cast = `casts ${name}${caught.length ? '' : ', catching nobody'}.`
      const lines: Logged[] = [{ text: cast, ...(rolled ? { rolls: [{ label: `${name} damage`, ...rolled }] } : {}) }]
      const outcomes: Outcome[] = []
      if (effect.attack && target?.state) lines.push(spellAttack(state, name, effect.attack, target, rng, situation))
      for (const each of caught) {
        if (!each.state || statusOf(each.state) === 'dead') continue
        // "Each creature of your choice": its allies are spared.
        if (effect.choice && each.side && each.side === situation.side && situation.side !== 'neutral') continue
        // An area extends in straight lines from its point of origin: Total Cover from it keeps one out. Its target, where it is from, has none.
        const cover = each === target ? OPEN : (each.cover ?? OPEN)
        if (coverOf({ state: each.state, cover }) === 'total-cover') continue
        const caughtNamed = { ...(each.id ? { id: each.id } : {}), name: each.name, state: each.state, cover }
        const line = saveAgainst(name, effect, caughtNamed, dc, rng, by, effect.ability === 'Dexterity' ? dodging(each) : NO_EDGE, rolled)
        lines.push({ ...line, text: line.text.replace(/^casts [^,]+ on /, '') })
        const failed = !line.rolls?.find(roll => roll.label.endsWith('save'))?.success
        if (effect.push && each.id && failed) outcomes.push({ pushed: effect.push / FEET_PER_SQUARE, id: each.id })
      }
      return { logged: lines, outcomes }
    }
    case 'missiles': {
      const rolled = rollKnown(Array.from({ length: effect.count }, () => `(${effect.dice})`).join('+'), rng)
      const took = takeDamage(on, [{ amount: rolled.total, type: effect.type }], rng)
      const text = [`casts ${name} on ${named.name}: ${effect.count} darts, ${took.taken} ${effect.type} damage.`, ...followed(named.name, took)].join(' ')
      return { logged: [{ text, rolls: [{ label: `${name} damage`, ...rolled, total: took.taken }, ...took.rolls] }] }
    }
    case 'heal': {
      const rolled = rollKnown(`${effect.dice}${signed(casting.mod)}`, rng)
      const regained = heal(on, Math.max(0, rolled.total))
      const text = `casts ${name} on ${on === state ? 'itself' : named.name}, who regains ${regained} Hit Points.`
      return { logged: [{ text, rolls: [{ label: `${name} healing`, ...rolled }] }] }
    }
    case 'stabilize': {
      if (statusOf(on) !== 'down' || on.stable) return { refused: `${named.name} is not dying.` }
      stabilize(on)
      return { logged: [{ text: `casts ${name} on ${named.name}, who is Stable.` }] }
    }
    case 'temp': {
      const rolled = rollKnown(effect.formula, rng)
      state.tempHp = Math.max(state.tempHp ?? 0, rolled.total)
      return { logged: [{ text: `casts ${name}, gaining ${rolled.total} Temporary Hit Points.`, rolls: [{ label: name, ...rolled }] }] }
    }
    case 'lasting': {
      const extra = effect.effect.heroism ? { ...effect.effect, tempEachTurn: casting.mod } : effect.effect
      on.effects = [...on.effects.filter(each => each.name !== name || (each.concentration && on !== state)), lasting(extra)]
      fit(on)
      return { logged: [{ text: `casts ${name}${on === state ? '' : ` on ${named.name}`}.` }] }
    }
    case 'smite': {
      const said: string[] = []
      const rolls: RollView[] = []
      if (effect.dice && effect.type) {
        const dice = effect.more && effect.more.types.includes(on.type ?? '') ? `${effect.dice}+${effect.more.dice}` : effect.dice
        // Damage of the attack's, rolled twice on its Critical Hit.
        const rolled = rollKnown(dice, rng, { critical: state.lastHit?.critical === true })
        const took = takeDamage(on, [{ amount: rolled.total, type: effect.type }], rng)
        rolls.push({ label: `${name} damage`, ...rolled, total: took.taken }, ...took.rolls)
        said.push(`${took.taken} ${effect.type} damage more${took.after.length ? `, and ${named.name} ${took.after.join(', and ')}` : ''}`)
      }
      if (effect.burn) on.effects.push(lasting({ burn: { dice: effect.burn.dice, type: effect.burn.type, save: { ability: 'Constitution', dc } } }))
      if (effect.ensnare) {
        const large = ['Large', 'Huge', 'Gargantuan'].includes(on.size) ? { advantage: ['Large'], disadvantage: [] } : NO_EDGE
        const saved = savingThrow(on, 'Strength', dc, rng, large, 'restrained')
        rolls.push(...saved.rolls)
        if (saved.success) said.push(`${named.name} tears free of the vines`)
        else {
          on.effects.push(lasting({ conditions: ['restrained'], burn: { dice: '1d6', type: 'Piercing' }, heldBy: by }))
          said.push(`${named.name} is Restrained by vines`)
        }
      }
      state.lastHit = null
      return { logged: [{ text: `casts ${name} on ${named.name}: ${said.join('; ')}.`, rolls }] }
    }
    case 'hex': {
      const ability = ABILITIES.find(each => each.toLowerCase() === option)
      if (!ability || !named.id) return { refused: 'Choose the ability the curse hinders.' }
      on.effects.push(lasting({ hexedAbility: ability, heldBy: by }))
      state.hexing = named.id
      return { logged: [{ text: `casts ${name} on ${named.name}, hindering its ${ability} checks.` }] }
    }
    case 'weapon': {
      const made = target?.state ? attackIn(state, 'main', target.squares ?? 1) : null
      if (!made || !made.attack.weapon || !target?.state) return { refused: 'True Strike wants a weapon in hand and a creature it reaches.' }
      const delta = casting.mod - made.attack.weapon.mod
      const attack = {
        ...made.attack, bonus: made.attack.bonus + delta,
        damage: made.attack.damage.map((part, index) => (index === 0 ? { ...part, flat: part.flat + delta } : part)),
      }
      const struck = strikeWith(state, { ...made, attack }, target, rng, situation)
      return { logged: [{ text: `casts ${name}.` }, ...struck.logged], outcomes: struck.outcomes }
    }
    case 'flame': {
      state.effects = [...state.effects.filter(each => each.name !== name), lasting({})]
      return { logged: [{ text: `casts ${name}: a flame in its hand, ready to hurl.` }] }
    }
    case 'gm': {
      const at = target && on !== state ? ` on ${named.name}` : ''
      return { logged: [{ text: `casts ${name}${at}.` }], outcomes: [{ forGm: `${name}${at}: ${spell.text.join(' ')}` }] }
    }
  }
}

/** A spell attack roll and its damage (with Innate Sorcery, at Advantage); a Help's or a Guiding Bolt's edge, used, is gone. */
function spellAttack(
  state: State, name: string, hit: { dice: string; type: string; melee?: boolean }, target: Aimed<State>, rng: Rng, situation: Situation,
): Logged {
  const on = target.state!
  const edge = edgeOf(state, situation, target, target.squares ?? 1, null, !hit.melee)
  if (sorcerous(state)) edge.advantage.push('Innate Sorcery')
  spendEdges(state, on, edge)
  // Hunter's Mark and Hex add their dice to any attack roll that hits.
  const plain = { id: name, name, bonus: state.casting?.attack ?? 0, damage: [{ dice: hit.dice, flat: 0, type: hit.type }] }
  const { attack } = empowered(state, plain, target, edge)
  const line = attackWith(attack, state, { name: target.name, state: on, cover: coverBonus(coverOf(target)) }, target.squares ?? 1, rng, edge)
  // Giant Ancestry's boon, on an attack roll's hit that dealt damage.
  const dealt = line.rolls?.[0]?.success === true && (line.rolls?.[1]?.total ?? 0) > 0 && statusOf(on) !== 'dead'
  const hurt = (amount: number, type: string) => takeDamage(on, [{ amount, type }], rng)
  const boon = dealt ? giantBoon(state, { name: target.name, state: on }, situation.id, rng, hurt) : null
  return boon ? { text: `${line.text} ${boon.text}`, rolls: [...(line.rolls ?? []), ...boon.rolls] } : line
}

type Saved = { ability: Ability; dice?: string; type?: string; half?: true; rider?: Rider; ignoresCover?: true }

/**
 * A saving throw against a spell: its damage, all or half (rolled here, or once for all an area catches), and its rider on a
 * failure. A Dexterity one takes what the target's cover from the spell adds (cover.ts), unless the spell says it gains none.
 */
function saveAgainst(
  name: string, effect: Saved, named: { id?: string; name: string; state: State; cover?: Cover }, dc: number, rng: Rng, by: string, edge: Edge,
  rolledOnce?: { formula: string; faces: number[]; total: number },
): Logged {
  const on = named.state
  const covered = effect.ability === 'Dexterity' && !effect.ignoresCover ? coverBonus(coverOf(named)) : null
  const against = effect.rider && 'conditions' in effect.rider ? effect.rider.conditions[0] : undefined
  // Those that do not sleep (an Elf's Trance, one immune to Exhaustion) succeed on Sleep's save.
  const wakeful = effect.rider && 'sleeps' in effect.rider && (on.features.includes('Trance') || on.conditionImmunities?.includes('Exhaustion'))
  const saved = wakeful ? { success: true, rolls: [] } : savingThrow(on, effect.ability, dc, rng, edge, against, covered?.bonus)
  const rolls = [...saved.rolls]
  let took: Taken | null = null
  if (effect.dice && effect.type && (!saved.success || effect.half)) {
    const rolled = rolledOnce ?? rollKnown(effect.dice, rng)
    // Half on a success, before the target's Resistance.
    took = takeDamage(on, [{ amount: saved.success ? Math.floor(rolled.total / 2) : rolled.total, type: effect.type }], rng)
    if (!rolledOnce) rolls.push({ label: `${name} damage`, ...rolled, total: took.taken })
    rolls.push(...took.rolls)
  }
  if (!saved.success && effect.rider) ride(effect.rider, on, by, name, named.id, { ability: effect.ability, dc })
  const outcome = saved.success ? `makes a ${effect.ability} save` : `fails a ${effect.ability} save`
  const damage = took && effect.type && (took.taken || !saved.success) ? ` and takes ${took.taken} ${effect.type} damage` : ''
  return { text: [`casts ${name} on ${named.name}, who ${outcome}${damage}.`, ...(took ? followed(named.name, took) : [])].join(' '), rolls }
}

/**
 * What a spell's rider does to the one it struck or who failed its save (`target` its id, `save` the save it failed): to "the
 * end of your next turn", the caster's second turn end from now; to "the start of your next turn", its next turn start.
 */
function ride(rider: Rider, on: State, by: string, name: string, target?: string, save?: { ability: Ability; dc: number }): void {
  const base = { name, roundsLeft: null, concentration: false, speedBonus: 0, grants: [] as string[] }
  const toEndOfNext = { id: by, turns: 2, at: 'end' as const }
  // To the start, or the end, of the next turn of the one it lies on: with no id for it, a round.
  const itsNext = (at?: 'end'): Partial<Effect> => (target ? { until: { id: target, turns: 1, ...(at ? { at } : {}) } } : { roundsLeft: 1 })
  if ('noHealing' in rider) on.effects.push({ ...base, noHealing: true, until: toEndOfNext })
  else if ('slowed' in rider) on.effects.push({ ...base, speedBonus: -10, until: { id: by, turns: 1 } })
  else if ('noOpportunityAttacks' in rider) on.effects.push({ ...base, noOpportunityAttacks: true, ...itsNext() })
  else if ('visible' in rider) on.effects.push({ ...base, visible: true, until: toEndOfNext })
  else if ('marked' in rider) on.effects.push({ ...base, marked: true, until: toEndOfNext })
  else if ('outlined' in rider) on.effects.push({ ...base, roundsLeft: 10, outlined: true, visible: true, heldBy: by })
  else if ('mocked' in rider) on.effects.push({ ...base, nextAttackDisadvantage: true, ...itsNext('end') })
  else if ('d20' in rider) on.effects.push({ ...base, roundsLeft: rider.rounds, d20: rider.d20, heldBy: by })
  else if (rider.conditions.includes('prone') && rider.rounds === null && !rider.until) on.prone = true
  else {
    on.effects.push({
      ...base, roundsLeft: rider.rounds, conditions: [...rider.conditions], ...(rider.until ? { until: { id: by, turns: rider.until } } : {}),
      ...(rider.held ? { heldBy: by } : {}), ...(rider.onDamage ? { onDamage: rider.onDamage } : {}),
      ...(rider.repeat && save ? { repeatSave: { ...save, ...(rider.repeat.then ? { then: [...rider.repeat.then] } : {}) } } : {}),
    })
  }
}

/**
 * What lasting spells do as a creature's turn starts: on itself, Heroism's Temporary Hit Points and a burn's damage (ended
 * by a saving throw where it has one); on others, what it laid on them until its next turn ends. What its Concentration held
 * ends as soon as it stops concentrating (actions.ts `settle`).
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
