/**
 * A character's build and what it carries as the Items Foundry's dnd5e system embeds in a `character` Actor, and back
 * (owner, 2026-11-29: the Actor is the character, whatever its owner changes there plays): its class, with its Hit Point
 * Dice spent; its species and background; its feats and features, with their uses spent; its spells, prepared or not; and
 * its gear, how many of each and what is worn or in hand, with its coins as the Actor's gold. Each Item keeps an id worked
 * out of its kind and name, so it is the same Item each time it is written, and what else Foundry keeps on it stays. Gear
 * is what the character carries: an Item taken away is no longer carried, and one added is, as the SRD names it or as a
 * thing of its own. A feat, feature, spell or other Item PlayTable does not write stays as its owner left it.
 */
import { createHash } from 'node:crypto'
import { escapeHtml } from '@crit-fumble/core-engine/utils/text'
import type { Bag } from '../../types/documents.ts'
import type { Carried } from '../../types/equipment.ts'
import type { Sheet } from '../../types/character.ts'
import type { State } from '../../types/state.ts'
import { bag, num } from '../../utils/actor-reading.ts'
import { entryId, SPELLS } from '../../config/compendium.ts'
import { fit, givenItem, SHIELD } from '../equipment/gear.ts'
import type { Ability } from '../../types/sources.ts'
import { PLAYED_SPELLS } from '../magic/spells/entries.ts'
import { COINS } from '../character/state.ts'

/** An Item as a dnd5e Actor embeds it: its id, name, kind and data, and whatever else Foundry keeps on it. */
export type EmbeddedItem = { _id: string; name: string; type: string; system: Bag; [field: string]: unknown }


/** The Item kinds that are gear, carried in a quantity. */
const GEAR_KINDS: ReadonlySet<string> = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container'])
const ABILITY_KEY: Readonly<Record<Ability, string>> = {
  Strength: 'str', Dexterity: 'dex', Constitution: 'con', Intelligence: 'int', Wisdom: 'wis', Charisma: 'cha',
}
/** dnd5e's keys for the schools of magic. */
const SCHOOL_KEY: Readonly<Record<string, string>> = {
  Abjuration: 'abj', Conjuration: 'con', Divination: 'div', Enchantment: 'enc', Evocation: 'evo', Illusion: 'ill', Necromancy: 'nec',
  Transmutation: 'trs',
}
/** How each class casts, as dnd5e's spellcasting progression names it. */
const PROGRESSION: Readonly<Record<string, string>> = {
  Bard: 'full', Cleric: 'full', Druid: 'full', Sorcerer: 'full', Wizard: 'full', Paladin: 'half', Ranger: 'half', Warlock: 'pact',
}
/** dnd5e's keys for armor's categories. */
const ARMOR_KEY: Readonly<Record<string, string>> = { Light: 'light', Medium: 'medium', Heavy: 'heavy', Shield: 'shield' }

/** An Item's id, the same each time for the same kind and name: sixteen letters and digits, as Foundry's ids are. */
const idOf = (type: string, name: string): string =>
  createHash('sha256').update(`${type}:${name}`).digest('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 16)

const html = (lines: readonly string[]): string => lines.map(line => `<p>${escapeHtml(line)}</p>`).join('')

/** A gear Item for something carried, worn or in hand where `equipped`: a weapon, armor or a Shield, or anything else as loot. */
function gearItem(item: Carried, equipped: boolean): EmbeddedItem {
  const common = { identifier: entryId(item.name), quantity: item.count, equipped }
  if (item.weapon) {
    const melee = item.weapon.kind === 'Melee' ? 'M' : 'R'
    const type = { value: `${item.weapon.category === 'Martial' ? 'martial' : 'simple'}${melee}`, baseItem: entryId(item.weapon.name) }
    return { _id: idOf('weapon', item.name), name: item.name, type: 'weapon', system: { ...common, type, mastery: item.weapon.mastery ?? '' } }
  }
  if (item.armor) {
    const type = { value: ARMOR_KEY[item.armor.category] ?? 'light', baseItem: '' }
    const armor = { value: item.armor.base, dex: item.armor.addsDex ? item.armor.dexMost : 0 }
    return { _id: idOf('equipment', item.name), name: item.name, type: 'equipment', system: { ...common, type, armor, strength: item.armor.strength || null } }
  }
  return { _id: idOf('loot', item.name), name: item.name, type: 'loot', system: common }
}

/** A spell as dnd5e keeps its Item, prepared as given, cast by a method and an ability where it has them. */
function spellItem(name: string, method: string, ability: Ability | null, prepared: number): EmbeddedItem {
  const data = SPELLS.find(each => each.name === name)
  return {
    _id: idOf('spell', name), name, type: 'spell',
    system: {
      identifier: entryId(name), level: data?.level ?? 0, school: SCHOOL_KEY[data?.school ?? ''] ?? '', method,
      prepared: data?.level === 0 ? 2 : prepared, ability: ability ? ABILITY_KEY[ability] : '',
    },
  }
}

/**
 * An Item of the SRD's equipment, or one of its spells, as a pack of dnd5e Items keeps it, its words as its description: what
 * a character is given or casts by its name (rules/documents/item-packs.ts).
 */
export function packItem(kind: 'gear' | 'spell', name: string, text: readonly string[]): EmbeddedItem {
  const item = kind === 'spell' ? spellItem(name, 'spell', null, 0) : gearItem(givenItem(name, 1, null), false)
  return { ...item, system: { ...item.system, description: { value: html(text) } } }
}

/** Where a feature comes from, as dnd5e's feat types name it. */
function featureType(from: string, sheet: Sheet): string {
  if (from === 'Feat') return 'feat'
  if (from === sheet.species || from === sheet.lineage) return 'race'
  if (from === sheet.background) return 'background'
  return 'class'
}

/** A character's Items, as dnd5e embeds them, over the Items its Actor had: what PlayTable writes, and what else it kept. */
export function itemsOf(state: State, sheet: Sheet, before: readonly unknown[] = []): EmbeddedItem[] {
  const casting = sheet.spellcasting
  const features = [
    ...sheet.feats.map(name => ({ name, from: 'Feat', text: sheet.features.find(each => each.name === name)?.text ?? [] })),
    ...sheet.features.filter(feature => !sheet.feats.includes(feature.name)),
  ]
  const prepared = new Set([...(casting?.cantrips ?? []), ...(casting?.prepared ?? [])])
  const spells = [
    ...[...new Set([...(casting?.cantrips ?? []), ...(casting?.prepared ?? []), ...(casting?.spellbook ?? [])])]
      .map(name => ({ name, method: state.slots?.pact ? 'pact' : 'spell', ability: casting!.ability, prepared: prepared.has(name) ? 1 : 0 })),
    ...sheet.otherSpells.map(spell => ({ name: spell.name, method: 'innate', ability: spell.ability, prepared: 2 })),
  ]
  const written: EmbeddedItem[] = [
    {
      _id: idOf('class', sheet.className), name: sheet.className, type: 'class',
      system: {
        identifier: entryId(sheet.className), levels: state.level ?? 1,
        hd: { denomination: `d${state.hitDice?.die ?? sheet.hitDie}`, spent: state.hitDice?.spent ?? 0, additional: '' },
        spellcasting: { progression: PROGRESSION[sheet.className] ?? 'none', ability: casting ? ABILITY_KEY[casting.ability] : '' },
      },
    },
    {
      _id: idOf('race', sheet.species), name: sheet.lineage ? `${sheet.species}, ${sheet.lineage}` : sheet.species, type: 'race',
      system: {
        identifier: entryId(sheet.species), type: { value: 'humanoid' }, movement: { walk: sheet.speed, units: 'ft' },
        senses: { ranges: { darkvision: state.senses?.darkvision ?? 0 }, units: 'ft' },
      },
    },
    { _id: idOf('background', sheet.background), name: sheet.background, type: 'background', system: { identifier: entryId(sheet.background) } },
    ...features.map(feature => {
      const uses = state.uses?.[feature.name]
      return {
        _id: idOf('feat', feature.name), name: feature.name, type: 'feat',
        system: {
          identifier: entryId(feature.name), type: { value: featureType(feature.from, sheet), subtype: '' }, requirements: feature.from,
          description: { value: html(feature.text) }, ...(uses ? { uses: { max: String(uses.most), spent: uses.spent } } : {}),
        },
      }
    }),
    ...spells.map(spell => spellItem(spell.name, spell.method, spell.ability ?? null, spell.prepared)),
    ...state.gear.filter(item => item.name !== COINS && item.count > 0)
      .map(item => gearItem(item, item.name === state.worn || item.name === state.hands.main || item.name === state.hands.off)),
  ]
  const ours = new Set(written.map(item => item._id))
  const kept = new Map(before.map(bag).filter(item => typeof item._id === 'string').map(item => [item._id as string, item]))
  const merged = written.map(item => {
    const was = kept.get(item._id)
    return was ? { ...was, ...item, system: { ...bag(was.system), ...item.system } } : item
  })
  // What PlayTable does not write stays, but gear: what is carried is what play says.
  const others = [...kept.values()].filter(item => !ours.has(item._id as string) && !GEAR_KINDS.has(String(item.type))) as EmbeddedItem[]
  return [...merged, ...others]
}

/** The coins a character carries, as dnd5e's currency. */
export const currencyOf = (state: State): Bag => ({ pp: 0, gp: state.gear.find(item => item.name === COINS)?.count ?? 0, ep: 0, sp: 0, cp: 0 })

/**
 * A state with what a dnd5e Actor's Items and currency say read over it: its gear, Hit Point Dice, uses and spells. An Actor
 * with no Items yet, one play has not written, says nothing of them.
 */
export function stateWithItems(state: State, items: unknown, currency: unknown): State {
  if (!Array.isArray(items) || !items.length) return state
  const all = items.map(bag)
  const gearItems = all.filter(item => GEAR_KINDS.has(String(item.type)) && typeof item.name === 'string')
  const coins = num(bag(currency).gp, state.gear.find(item => item.name === COINS)?.count ?? 0)
  const gear = [
    ...gearItems.map(item => {
      const kept = state.gear.find(each => each.name === item.name)
      const count = Math.max(0, Math.floor(num(bag(item.system).quantity, 1)))
      return kept ? { ...kept, count } : givenItem(item.name as string, count, state.training ?? null)
    }),
    ...(coins > 0 ? [{ name: COINS, count: coins }] : []),
  ].filter(item => item.count > 0)
  const equipped = (name: string | null): boolean =>
    name !== null && gearItems.some(item => item.name === name && bag(item.system).equipped !== false)
  const worn = gear.find(item => item.armor && item.armor.category !== SHIELD && equipped(item.name))?.name ?? null
  const off = equipped(SHIELD) && state.hands.off === SHIELD ? SHIELD : equipped(state.hands.off) ? state.hands.off : null
  const main = equipped(state.hands.main) ? state.hands.main : gear.find(item => item.weapon && equipped(item.name))?.name ?? null
  const both = Boolean(main && gear.find(item => item.name === main)?.weapon?.twoHanded)
  const classItem = all.find(item => item.type === 'class')
  const spent = num(bag(bag(classItem?.system).hd).spent, state.hitDice?.spent ?? 0)
  const uses = Object.fromEntries(Object.entries(state.uses ?? {}).map(([name, use]) => {
    const item = all.find(each => each.type === 'feat' && each.name === name)
    return [name, { ...use, spent: Math.min(use.most, Math.max(0, num(bag(bag(item?.system).uses).spent, use.spent))) }]
  }))
  const spells = all.filter(item => item.type === 'spell' && PLAYED_SPELLS.has(String(item.name)) && bag(item.system).method !== 'innate')
    .filter(item => num(bag(item.system).prepared, 0) > 0 || num(bag(item.system).level, 1) === 0)
    .map(item => String(item.name))
  const next: State = {
    ...state, gear, worn, hands: { main: off === main ? null : main, off, both: both && off === null },
    ...(state.hitDice ? { hitDice: { ...state.hitDice, spent: Math.min(state.hitDice.most, Math.max(0, spent)) } } : {}),
    uses, spells,
  }
  fit(next)
  return next
}
