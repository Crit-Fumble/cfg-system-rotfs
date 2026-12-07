/**
 * A character's state as Foundry's dnd5e system keeps a `character` Actor's data (`system`), and back (owner, 2026-11-29:
 * the Actor is the character, and its owner may change any of it, as in Foundry). Written from play as it is kept, and
 * read over the state as the character comes into play and whenever its Actor is changed: its ability scores and saving
 * throw proficiencies, which make its modifiers, saves and skills again; its skills' proficiency; its Hit Points and
 * Temporary Hit Points; its Speeds and senses; its death saves, Exhaustion and Heroic Inspiration; its spell slots left;
 * its size and the damage types and conditions it shrugs. Its Armor Class is written as dnd5e's flat value and not read:
 * it follows what it wears. Its embedded Items, its build and what it carries, are rules/documents/actor-items.ts's.
 */
import type { Bag } from '../../types/documents.ts'
import type { State } from '../../types/state.ts'
import { bag, num } from '../../utils/actor-reading.ts'
import { SKILLS } from '../../config/compendium.ts'
import { fit } from '../equipment/gear.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability } from '../../types/sources.ts'

/** The lowest and highest an ability score is (SRD 5.2.1: "a score from 1 to 20, although some monsters have a score as high as 30"). */
const SCORE = { least: 1, most: 30 }

/** dnd5e's keys for the abilities, in the SRD's order. */
const ABILITY_KEY: Readonly<Record<Ability, string>> = {
  Strength: 'str', Dexterity: 'dex', Constitution: 'con', Intelligence: 'int', Wisdom: 'wis', Charisma: 'cha',
}

/** dnd5e's keys for the SRD's skills. */
const SKILL_KEY: Readonly<Record<string, string>> = {
  Acrobatics: 'acr', 'Animal Handling': 'ani', Arcana: 'arc', Athletics: 'ath', Deception: 'dec', History: 'his', Insight: 'ins',
  Intimidation: 'itm', Investigation: 'inv', Medicine: 'med', Nature: 'nat', Perception: 'prc', Performance: 'prf', Persuasion: 'per',
  Religion: 'rel', 'Sleight of Hand': 'slt', Stealth: 'ste', Survival: 'sur',
}

/** dnd5e's keys for the SRD's sizes. */
const SIZE_KEY: Readonly<Record<string, string>> = { Tiny: 'tiny', Small: 'sm', Medium: 'med', Large: 'lg', Huge: 'huge', Gargantuan: 'grg' }

/** dnd5e's skill proficiency multipliers: none, half (Jack of All Trades), proficient, Expertise. */
const MULTIPLIERS = [0, 0.5, 1, 2] as const

const modOf = (score: number): number => Math.floor((score - 10) / 2)
const lower = (names: readonly string[]): string[] => names.map(name => name.toLowerCase())
const titled = (names: unknown): string[] =>
  (Array.isArray(names) ? names : []).filter((name): name is string => typeof name === 'string').map(name => name.charAt(0).toUpperCase() + name.slice(1))

/** Its ability scores: kept on the state, or, for one made before they were, worked back from its modifiers. */
const scoresOf = (state: State): Record<Ability, number> =>
  state.abilities ?? Object.fromEntries(ABILITIES.map(ability => [ability, 10 + 2 * state.mods[ability]])) as Record<Ability, number>

/** The multiplier of a skill's proficiency, from its bonus over its ability's modifier. */
function multiplierOf(state: State, skill: string, ability: Ability): number {
  const over = (state.skills[skill] ?? state.mods[ability]) - state.mods[ability]
  const exact = state.proficiencyBonus ? over / state.proficiencyBonus : 0
  return MULTIPLIERS.reduce((best, each) => (Math.abs(each - exact) < Math.abs(best - exact) ? each : best), 0)
}

/** A character's state as a dnd5e `character` Actor's `system`. */
export function systemOf(state: State, sheet: { alignment?: string; languages?: readonly string[] } = {}): Bag {
  const scores = scoresOf(state)
  const slots = state.slots
  const spells: Bag = Object.fromEntries(Array.from({ length: 9 }, (_, index) => [`spell${index + 1}`, { value: 0 }]))
  spells.pact = { value: 0 }
  if (slots) spells[slots.pact ? 'pact' : `spell${slots.level}`] = { value: Math.max(0, slots.most - slots.spent) }
  const speeds = state.speeds
  return {
    abilities: Object.fromEntries(ABILITIES.map(ability => [ABILITY_KEY[ability], {
      value: scores[ability], proficient: state.saves[ability] !== state.mods[ability] ? 1 : 0,
    }])),
    skills: Object.fromEntries(SKILLS.map(skill => [SKILL_KEY[skill.name], {
      ability: ABILITY_KEY[skill.ability as Ability], value: multiplierOf(state, skill.name, skill.ability as Ability),
    }])),
    attributes: {
      hp: { value: state.hp.value, max: state.hp.max, temp: state.tempHp ?? 0, tempmax: 0 },
      ac: { calc: 'flat', flat: state.ac },
      init: { ability: '', bonus: String(state.initiative - state.mods.Dexterity) },
      movement: {
        walk: state.speed, climb: speeds.climb ?? 0, swim: speeds.swim ?? 0, fly: speeds.fly ?? 0, burrow: speeds.burrow ?? 0, units: 'ft',
        hover: false,
      },
      senses: {
        ranges: {
          darkvision: state.senses?.darkvision ?? 0, blindsight: state.senses?.blindsight ?? 0, tremorsense: 0, truesight: state.senses?.truesight ?? 0,
        },
        units: 'ft',
      },
      death: { success: state.deathSaves.successes, failure: state.deathSaves.failures },
      exhaustion: state.exhaustion,
      inspiration: Boolean(state.heroic),
    },
    details: { alignment: sheet.alignment ?? '', xp: { value: 0 } },
    traits: {
      size: SIZE_KEY[state.size] ?? 'med',
      dr: { value: lower(state.resistances) }, di: { value: lower(state.immunities) }, dv: { value: lower(state.vulnerabilities) },
      ci: { value: lower(state.conditionImmunities ?? []) }, languages: { value: lower(sheet.languages ?? []) },
    },
    spells,
  }
}

/** A state with what a dnd5e `character` Actor's `system` says read over it, its Armor Class fitted again: the Actor is the character. */
export function stateWith(state: State, system: unknown): State {
  const data = bag(system)
  if (!Object.keys(data).length) return state
  const abilities = bag(data.abilities)
  const scores = scoresOf(state)
  const byAbility = (each: (ability: Ability) => number): Record<Ability, number> =>
    Object.fromEntries(ABILITIES.map(ability => [ability, each(ability)])) as Record<Ability, number>
  const scoreOf = (ability: Ability): number => Math.round(num(bag(abilities[ABILITY_KEY[ability]]).value, scores[ability]))
  const read = byAbility(ability => Math.min(SCORE.most, Math.max(SCORE.least, scoreOf(ability))))
  const mods = byAbility(ability => modOf(read[ability]))
  const proficient = (ability: Ability): boolean => {
    const kept = bag(abilities[ABILITY_KEY[ability]]).proficient
    return kept === undefined ? state.saves[ability] !== state.mods[ability] : num(kept, 0) > 0
  }
  const saves = byAbility(ability => mods[ability] + (proficient(ability) ? state.proficiencyBonus : 0))
  const skillData = bag(data.skills)
  const skills = Object.fromEntries(SKILLS.map(skill => {
    const ability = skill.ability as Ability
    const multiplier = num(bag(skillData[SKILL_KEY[skill.name]!]).value, multiplierOf(state, skill.name, ability))
    return [skill.name, mods[ability] + Math.floor(multiplier * state.proficiencyBonus)]
  }))
  const attributes = bag(data.attributes)
  const hp = bag(attributes.hp)
  const max = Math.max(1, num(hp.max, state.hp.max))
  const movement = bag(attributes.movement)
  const speeds = Object.fromEntries((['climb', 'swim', 'fly', 'burrow'] as const).flatMap(way => {
    const feet = num(movement[way], state.speeds[way] ?? 0)
    return feet > 0 ? [[way, feet]] : []
  }))
  const ranges = bag(bag(attributes.senses).ranges)
  const death = bag(attributes.death)
  const traits = bag(data.traits)
  const size = Object.entries(SIZE_KEY).find(([, key]) => key === traits.size)?.[0] ?? state.size
  const slots = state.slots
  const spells = bag(data.spells)
  const left = slots ? num(bag(spells[slots.pact ? 'pact' : `spell${slots.level}`]).value, slots.most - slots.spent) : 0
  const init = num(bag(attributes.init).bonus, state.initiative - state.mods.Dexterity)
  const next: State = {
    ...state,
    abilities: read, mods, saves, skills, strength: mods.Strength, dexterity: mods.Dexterity, intelligence: read.Intelligence,
    scores: { strength: read.Strength, dexterity: read.Dexterity, constitution: read.Constitution },
    initiative: mods.Dexterity + init,
    hp: { value: Math.min(max, Math.max(0, num(hp.value, state.hp.value))), max }, tempHp: Math.max(0, num(hp.temp, state.tempHp ?? 0)),
    speed: Math.max(0, num(movement.walk, state.speed)), speeds,
    senses: {
      darkvision: num(ranges.darkvision, state.senses?.darkvision ?? 0), blindsight: num(ranges.blindsight, state.senses?.blindsight ?? 0),
      truesight: num(ranges.truesight, state.senses?.truesight ?? 0),
    },
    deathSaves: {
      successes: Math.min(3, Math.max(0, num(death.success, state.deathSaves.successes))),
      failures: Math.min(3, Math.max(0, num(death.failure, state.deathSaves.failures))),
    },
    exhaustion: Math.min(6, Math.max(0, num(attributes.exhaustion, state.exhaustion))),
    heroic: attributes.inspiration === undefined ? state.heroic : Boolean(attributes.inspiration),
    size,
    resistances: traits.dr === undefined ? state.resistances : titled(bag(traits.dr).value),
    immunities: traits.di === undefined ? state.immunities : titled(bag(traits.di).value),
    vulnerabilities: traits.dv === undefined ? state.vulnerabilities : titled(bag(traits.dv).value),
    conditionImmunities: traits.ci === undefined ? state.conditionImmunities : titled(bag(traits.ci).value),
    slots: slots ? { ...slots, spent: Math.min(slots.most, Math.max(0, slots.most - left)) } : null,
  }
  fit(next)
  return next
}
