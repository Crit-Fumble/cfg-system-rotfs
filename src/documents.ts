/**
 * The Realms of the Fifth System system's reading of a world's actors and items, in the shape Foundry's system of
 * the same rules keeps them (`system.abilities`, `system.attributes`, `system.details`, `system.traits`
 * on an actor; `system.description`, `price`, `weight`, `damage` and the rest on an item). It reads what
 * is there and says nothing of what is not, so a document from any version of that shape is shown as
 * far as it goes. A biography or a description is HTML, drawn only as the engine's safe HTML keeps it.
 */
import type { SheetSection, SheetView } from '@crit-fumble/core-engine/types/creation'
import type { Collection, WorldDocument } from '@crit-fumble/core-engine/types/documents'
import type { DocumentRules } from '@crit-fumble/core-engine/types/system/system'

type Bag = Record<string, unknown>

const bag = (value: unknown): Bag => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Bag) : {})
const num = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined)
const words = (value: unknown): string | undefined => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((each): each is string => typeof each === 'string') : [])

const ABILITIES: readonly [string, string][] = [
  ['str', 'Strength'], ['dex', 'Dexterity'], ['con', 'Constitution'], ['int', 'Intelligence'], ['wis', 'Wisdom'], ['cha', 'Charisma'],
]
const SKILLS: Readonly<Record<string, string>> = {
  acr: 'Acrobatics', ani: 'Animal Handling', arc: 'Arcana', ath: 'Athletics', dec: 'Deception', his: 'History', ins: 'Insight',
  itm: 'Intimidation', inv: 'Investigation', med: 'Medicine', nat: 'Nature', prc: 'Perception', prf: 'Performance', per: 'Persuasion',
  rel: 'Religion', slt: 'Sleight of Hand', ste: 'Stealth', sur: 'Survival',
}
const SIZES: Readonly<Record<string, string>> = { tiny: 'Tiny', sm: 'Small', med: 'Medium', lg: 'Large', huge: 'Huge', grg: 'Gargantuan' }
const ITEM_GROUPS: readonly [string, string[]][] = [
  ['Class and origin', ['class', 'subclass', 'race', 'background']], ['Features', ['feat']], ['Weapons', ['weapon']],
  ['Equipment', ['equipment']], ['Spells', ['spell']], ['Gear', ['consumable', 'tool', 'loot', 'container']],
]

/** A score's modifier, signed. */
const modifier = (score: number): string => {
  const mod = Math.floor((score - 10) / 2)
  return mod >= 0 ? `+${mod}` : `−${-mod}`
}

/**
 * An actor's Armor Class: the one it states, as a flat or natural value, or else worked out from what
 * it wears by the SRD's Armor table (Equipment): light armor adds the Dexterity modifier, medium adds
 * it to at most 2, heavy adds none, no armor is 10 plus it, and a shield adds its bonus.
 */
function armorClass(actor: WorldDocument): number | undefined {
  const system = bag(actor.system)
  const ac = bag(bag(system.attributes).ac)
  const stated = num(ac.value) ?? num(ac.flat)
  if (stated !== undefined) return stated
  if (ac.calc !== undefined && ac.calc !== 'default') return undefined
  const dex = num(bag(bag(system.abilities).dex).value)
  if (dex === undefined) return undefined
  const dexMod = Math.floor((dex - 10) / 2)
  const worn = (Array.isArray(actor.items) ? (actor.items as WorldDocument[]) : []).filter(item => {
    const its = bag(item.system)
    return item.type === 'equipment' && its.equipped === true && num(bag(its.armor).value) !== undefined
  })
  const kind = (item: WorldDocument): string => words(bag(bag(item.system).type).value) ?? ''
  const body = worn.find(item => ['light', 'medium', 'heavy'].includes(kind(item)))
  const shield = worn.find(item => kind(item) === 'shield')
  const base = num(bag(bag(body?.system).armor).value)
  const fromBody = !body || base === undefined ? 10 + dexMod : kind(body) === 'heavy' ? base : base + (kind(body) === 'medium' ? Math.min(dexMod, 2) : dexMod)
  return fromBody + (num(bag(bag(shield?.system).armor).value) ?? 0)
}

/** A challenge rating as the books write it. */
const rating = (cr: number): string => (cr === 0.125 ? '1/8' : cr === 0.25 ? '1/4' : cr === 0.5 ? '1/2' : String(cr))

function actorSheet(actor: WorldDocument): SheetView {
  const system = bag(actor.system)
  const attributes = bag(system.attributes)
  const details = bag(system.details)
  const traits = bag(system.traits)
  const rows: { label: string; value: string }[] = []
  const armor = armorClass(actor)
  if (armor !== undefined) rows.push({ label: 'Armor Class', value: String(armor) })
  const hp = bag(attributes.hp)
  if (num(hp.max) !== undefined || num(hp.value) !== undefined) {
    const points = [num(hp.value), num(hp.max)].filter(n => n !== undefined).join(' of ')
    rows.push({ label: 'Hit Points', value: points + (words(hp.formula) ? ` (${words(hp.formula)})` : '') })
  }
  const movement = bag(attributes.movement)
  const speeds = ['walk', 'fly', 'swim', 'climb', 'burrow'].flatMap(way => {
    const feet = num(movement[way])
    return feet ? [`${way === 'walk' ? '' : `${way} `}${feet} ft`] : []
  })
  if (speeds.length) rows.push({ label: 'Speed', value: speeds.join(', ') })
  const cr = num(details.cr)
  if (cr !== undefined) rows.push({ label: 'Challenge', value: rating(cr) })
  const size = SIZES[words(traits.size) ?? '']
  const kind = words(bag(details.type).value)
  const alignment = words(details.alignment)

  const sections: SheetSection[] = []
  if (rows.length) sections.push({ label: 'Defenses and speed', rows })
  const abilities = bag(system.abilities)
  const scores = ABILITIES.flatMap(([key, name]) => {
    const score = num(bag(abilities[key]).value)
    return score === undefined ? [] : [{ label: name, value: `${score} (${modifier(score)})` }]
  })
  if (scores.length) sections.push({ label: 'Abilities', rows: scores })
  const skills = Object.entries(bag(system.skills)).flatMap(([key, skill]) => ((num(bag(skill).value) ?? 0) >= 1 && SKILLS[key] ? [SKILLS[key]!] : []))
  if (skills.length) sections.push({ label: 'Proficient skills', items: skills })
  const resist = (key: string): string[] => list(bag(traits[key]).value)
  const defenses = [
    ...resist('di').map(type => `Immune to ${type}`), ...resist('dr').map(type => `Resistant to ${type}`),
    ...resist('dv').map(type => `Vulnerable to ${type}`), ...resist('ci').map(condition => `Cannot be ${condition}`),
  ]
  if (defenses.length) sections.push({ label: 'Damage and conditions', items: defenses })
  const items = Array.isArray(actor.items) ? (actor.items as WorldDocument[]) : []
  for (const [label, types] of ITEM_GROUPS) {
    const names = items.filter(item => types.includes(item.type ?? '')).map(item => item.name)
    if (names.length) sections.push({ label, items: names })
  }
  const biography = words(bag(details.biography).value)
  if (biography) sections.push({ label: 'Biography', html: biography })
  const subtitle = [size, kind, alignment].filter(Boolean).join(', ') || `${actor.type ?? 'Actor'}`
  return { title: actor.name, subtitle, sections }
}

function itemSheet(item: WorldDocument): SheetView {
  const system = bag(item.system)
  const rows: { label: string; value: string }[] = []
  const price = bag(system.price)
  if (num(price.value)) rows.push({ label: 'Price', value: `${num(price.value)} ${words(price.denomination) ?? 'gp'}` })
  const weight = bag(system.weight)
  const pounds = num(weight.value) ?? num(system.weight)
  if (pounds) rows.push({ label: 'Weight', value: `${pounds} ${words(weight.units) ?? 'lb'}` })
  if (num(system.quantity) !== undefined && num(system.quantity) !== 1) rows.push({ label: 'Quantity', value: String(num(system.quantity)) })
  if (words(system.rarity)) rows.push({ label: 'Rarity', value: words(system.rarity)! })
  const base = bag(bag(system.damage).base)
  if (num(base.number) && num(base.denomination)) {
    rows.push({ label: 'Damage', value: `${num(base.number)}d${num(base.denomination)}${list(base.types).length ? ` ${list(base.types).join(' or ')}` : ''}` })
  }
  const armor = bag(system.armor)
  if (num(armor.value)) rows.push({ label: 'Armor Class', value: String(num(armor.value)) })
  if (item.type === 'spell') {
    const level = num(system.level)
    if (level !== undefined) rows.push({ label: 'Level', value: level === 0 ? 'Cantrip' : String(level) })
    if (words(system.school)) rows.push({ label: 'School', value: words(system.school)! })
  }
  const sections: SheetSection[] = rows.length ? [{ label: 'Details', rows }] : []
  const description = words(bag(system.description).value)
  if (description) sections.push({ label: 'Description', html: description })
  return { title: item.name, subtitle: item.type ?? 'Item', sections }
}

export const documents: DocumentRules = {
  describe(collection: Collection, document: WorldDocument) {
    if (collection === 'actors') return actorSheet(document)
    if (collection === 'items') return itemSheet(document)
    return null
  },
}
