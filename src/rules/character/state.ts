/**
 * A character or a creature in play in the Realms of the Fifth System system: what its sheet or its stat block
 * gives it to move and fight with, and what play changes, kept by the engine for as long as the
 * server runs and never looked inside: its Hit Points and death saves (rules/combat/combat.ts), its Exhaustion
 * (rules/movement/walking.ts), its spell slots spent, what lasts on it (rules/combat/actions.ts), and what it carries, holds and
 * wears (rules/equipment/gear.ts). A long rest gives back what rest gives back.
 */
import type { OwnSpeeds } from '@crit-fumble/core-engine/types/movement'
import type { Carried } from '../../types/equipment.ts'
import type { Sheet } from '../../types/character.ts'
import { carriedOf, fit, startOn, weaponOf } from '../equipment/gear.ts'
import { resolveItem } from './choices.ts'
import { CLASSES, SKILLS } from '../../config/compendium.ts'
import { usesOf } from './features.ts'
import { jumpingOf } from '../movement/jumping.ts'
import { sensesIn, sheetSenses } from '../movement/senses.ts'
import { speciesUses } from './species.ts'
import { ABILITIES } from '../../config/abilities.ts'
import type { Ability, MonsterData } from '../../types/sources.ts'
import type { Attack, State } from '../../types/state.ts'

/** What every state starts with in a fight: whole, unhurt, alive, busy with nothing. */
const UNHURT = {
  deathSaves: { successes: 0, failures: 0 }, stable: false, dead: false, exhaustion: 0, effects: [],
  busy: null, handled: 0, attacked: null, armorSlow: 0, reactionSpent: false, prone: false, grappled: null, distracted: null,
} as const

const modOf = (score: number): number => Math.floor((score - 10) / 2)

/** Every skill's bonus: its own where given, else its ability's modifier. */
const skillsOf = (mods: Record<Ability, number>, own: Record<string, number>): Record<string, number> =>
  Object.fromEntries(SKILLS.map(skill => [skill.name, own[skill.name] ?? mods[skill.ability]]))

const flat = (value: number): Record<Ability, number> => Object.fromEntries(ABILITIES.map(ability => [ability, value])) as Record<Ability, number>

/** Until a player's character has a sheet it moves and fights as a level 1 character with 30 feet of Speed, 10 Hit Points and AC 10. */
export const newcomer = (): State => ({
  ...UNHURT, deathSaves: { successes: 0, failures: 0 }, effects: [],
  speed: 30, speeds: {}, size: 'Medium', proficiencyBonus: 2, strength: 0, dexterity: 0, scores: { strength: 10, dexterity: 10 }, initiative: 0,
  mods: flat(0), intelligence: 10, saves: flat(0), skills: skillsOf(flat(0), {}), type: null, refused: [],
  features: [], spells: [], slots: null, casting: null,
  hp: { value: 10, max: 10 }, ac: 10, fixedAc: null, unarmored: null, attacks: [], gear: [], hands: { main: null, off: null, both: false }, worn: null,
  twoWeaponFighting: false, multiattack: null, resistances: [], immunities: [], vulnerabilities: [], monster: false,
})

const OWN_WAYS = ['climb', 'swim', 'fly', 'burrow'] as const

/** The Speeds of its own among those given, leaving out a hover and any of 0. */
function ownSpeedsOf(given: Partial<Record<string, number | boolean>>): OwnSpeeds {
  const own: OwnSpeeds = {}
  for (const way of OWN_WAYS) {
    const feet = given[way]
    if (typeof feet === 'number' && feet > 0) own[way] = feet
  }
  return own
}

/** "1d6 + 2" as its dice and what is added; "1" as no dice and 1. */
export function diceOf(text: string): { dice: string | null; flat: number } {
  const found = /^(\d+d\d+)?\s*(?:([+-])\s*(\d+))?$/.exec(text.replace(/[−–]/g, '-').trim())
  if (!found) return { dice: null, flat: Number(text) || 0 }
  return { dice: found[1] ?? null, flat: found[3] ? Number(found[3]) * (found[2] === '-' ? -1 : 1) : 0 }
}

/** A character's gold, carried as a thing it has so many of. */
export const COINS = 'Gold Pieces (GP)'

/**
 * A character's state from its sheet, rested: the spells among `played` it has prepared, its slots
 * unspent, its Hit Points whole, its armor and Shield on and its kit's first weapon in hand.
 */
export function stateOf(sheet: Sheet, played: ReadonlySet<string>): State {
  const casting = sheet.spellcasting
  const gear = carriedOf([...sheet.equipment, { name: COINS, count: sheet.gold }], sheet.weapons, sheet.armorTraining)
  // Unarmored Defense adds a second modifier to 10 and Dexterity, and says whether a Shield keeps it.
  const unarmored = sheet.features.find(feature => feature.name === 'Unarmored Defense')?.text.join(' ') ?? ''
  const extra = /Dexterity and (\w+) modifiers/.exec(unarmored)?.[1] as Ability | undefined
  const mods = Object.fromEntries(ABILITIES.map(ability => [ability, modOf(sheet.abilities[ability])])) as Record<Ability, number>
  const saves = Object.fromEntries(ABILITIES.map(ability => [ability, mods[ability] + (sheet.savingThrows.includes(ability) ? sheet.proficiencyBonus : 0)]))
  const columns = CLASSES.find(each => each.name === sheet.className)?.levels[sheet.level - 1]?.columns ?? {}
  const state: State = {
    ...UNHURT, deathSaves: { successes: 0, failures: 0 }, effects: [],
    speed: sheet.speed, speeds: {}, size: sheet.size, proficiencyBonus: sheet.proficiencyBonus,
    strength: modOf(sheet.abilities.Strength), dexterity: modOf(sheet.abilities.Dexterity),
    scores: { strength: sheet.abilities.Strength, dexterity: sheet.abilities.Dexterity, constitution: sheet.abilities.Constitution },
    initiative: sheet.initiative,
    abilities: { ...sheet.abilities }, mods, intelligence: sheet.abilities.Intelligence, saves: saves as Record<Ability, number>,
    skills: Object.fromEntries(sheet.skills.map(skill => [skill.name, skill.bonus])), type: null, refused: [],
    features: sheet.features.map(feature => feature.name),
    spells: [...(casting?.cantrips ?? []), ...(casting?.prepared ?? [])].filter(spell => played.has(spell)),
    casting: casting ? { attack: casting.attack, dc: casting.saveDc, mod: mods[casting.ability] } : null,
    slots: casting && casting.slotCount > 0
      ? {
        level: casting.slotLevel, most: casting.slotCount, spent: 0, ...(sheet.features.some(feature => feature.name === 'Pact Magic') ? { pact: true } : {}),
      }
      : null,
    hitDice: { die: sheet.hitDie, most: sheet.level, spent: 0 },
    className: sheet.className, level: sheet.level, columns, masteries: sheet.weaponMasteries,
    uses: {
      ...usesOf(sheet.features.map(feature => feature.name), columns, mods),
      ...speciesUses(sheet.features.map(feature => feature.name), sheet.proficiencyBonus),
    },
    ancestry: sheet.lineage, heroic: sheet.features.some(feature => feature.name === 'Resourceful'),
    ...(sheet.features.some(feature => feature.name === 'Lay On Hands') ? { pool: 5 * sheet.level } : {}),
    hp: { value: sheet.hitPoints, max: sheet.hitPoints }, ac: sheet.armorClass, fixedAc: null,
    unarmored: extra ? { extra: modOf(sheet.abilities[extra]), withShield: /use a Shield and still gain/.test(unarmored) } : null,
    attacks: [], gear, ...startOn(gear), training: { weapons: sheet.weapons, armor: sheet.armorTraining },
    twoWeaponFighting: sheet.feats.includes('Two-Weapon Fighting'),
    multiattack: null, resistances: sheet.resistances ?? [], immunities: [], vulnerabilities: [], monster: false,
    senses: sheetSenses(sheet),
  }
  fit(state)
  return state
}

/**
 * A creature's state from its stat block, at its average Hit Points, moving at the Speeds given (its
 * map's, which a Game Master may change) or else its stat block's: an attack named for an SRD weapon is
 * a weapon it carries, made at the stat block's numbers, and its first such weapon is in hand.
 */
export function creatureStateOf(block: MonsterData, speeds?: { walk: number } & OwnSpeeds): State {
  const { walk, ...own } = speeds ?? block.speed
  const every = block.actions.flatMap((action, index): Attack[] => {
    const attack = action.attack
    if (!attack || !attack.hit.length) return []
    return [{
      id: `action-${index}`, name: action.name, bonus: attack.bonus,
      ...(attack.reach ? { reach: attack.reach } : {}), ...(attack.range ? { range: attack.range } : {}),
      damage: attack.hit.map(hit => ({ ...(hit.dice ? diceOf(hit.dice) : { dice: null, flat: hit.average }), type: hit.type })),
    }]
  })
  const gear: Carried[] = []
  const attacks = every.filter(attack => {
    const found = resolveItem({ name: attack.name, count: 1, note: null })
    if (!found || !('weapon' in found)) return true
    gear.push({ name: attack.name, count: 1, weapon: { ...weaponOf(found.weapon, true), statBlock: attack } })
    return false
  })
  const first = gear[0]
  const mods = Object.fromEntries(ABILITIES.map(ability => [ability, block.abilities[ability].mod])) as Record<Ability, number>
  const idOf = (name: string): string | undefined => every.find(attack => attack.name === name)?.id
  const jumping = jumpingOf(block.traits, block.bonusActions)
  const multiattack = block.multiattack?.flatMap(each => {
    const attack = idOf(each.name)
    return attack ? [{ attack, count: each.count }] : []
  }) ?? []
  return {
    ...UNHURT, deathSaves: { successes: 0, failures: 0 }, effects: [],
    speed: walk, speeds: ownSpeedsOf(own), size: block.size, proficiencyBonus: block.pb,
    strength: block.abilities.Strength.mod, dexterity: block.abilities.Dexterity.mod,
    scores: { strength: block.abilities.Strength.score, dexterity: block.abilities.Dexterity.score, constitution: block.abilities.Constitution.score },
    initiative: block.initiative,
    mods, intelligence: block.abilities.Intelligence.score,
    saves: Object.fromEntries(ABILITIES.map(ability => [ability, block.abilities[ability].save])) as Record<Ability, number>,
    skills: skillsOf(mods, block.skills), type: block.type, refused: [],
    features: [...block.traits, ...block.bonusActions].map(trait => trait.name), spells: [], slots: null, casting: null,
    ...(jumping ? { jumping } : {}),
    hp: { value: block.hp.average, max: block.hp.average }, ac: block.ac, fixedAc: block.ac, unarmored: null, attacks, gear,
    hands: { main: first?.name ?? null, off: null, both: Boolean(first?.weapon?.twoHanded) }, worn: null, twoWeaponFighting: false,
    multiattack: multiattack.length ? multiattack : null,
    resistances: block.resistances, immunities: block.immunities, vulnerabilities: block.vulnerabilities, monster: true,
    conditionImmunities: block.conditionImmunities, senses: sensesIn(block.senses),
  }
}
