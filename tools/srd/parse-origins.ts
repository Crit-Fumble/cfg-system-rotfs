/**
 * The SRD's backgrounds, species and feats, from "Character Origins" and "Feats".
 */
import type { EveryOf } from '@crit-fumble/core-engine/types/lists'
import { ABILITIES } from '../../src/config/abilities.ts'
import type {
  Ability, AlignmentData, BackgroundData, FeatCategory, FeatData, Item, LanguageData, SpeciesData, StartingEquipment, Trait,
} from '../../src/types/sources.ts'
import { idOf, joinLines, paragraphs, plain, sectionAt, sectionsOf, tablesOf, type Line } from './text.ts'

/**
 * The text after a bold label such as "**Speed:**", its lines joined: the lines after it set in
 * under it, or for a label that is a table's cell, the lines after it with no cells of their own.
 */
export function field(lines: readonly Line[], label: string): string | null {
  const start = lines.findIndex(line => line.text.trim().startsWith(`**${label}**`) || line.text.trim().startsWith(`**${label}:**`))
  if (start < 0) return null
  const first = lines[start]!.text.trim()
  // A label set in, or followed by a cell, is a row of a table, whose wrapped lines run at the column's edge.
  const inTable = /^\*\*[^*]+\*\* \| /.test(first) || lines[start]!.text.startsWith('  ')
  const taken = [first.replace(/^\*\*[^*]+\*\*\s*(\|\s*)?/, '')]
  for (const line of lines.slice(start + 1)) {
    if (/^\s*\*\*/.test(line.text) || /^##/.test(line.text) || line.text.includes(' | ')) break
    if (!inTable && !line.text.startsWith('  ')) break
    taken.push(line.text)
  }
  return joinLines(taken)
}

const abilitiesIn = (text: string): Ability[] => ABILITIES.filter(ability => text.includes(ability))

/** A name with a count before it and a note in brackets after: "2 Daggers", "Book (prayers)". */
export function itemOf(text: string): Item | null {
  const clean = plain(text).replace(/^and /, '').trim()
  if (!clean) return null
  const found = /^(\d+)\s+(.+)$/.exec(clean)
  const count = found ? Number(found[1]) : 1
  const rest = found ? found[2]! : clean
  const note = /\(([^)]*)\)\s*$/.exec(rest)
  return { count, name: (note ? rest.slice(0, note.index) : rest).trim(), note: note ? note[1]!.trim() : null }
}

/** "Choose A or B: (A) …, 8 GP; or (B) 50 GP" as its options. */
export function startingEquipment(text: string): StartingEquipment {
  const options: StartingEquipment = []
  const parts = plain(text).replace(/^Choose [A-Z](?:, [A-Z])* or [A-Z]:\s*/, '').split(/;?\s*(?:or\s+)?\(([A-Z])\)\s*/).slice(1)
  for (let index = 0; index < parts.length; index += 2) {
    const label = parts[index]!
    const items: Item[] = []
    let gp = 0
    for (const piece of parts[index + 1]!.replace(/[;.]\s*$/, '').split(/,\s*(?![^(]*\))/)) {
      const coins = /^(?:and\s+)?(\d+)\s+GP$/.exec(piece.trim())
      if (coins) gp += Number(coins[1])
      else {
        const item = itemOf(piece)
        if (item) items.push(item)
      }
    }
    options.push({ label, items, gp })
  }
  return options
}

/**
 * An entry's run-in parts: each paragraph opening with a name in bold italic, with the paragraphs
 * after it until the next. With `lead`, paragraphs before the first are a part of that name.
 */
function traitsOf(texts: readonly string[], lead?: string): Trait[] {
  const traits: Trait[] = []
  for (const text of texts) {
    const named = /^\*\*\*([^*]+?)\.?\*\*\*\s*(.*)$/.exec(text)
    if (named) traits.push({ name: plain(named[1]!).replace(/\.$/, ''), text: [named[2]!] })
    else if (traits.length) traits.at(-1)!.text.push(text)
    else if (lead) traits.push({ name: lead, text: [text] })
  }
  return traits
}

export function backgrounds(lines: readonly Line[]): BackgroundData[] {
  return sectionsOf(sectionAt(lines, 'Background Descriptions', 14), 12).map(({ title, page, lines: own }) => {
    const feat = field(own, 'Feat') ?? ''
    const named = /^(.+?)(?:\s*\(([^)]+)\))?\s*\(see “Feats”\)/.exec(plain(feat))
    const tool = plain(field(own, 'Tool Proficiency') ?? '')
    const chosen = /^Choose one kind of (.+?) \(see/.exec(tool)
    return {
      id: idOf(title), name: title, page,
      text: paragraphs(own),
      abilities: abilitiesIn(field(own, 'Ability Scores') ?? ''),
      feat: { name: named?.[1]?.trim() ?? plain(feat), option: named?.[2] ?? null },
      skills: plain(field(own, 'Skill Proficiencies') ?? '').split(/ and |, /).map(skill => skill.trim()).filter(Boolean),
      tool: chosen ? { name: chosen[1]!, choose: true } : { name: tool, choose: false },
      equipment: startingEquipment(field(own, 'Equipment') ?? ''),
    }
  })
}

export function species(lines: readonly Line[]): SpeciesData[] {
  const chapter = sectionAt(lines, 'Species Descriptions', 14)
  // A table is printed where it fits on the page, under another species at times: it goes with the species whose text names it.
  const tables = tablesOf(chapter).filter(table => table.title)
  return sectionsOf(chapter, 12).map(({ title, page, lines: own }) => {
    const text = paragraphs(own)
    const traits = traitsOf(text)
    const size = plain(field(own, 'Size') ?? '')
    const sizes = [...size.matchAll(/(Tiny|Small|Medium|Large) \(([^)]*)\)/g)].map(found => ({ size: found[1]!, height: found[2]! }))
    const mentions = (name: string): boolean => traits.some(trait => trait.text.some(each => each.includes(`${name} table`)))
    return {
      id: idOf(title), name: title, page, text,
      creatureType: plain(field(own, 'Creature Type') ?? ''),
      sizes,
      speed: Number(/(\d+) feet/.exec(field(own, 'Speed') ?? '')?.[1] ?? 0),
      traits,
      tables: tables.filter(table => mentions(table.title)),
    }
  })
}

/** The feat categories, in the order of their sections in "Feats". */
const featCategories = ['Origin', 'General', 'Fighting Style', 'Epic Boon'] as const
const FEAT_CATEGORIES: EveryOf<FeatCategory, typeof featCategories> = featCategories

export function feats(lines: readonly Line[]): FeatData[] {
  const found: FeatData[] = []
  for (const category of FEAT_CATEGORIES) {
    const heading = category === 'Fighting Style' ? 'Fighting Style Feats' : category === 'Epic Boon' ? 'Epic Boon Feats' : `${category} Feats`
    for (const { title, page, lines: own } of sectionsOf(sectionAt(lines, heading, 14), 12)) {
      const texts = paragraphs(own)
      const [kind, ...rest] = texts
      const prerequisite = /\(Prerequisite: ([^)]+)\)/.exec(plain(kind ?? ''))?.[1] ?? null
      const benefits = traitsOf(rest.filter(text => plain(text) !== 'You gain the following benefits.'), title)
      found.push({
        id: idOf(title), name: title, page, text: texts, category, prerequisite,
        repeatable: benefits.some(benefit => benefit.name === 'Repeatable'),
        benefits,
      })
    }
  }
  return found
}

/** The languages, from the Standard Languages and Rare Languages tables in "Character Creation". */
export function languages(lines: readonly Line[]): LanguageData[] {
  const chapter = sectionAt(lines, 'Creation', 26)
  return (['Standard', 'Rare'] as const).flatMap(rarity => {
    const table = tablesOf(chapter).find(each => each.title === `${rarity} Languages`)
    if (!table) throw new Error(`there is no ${rarity} Languages table`)
    const page = lines.find(line => line.text.trim() === `**${rarity} Languages**`)?.page ?? 0
    // The Standard table's rows are a roll and a language; the Rare table's, languages two to a row. A footnote's mark goes.
    const names = rarity === 'Standard' ? table.rows.map(row => row.at(-1)!) : table.rows.flat()
    return names.map(plain).map(name => name.replace(/\*$/, '')).filter(name => name && name !== '—')
      .map(name => ({ id: idOf(name), name, rarity, page, text: [] }))
  })
}

/** The nine alignments, from "The Nine Alignments" in "Character Creation". */
export function alignments(lines: readonly Line[]): AlignmentData[] {
  const own = sectionAt(lines, 'The Nine Alignments', 12)
  const page = lines.find(line => /^## \[12\] The Nine Alignments/.test(line.text))?.page ?? 0
  return traitsOf(paragraphs(own)).map(({ name, text }) => {
    const found = /^(.+?) \(([A-Z]+)\)$/.exec(name)
    const title = found?.[1] ?? name
    return { id: idOf(title), name: title, abbreviation: found?.[2] ?? '', page, text }
  })
}
