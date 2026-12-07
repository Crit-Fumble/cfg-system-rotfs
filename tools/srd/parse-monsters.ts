/**
 * The SRD's stat blocks, from "Monsters A–Z" and "Animals": each creature's size, type and
 * alignment, Armor Class, Initiative, Hit Points, Speeds, ability scores with their modifiers and
 * saving throws, skills, resistances and immunities, gear, senses, languages and Challenge Rating,
 * and its traits, actions, bonus actions, reactions and legendary actions, an attack or a save read
 * out of each where its text has one (parse-monster-actions.ts).
 */
import type { MonsterAction, MonsterData } from '../../src/types/sources.ts'
import { actionOf, multiattackOf } from './parse-monster-actions.ts'
import { headingOf, idOf, joinLines, plain, sectionAt, sectionsOf, type Line } from './text.ts'

/** The fields above a stat block's ability scores and below them, by the label each starts with. */
const FIELDS = ['Skills', 'Resistances', 'Vulnerabilities', 'Immunities', 'Gear', 'Senses', 'Languages', 'CR'] as const
const ABILITIES = { Str: 'Strength', Dex: 'Dexterity', Con: 'Constitution', Int: 'Intelligence', Wis: 'Wisdom', Cha: 'Charisma' } as const
const SECTIONS = {
  'Traits': 'traits', 'Actions': 'actions', 'Bonus Actions': 'bonusActions', 'Reactions': 'reactions', 'Legendary Actions': 'legendaryActions',
} as const
type SectionKey = (typeof SECTIONS)[keyof typeof SECTIONS]
const TYPES = 'Aberration|Beast|Celestial|Construct|Dragon|Elemental|Fey|Fiend|Giant|Humanoid|Monstrosity|Ooze|Plant|Undead'
const KIND_LINE = new RegExp(`^(.+?) (?:Swarm of (?:Tiny|Small|Medium) )?(${TYPES})s?(?: \\((.+)\\))?, (.+)$`)

/** A number as the SRD prints it, its minus sign U+2212. */
const numberOf = (text: string): number => Number(text.replace('−', '-'))

/** The value of a field, "**Label** value", with the lines set in under it joined; null for a field the block does not have. */
function field(lines: readonly Line[], label: string): string | null {
  const start = lines.findIndex(line => line.text.trim().startsWith(`**${label}**`))
  if (start < 0) return null
  const taken = [lines[start]!.text.trim().slice(label.length + 4)]
  for (const line of lines.slice(start + 1)) {
    if (!line.text.startsWith('  ') || /^\s*\*\*/.test(line.text)) break
    taken.push(line.text)
  }
  return plain(joinLines(taken))
}

/** "1/4" as 0.25. */
const challengeOf = (text: string): number => {
  const [over, under] = text.split('/')
  return under ? Number(over) / Number(under) : Number(over)
}

/** A list in a field: "Fire, Poison; Charmed" is the damage types before the semicolon and the conditions after it. */
/** The SRD's conditions, by name, which a stat block may be immune to. */
const CONDITION_NAMES = [
  'Blinded', 'Charmed', 'Deafened', 'Exhaustion', 'Frightened', 'Grappled', 'Incapacitated', 'Invisible', 'Paralyzed', 'Petrified', 'Poisoned',
  'Prone', 'Restrained', 'Stunned', 'Unconscious',
]

const listOf = (text: string | null): string[] => (text ? text.split(/[,;]/).map(each => each.trim()).filter(Boolean) : [])

/** The Speeds: "30 ft., Climb 30 ft., Fly 60 ft. (hover)". A shapechanger's form-only Speeds are its own. */
function speedOf(text: string): MonsterData['speed'] {
  const speed: MonsterData['speed'] = { walk: Number(/^(\d+) ft/.exec(text)?.[1] ?? 0) }
  for (const found of text.matchAll(/(Burrow|Climb|Fly|Swim) (\d+) ft\.?( \(hover\))?/g)) {
    speed[found[1]!.toLowerCase() as 'burrow' | 'climb' | 'fly' | 'swim'] = Number(found[2])
    if (found[3]) speed.hover = true
  }
  return speed
}

/** The six abilities, each its score, its modifier and its saving throw, read by label: the table's bars are not where its cells are. */
function abilitiesOf(lines: readonly Line[], name: string): MonsterData['abilities'] {
  const text = lines.map(line => line.text).join(' ').replace(/\|/g, ' ').replace(/−/g, '-')
  const abilities = {} as MonsterData['abilities']
  for (const [short, long] of Object.entries(ABILITIES)) {
    const found = new RegExp(`\\*\\*${short}\\*\\*\\s*(\\d+)\\s+([+-]?\\d+)\\s+([+-]?\\d+)`, 'i').exec(text)
    if (!found) throw new Error(`${name} has no ${long} score`)
    abilities[long] = { score: Number(found[1]), mod: Number(found[2]), save: Number(found[3]) }
  }
  return abilities
}

/**
 * A section's entries. An entry opens with its name run in, in bold italic, and runs on at the
 * column's edge; a line set in opens another paragraph of it. Lines before any name (a Legendary
 * Actions section's uses) are an entry with none. A name broken over two lines is mended first.
 */
function entriesOf(lines: readonly Line[]): { name: string; text: string }[] {
  const texts: string[] = []
  for (const { text } of lines) {
    const before = texts.at(-1)
    if (before !== undefined && before.trim().startsWith('***') && before.split('***').length === 2) texts[texts.length - 1] = `${before} ${text.trim()}`
    else texts.push(text)
  }
  const entries: { name: string; parts: string[][] }[] = []
  for (const text of texts) {
    const named = /^\s*\*\*\*(.+?)\*\*\*\s*(.*)$/.exec(text)
    // The name's full stop is sometimes printed after its marks.
    if (named) entries.push({ name: plain(named[1]!).replace(/\.$/, ''), parts: [[named[2]!.replace(/^(\*\*)?\.(\*\*)?\s*/, '')]] })
    else if (!entries.length) entries.push({ name: '', parts: [[text]] })
    else if (text.startsWith('  ')) entries.at(-1)!.parts.push([text])
    else entries.at(-1)!.parts.at(-1)!.push(text)
  }
  return entries.map(({ name, parts }) => ({ name, text: parts.map(part => plain(joinLines(part))).join('\n') }))
}

function monsterOf(title: string, page: number, own: readonly Line[], group: MonsterData['group']): MonsterData {
  const firstSection = own.findIndex(line => headingOf(line) !== null)
  const header = firstSection < 0 ? own : own.slice(0, firstSection)
  const kind = KIND_LINE.exec(plain(header[0]?.text ?? ''))
  if (!kind) throw new Error(`${title} is "${header[0]?.text}", no size, type and alignment`)
  const armor = /^\*\*AC\*\* (\d+).*\*\*Initiative\*\* ([+−-]\d+)/.exec(header.find(line => line.text.startsWith('**AC**'))?.text ?? '')
  const hp = /^(\d+) \((.+)\)$/.exec(field(header, 'HP') ?? '')
  const cr = /^([\d/]+) \((?:XP ([\d,]+)|([\d,]+) XP)[^;]*; PB \+(\d+)\)$/.exec(field(header, 'CR') ?? '')
  if (!armor || !hp || !cr) throw new Error(`${title} has no AC, HP or CR as the SRD writes them`)
  const fields = Object.fromEntries(FIELDS.map(label => [label, field(header, label)])) as Record<(typeof FIELDS)[number], string | null>
  // Damage types, then conditions after a semicolon; a stat block immune to conditions alone has only them.
  const immune = listOf(fields.Immunities)
  const conditionsOnly = !(fields.Immunities ?? '').includes(';')
  const isCondition = (each: string): boolean => CONDITION_NAMES.includes(each.replace(/\s*\(.*\)$/, ''))
  const [damage, conditions] = (fields.Immunities ?? '').split(';')
  const sections: Record<SectionKey, MonsterAction[]> = { traits: [], actions: [], bonusActions: [], reactions: [], legendaryActions: [] }
  for (const section of firstSection < 0 ? [] : sectionsOf(own.slice(firstSection), 12)) {
    const key = SECTIONS[section.title as keyof typeof SECTIONS]
    if (!key) throw new Error(`${title} has a section "${section.title}"`)
    sections[key] = entriesOf(section.lines).map(entry => actionOf(entry.name, entry.text))
  }
  const multiattack = sections.actions.find(action => action.name === 'Multiattack')
  return {
    id: idOf(title), name: title, page, group,
    text: [...sections.traits, ...sections.actions, ...sections.bonusActions, ...sections.reactions, ...sections.legendaryActions]
      .map(action => (action.name ? `${action.name}. ${action.text}` : action.text)),
    size: kind[1]!, type: kind[2]!, tags: kind[3] ?? null, alignment: kind[4]!,
    ac: Number(armor[1]), initiative: numberOf(armor[2]!),
    hp: { average: Number(hp[1]), dice: hp[2]!.replace(/\s+/g, ' ') },
    speed: speedOf(field(header, 'Speed') ?? ''),
    abilities: abilitiesOf(header, title),
    skills: Object.fromEntries(listOf(fields.Skills).flatMap(each => {
      const skill = /^(.+?) ([+−-]\d+)$/.exec(each)
      return skill ? [[skill[1]!, numberOf(skill[2]!)]] : []
    })),
    resistances: listOf(fields.Resistances), vulnerabilities: listOf(fields.Vulnerabilities),
    immunities: conditionsOnly ? immune.filter(each => !isCondition(each)) : listOf(damage ?? null),
    conditionImmunities: conditionsOnly ? immune.filter(isCondition) : listOf(conditions ?? null),
    gear: listOf(fields.Gear),
    senses: fields.Senses ?? '', passivePerception: Number(/Passive Perception (\d+)/.exec(fields.Senses ?? '')?.[1] ?? 10),
    languages: fields.Languages ?? '',
    cr: challengeOf(cr[1]!), crText: cr[1]!, xp: Number((cr[2] ?? cr[3]!).replace(/,/g, '')), pb: Number(cr[4]),
    ...sections,
    multiattack: multiattack ? multiattackOf(multiattack.text, sections.actions) : null,
  }
}

export function monsters(lines: readonly Line[]): MonsterData[] {
  const groups = [['Monsters A–Z', 'Monsters'], ['Animals', 'Animals']] as const
  return groups.flatMap(([chapter, group]) =>
    sectionsOf(sectionAt(lines, chapter, 26), 14.6).map(({ title, page, lines: own }) => monsterOf(title, page, own, group)))
}
