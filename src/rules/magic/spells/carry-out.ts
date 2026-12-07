/**
 * What a spell does as it is cast, by its shape (config/spell-effects.ts): a spell attack roll or a saving throw, its damage
 * and its rider, healing, Temporary Hit Points, and what lasts on its caster or another (rules/magic/spells/spells.ts casts it).
 */
import type { RollView } from '@crit-fumble/core-engine/types/protocol/server'
import { OPEN } from '@crit-fumble/core-engine/utils/cover'
import type { Cover } from '@crit-fumble/core-engine/types/cover'
import type { Aimed, Logged, Outcome, Situation } from '@crit-fumble/core-engine/types/system/actions'
import type { Rng } from '@crit-fumble/core-engine/types/dice'
import { rollKnown } from '@crit-fumble/core-engine/utils/formula'
import { dodges, edgeOf, spendEdges, strikeWith } from '../../combat/attacks.ts'
import { giantBoon } from '../../character/species.ts'
import type { Edge, Taken } from '../../../types/combat.ts'
import type { Cast, Rider, SpellEffect } from '../../../types/magic.ts'
import type { Effect, State } from '../../../types/state.ts'
import { NO_EDGE, signed } from '../../combat/checks.ts'
import { attackWith, followed, heal, savingThrow, stabilize, statusOf, takeDamage } from '../../combat/combat.ts'
import { coverBonus, coverOf } from '../../combat/cover.ts'
import { empowered } from '../../character/features.ts'
import { attackIn, fit } from '../../equipment/gear.ts'
import { ABILITIES } from '../../../config/abilities.ts'
import type { Ability, SpellData } from '../../../types/sources.ts'
import { FEET_PER_SQUARE } from '../../movement/movement.ts'
import { roundsOf } from './entries.ts'

/** Whether its Innate Sorcery is unleashed. */
const sorcerous = (state: State): boolean => state.effects.some(effect => effect.name === 'Innate Sorcery')

/** Carries a spell's shape out. */
export function carryOut(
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
export function spellAttack(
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
 * failure. A Dexterity one takes what the target's cover from the spell adds (rules/combat/cover.ts), unless the spell says it gains none.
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
