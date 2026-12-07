/**
 * The SRD's rules as entries, beside its catalogs: the Rules Glossary's definitions, each with the
 * tag its title gives it ("Blinded [Condition]"); every section of the chapters that are rules rather
 * than catalogs (Playing the Game, Character Creation, Equipment, Spells, the Gameplay Toolbox,
 * Magic Items and Monsters), each at the size of its own heading, with the tables printed in it; the classes' subclasses with their
 * features; and the magic items, each with its category, rarity and whether it needs attunement.
 */
import type { GlossaryData, MagicItemData, RulesSectionData, SubclassData } from '../../src/types/sources.ts'
import { headingOf, idOf, paragraphs, plain, sectionAt, sectionsOf, tablesOf, type Line } from './text.ts'

/** Two headings of one size with nothing between them are one, its title wrapped onto a second line. */
export function mended(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  for (const line of lines) {
    const heading = headingOf(line)
    const before = out.at(-1)
    const last = headingOf(before)
    if (heading && last && before && last.size === heading.size) {
      out[out.length - 1] = { page: before.page, text: `## [${last.size}] ${last.title} ${heading.title}` }
      continue
    }
    out.push(line)
  }
  return out
}

/** The Rules Glossary's definitions, from "Rules Definitions". */
export function glossary(lines: readonly Line[]): GlossaryData[] {
  return sectionsOf(mended(sectionAt(lines, 'Rules Definitions', 18)), 12).map(({ title, page, lines: own }) => {
    const tagged = /^(.+?) \[(.+)\]$/.exec(title)
    const name = tagged ? tagged[1]! : title
    return { id: idOf(name), name, tag: tagged ? tagged[2]! : null, page, text: paragraphs(own) }
  })
}

/** A title in small capitals reads with its small capitals as lower case and its capitals as capitals ("playinG on a Grid"). */
const SMALL_CAPS = /^[a-z]|[a-z][A-Z]/
/** The short words a title leaves in lower case. */
const MINOR = new Set(['a', 'an', 'and', 'as', 'at', 'by', 'for', 'in', 'of', 'on', 'or', 'the', 'to'])

/** A title in small capitals in title case: "playinG on a Grid" is "Playing on a Grid". */
export const titled = (title: string): string =>
  title.toLowerCase().split(' ').map((word, index) => (index > 0 && MINOR.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(' ')

/** A sidebar's title: bold, set in, in small capitals. A table's title is bold and set in too, but in plain capitals. */
const SIDEBAR_TITLE = /^ {2}\*\*([^*|]+)\*\*$/

/** How many letters short of a box's longest line a paragraph's last line falls, at least. */
const SHORT_BY = 6
/** A line that ends a sentence, after which a box beside the text breaks no paragraph. */
const ENDS_SENTENCE = /[.:!?][”’)]?$/

/**
 * A sidebar, a box beside the text, comes through with every line set in under its title: its title becomes a paragraph
 * of its own, and its lines are set in only where one of its paragraphs opens (a run-in name, or a sentence opening at
 * the start of a line after one ended on a line shorter than the box's lines run), so they read as paragraphs.
 * The box ends at the first line at the column's edge;
 * one printed in the middle of a sentence comes after the paragraph it broke.
 */
function unboxed(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  let aside: Line[] = []
  let box: Line[] | null = null
  let widest = 0
  for (const line of lines) {
    const title = SIDEBAR_TITLE.exec(line.text)?.[1]
    if (title && SMALL_CAPS.test(title)) {
      box = ENDS_SENTENCE.test(out.at(-1)?.text.trim() ?? '.') ? out : aside
      box.push({ page: line.page, text: `  ***${titled(title)}***` })
      widest = 0
      continue
    }
    if (box && !line.text.startsWith('  ')) box = null
    const text = line.text.trim()
    if (box) {
      const before = box.at(-1)?.text.trim() ?? ''
      const short = before.length < widest - SHORT_BY
      widest = Math.max(widest, text.length)
      const opens = /^\*\*\*/.test(text) || /^\*\*\*[^*]+\*\*\*$/.test(before) || (short && ENDS_SENTENCE.test(before) && /^[A-Z“•]/.test(text))
      box.push(opens ? line : { page: line.page, text })
      continue
    }
    if (aside.length && (line.text.startsWith('  ') || headingOf(line) || /^(\*\*|•)/.test(line.text))) out.push(...aside.splice(0))
    out.push(line)
  }
  return [...out, ...aside]
}

/**
 * A bold name too long for its line comes through as a bold line at the column's edge and the rest of it bold at the start
 * of the next, set in ("**3: The GM Narrates the Results of the Adventur-**", "  **ers' Actions.** Sometimes"): one name.
 */
function rejoined(lines: readonly Line[]): Line[] {
  const out: Line[] = []
  for (const line of lines) {
    const head = /^\*\*([^*|]+)\*\*$/.exec(out.at(-1)?.text ?? '')?.[1]
    const rest = /^ {2}\*\*([^*]+)\*\*(.*)$/.exec(line.text)
    if (head && rest) out[out.length - 1] = { page: line.page, text: `**${head.endsWith('-') ? head.slice(0, -1) : `${head} `}${rest[1]}**${rest[2]}` }
    else out.push(line)
  }
  return out
}

/** A heading smaller than a part's, inside one, runs in at the start of its first paragraph, as the SRD's own run-in names do. */
const runIn = (lines: readonly Line[]): Line[] =>
  lines.map(line => {
    const heading = headingOf(line)
    return heading && heading.size < 14 ? { page: line.page, text: `  ***${heading.title}${/[.:?!]$/.test(heading.title) ? '' : '.'}***` } : line
  })

/** The chapters of rules, by their titles, and of a catalog the part before its entries begin. */
const RULES_CHAPTERS = ['Playing the Game', 'Character Creation', 'Equipment', 'Spells', 'Gameplay Toolbox', 'Magic Items', 'Monsters'] as const
/** Where a chapter's catalog begins, which is data of its own (data/*.json), not a section of rules. */
const CATALOG: Readonly<Record<string, string>> = { 'Spells': 'Spell Descriptions', 'Magic Items': 'Magic Items A–Z' }

/**
 * Every section of the chapters of rules: each section's own text before its parts, and each part,
 * named for its section and itself ("Combat: Mounted Combat"), as one entry.
 */
export function rulesSections(lines: readonly Line[]): RulesSectionData[] {
  const all = runIn(unboxed(rejoined(mended(lines))))
  const found: RulesSectionData[] = []
  // Tables are read from the lines as printed: making paragraphs of a box's lines runs a table's title into its header.
  const printedTables = (chapter: string, title: string, part?: string): RulesSectionData['tables'] => {
    const section = sectionsOf(sectionAt(mended(lines), chapter, 26), 18).find(each => each.title === title)
    const own = part ? sectionsOf(section?.lines ?? [], 14).find(each => each.title === part)?.lines : section?.lines
    const before = part || !own ? own ?? [] : own.slice(0, Math.max(0, own.findIndex(line => headingOf(line)?.size === 14)) || own.length)
    return tablesOf(before).map(({ title: name, columns, rows }) => ({ title: name, columns, rows }))
  }
  for (const chapter of RULES_CHAPTERS) {
    const own = sectionAt(all, chapter, 26)
    const stop = CATALOG[chapter]
    for (const section of sectionsOf(own, 18)) {
      if (section.title === stop) break
      const parts = sectionsOf(section.lines, 14)
      const intro = section.lines.slice(0, Math.max(0, section.lines.findIndex(line => headingOf(line)?.size === 14)))
      const before = parts.length ? intro : section.lines
      const text = paragraphs(before)
      const printed = printedTables(chapter, section.title)
      const tables = printed?.length ? { tables: printed } : {}
      if (text.length || !parts.length) found.push({ id: idOf(section.title), name: section.title, chapter, page: section.page, text, ...tables })
      for (const part of parts) {
        const name = `${section.title}: ${part.title}`
        const own = printedTables(chapter, section.title, part.title)
        found.push({ id: idOf(name), name, chapter, page: part.page, text: paragraphs(part.lines), ...(own?.length ? { tables: own } : {}) })
      }
    }
  }
  return found
}

/** Each class's subclass, from its "<Class> Subclass: <Name>" section, with its features by level. */
export function subclasses(lines: readonly Line[]): SubclassData[] {
  const chapter = mended(sectionAt(lines, 'Classes', 26))
  return sectionsOf(chapter, 18).flatMap(({ title: className, lines: own }) =>
    sectionsOf(own, 14).flatMap(({ title, page, lines: text }) => {
      const named = /^(\w+) Subclass: (.+)$/.exec(title)
      if (!named || named[1] !== className) return []
      const features = sectionsOf(text, 12).flatMap(({ title: feature, lines: body }) => {
        const found = /^Level (\d+): (.+)$/.exec(feature)
        return found ? [{ level: Number(found[1]), name: found[2]!, text: paragraphs(body) }] : []
      })
      const intro = text.slice(0, Math.max(0, text.findIndex(line => headingOf(line) !== null)))
      return [{ id: idOf(named[2]!), name: named[2]!, class: className, page, text: paragraphs(intro), features }]
    }))
}

/** The rarities, the longer first where one holds another ("Very Rare", "Uncommon"). */
const RARITY = /Very Rare|Uncommon|Common|Rare|Legendary|Artifact|Varies/gi
const RARITY_NAME: Readonly<Record<string, string>> = { 'very rare': 'Very Rare', 'varies': 'Varies' }

/** The line under an item's name, in italic from end to end; a long one wraps onto a second such line. */
const KIND_LINE = /^_.*_$/

/** The magic items, from "Magic Items A–Z": each one's category and rarity as the line under its name gives them. */
export function magicItems(lines: readonly Line[]): MagicItemData[] {
  // A heading inside an item, as over the stat block of a creature an item calls up, is part of that item.
  const sections: { title: string; page: number; lines: Line[] }[] = []
  for (const section of sectionsOf(mended(sectionAt(lines, 'Magic Items A–Z', 18)), 12)) {
    const last = sections.at(-1)
    if (last && !KIND_LINE.test(section.lines[0]?.text.trim() ?? '')) last.lines.push({ page: section.page, text: `  **${section.title}**` }, ...section.lines)
    else sections.push(section)
  }
  return sections.map(({ title, page, lines: own }) => {
    const kindLines: string[] = []
    for (const line of own) {
      if (!KIND_LINE.test(line.text.trim())) break
      kindLines.push(line.text.trim())
    }
    const kind = plain(kindLines.join(' ')).replace(/,\s*$/, '')
    const category = kind.split(',')[0]!.replace(/\s*\(.*$/, '').trim()
    const named = [...kind.slice(category.length).matchAll(RARITY)].map(found => RARITY_NAME[found[0].toLowerCase()] ?? found[0])
    return {
      id: idOf(title), name: title, page, text: paragraphs(own.slice(kindLines.length)),
      kind, category, rarity: [...new Set(named)], attunement: /Requires Attunement/i.test(kind),
    }
  })
}
