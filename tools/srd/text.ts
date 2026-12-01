/**
 * Reading tools/srd/srd.txt (extract.ts writes it, and says what its marks mean): the hand fixes
 * applied, the pages' running feet dropped, and the text cut into sections and paragraphs for the
 * parsers.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export type Line = { page: number; text: string }
export type Fix = { why: string; find: string; replace: string }

const SRD = resolve(import.meta.dirname, 'srd.txt')
const FIXES = resolve(import.meta.dirname, 'fixes.json')
const PAGE = /^=== page (\d+)$/
/** A page's running foot, its page number and the document's name, read with its marks and its stray spaces taken out. */
const RUNNING_FOOT = /^(\d+\|SystemReferenceDocument5\.2\.1|SystemReferenceDocument5\.2\.1\|\d+)$/
const isRunningFoot = (line: string): boolean => RUNNING_FOOT.test(line.replace(/[*\s]/g, ''))
const HEADING = /^## \[(\d+(?:\.\d+)?)\] (.*)$/

/** The text with each fix made. A fix whose text is not found exactly once is an error, so a fix never lands somewhere unmeant. */
export function applyFixes(text: string, fixes: readonly Fix[]): string {
  let fixed = text
  for (const fix of fixes) {
    const found = fixed.split(fix.find).length - 1
    if (found !== 1) throw new Error(`the fix "${fix.find}" is found ${found} times, not once`)
    fixed = fixed.replace(fix.find, () => fix.replace)
  }
  return fixed
}

/** The SRD's lines, fixed, each with its page, with no page marks and no running feet. */
export function readSrd(text = readFileSync(SRD, 'utf8'), fixes: readonly Fix[] = JSON.parse(readFileSync(FIXES, 'utf8')) as Fix[]): Line[] {
  const lines: Line[] = []
  let page = 0
  for (const each of applyFixes(text, fixes).split('\n')) {
    const marked = PAGE.exec(each)
    if (marked) page = Number(marked[1])
    else if (each.trim() && !isRunningFoot(each)) lines.push({ page, text: each })
  }
  return lines
}

export function headingOf(line: Line | undefined): { size: number; title: string } | null {
  const found = line ? HEADING.exec(line.text) : null
  return found ? { size: Number(found[1]), title: found[2]!.trim() } : null
}

/** The lines under the first heading titled `title` (of `size` if given), up to the next heading as large or larger. */
export function sectionAt(lines: readonly Line[], title: string | RegExp, size?: number): Line[] {
  const start = lines.findIndex(line => {
    const heading = headingOf(line)
    return heading !== null && (size === undefined || heading.size === size) &&
      (typeof title === 'string' ? heading.title === title : title.test(heading.title))
  })
  if (start < 0) throw new Error(`there is no heading "${String(title)}"`)
  const own = headingOf(lines[start])!.size
  const end = lines.findIndex((line, index) => index > start && (headingOf(line)?.size ?? 0) >= own)
  return lines.slice(start + 1, end < 0 ? undefined : end)
}

/** The sections under headings of exactly `size`, each with its title and page, up to the next heading as large or larger. */
export function sectionsOf(lines: readonly Line[], size: number): { title: string; page: number; lines: Line[] }[] {
  const found: { title: string; page: number; lines: Line[] }[] = []
  for (const line of lines) {
    const heading = headingOf(line)
    if (heading && heading.size >= size) {
      if (heading.size === size) found.push({ title: heading.title, page: line.page, lines: [] })
      else found.push({ title: '', page: line.page, lines: [] })
    } else found.at(-1)?.lines.push(line)
  }
  return found.filter(section => section.title !== '')
}

const RUN_IN = /^\s*(\*\*\*[^*]+\*\*\*|\*\*[^*]+[.:]\*\*)/
const BULLET = /^\s*•/

/** Joins one line of prose to the next: a word broken at the line's end is mended, and a mark broken with it. */
function join(before: string, after: string): string {
  const next = after.trim()
  if (/[A-Za-z]-(_|\*\*\*|\*\*)?$/.test(before) && /^(_|\*\*\*|\*\*)?[a-z]/.test(next)) {
    const mark = /-(_|\*\*\*|\*\*)$/.exec(before)?.[1]
    if (mark && next.startsWith(mark)) return before.slice(0, -1 - mark.length) + next.slice(mark.length)
    return before.slice(0, -1) + next
  }
  if (/[-—–/]$/.test(before)) return before + next
  return `${before} ${next}`
}

/** Two marks of one kind with only a space between them are one. */
const tidy = (text: string): string => text.replace(/(\*\*\*|\*\*|_) \1/g, ' ').replace(/ {2,}/g, ' ').trim()

export type Table = { title: string; columns: string[]; rows: string[][] }
type Block = { kind: 'paragraph'; text: string } | ({ kind: 'table' } & Table)

const BOLD_LINE = /^\*\*[^*|]+\*\*$/
const cellsOf = (text: string): string[] => text.trim().replace(/^\|\s*/, '').split(' | ').map(cell => cell.trim())
const isHeader = (cells: readonly string[]): boolean => cells.every(cell => cell === '' || /^\*\*[^*]+\*\*$/.test(cell))

/**
 * Lines as blocks: paragraphs of prose and tables. A paragraph starts at a line set in, a bullet,
 * or a run-in name in bold italic. A table starts at a line wholly in bold (its title) or a row
 * with cells; a line wholly in italic is a group's name, a row of one cell; a line that is not set
 * in and has no cells goes on the row before's cell that it wraps from, when that cell is words
 * and the line does not open in lower case after the cell's last sentence ends; anything else ends
 * the table. Headings
 * end both.
 */
function blocksOf(lines: readonly Line[]): Block[] {
  const blocks: Block[] = []
  let prose: string | null = null
  let proseHangs = false
  let table: Table | null = null
  const endProse = (): void => {
    if (prose !== null) blocks.push({ kind: 'paragraph', text: tidy(prose) })
    prose = null
  }
  const endTable = (): void => {
    if (table) blocks.push({ kind: 'table', ...table, rows: table.rows.map(row => row.map(tidy)) })
    table = null
  }
  for (const { text } of lines) {
    if (headingOf({ page: 0, text })) {
      endProse()
      endTable()
      continue
    }
    const setIn = text.startsWith('  ')
    if (text.includes(' | ') || BOLD_LINE.test(text.trim())) {
      endProse()
      table ??= { title: '', columns: [], rows: [] }
      if (!text.includes(' | ')) {
        // A title over the table, or one word of a header set on a line of its own.
        if (!table.title && !table.columns.length) table.title = plain(text)
        continue
      }
      const cells = cellsOf(text)
      if (isHeader(cells)) {
        // A header after rows is another table's, as the second half of a table printed in two.
        if (table.rows.length) {
          endTable()
          table = { title: '', columns: [], rows: [] }
        }
        table.columns = cells.map(plain)
      } else table.rows.push(cells)
      continue
    }
    if (table && /^_[^_]+_$/.test(text.trim())) {
      // A group's name among the rows, in italic, as "Simple Melee Weapons": a row of one cell.
      table.rows.push([text.trim()])
      continue
    }
    // A wrapped cell runs on: the one left ending in a comma or a broken word, or else the last, when that is words
    // and the line does not open in lower case after a sentence's end there.
    const row = table?.rows.at(-1)
    const open = row ? row.findLastIndex(cell => /[,\-]$/.test(cell.trim())) : -1
    const at = row ? (open >= 0 ? open : row.length - 1) : -1
    const cell = row && at >= 0 ? plain(row[at]!) : ''
    const wraps = row !== undefined && (open >= 0 || (/[A-Za-z]/.test(cell) && !(/\.$/.test(cell) && /^[a-z]/.test(text.trim()))))
    if (table && !setIn && !BULLET.test(text) && !RUN_IN.test(text) && wraps) {
      row![at] = joinLines([row![at]!, text])
      continue
    }
    endTable()
    // A paragraph's first line is set in, and the rest run at the column's edge. A bullet or a bold name at the edge
    // hangs instead: its lines are set in under it, and a line at the edge, or one set in that opens a sentence, is the next.
    const opens = BULLET.test(text) || RUN_IN.test(text)
    const starts = prose === null || opens
      || (proseHangs ? !setIn || (/[.:]\W*$/.test(prose) && /^\s+[A-Z“]/.test(text)) : setIn)
    if (starts) {
      // A sentence opening set in under a hanging paragraph is the next paragraph of the same hanging block.
      proseHangs = opens ? !setIn : proseHangs && setIn
      endProse()
      prose = text.trim()
    } else prose = join(prose!, text)
  }
  endProse()
  endTable()
  return blocks
}

/** Lines of prose as paragraphs, leaving tables out. */
export const paragraphs = (lines: readonly Line[]): string[] => blocksOf(lines).flatMap(block => (block.kind === 'paragraph' ? [block.text] : []))

/** The tables among some lines. */
export const tablesOf = (lines: readonly Line[]): Table[] => blocksOf(lines).flatMap(block => (block.kind === 'table' ? [block] : []))

/** Text without its marks. */
export const plain = (text: string): string => text.replace(/\*\*\*|\*\*|_/g, '').replace(/ {2,}/g, ' ').trim()

/** A name as an id: lower case, words joined by hyphens. */
export const idOf = (name: string): string =>
  plain(name).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Lines joined into one, broken words mended, as a table's wrapped cell or a field's value is. */
export const joinLines = (texts: readonly string[]): string => tidy(texts.map(text => text.trim()).reduce((all, next) => (all ? join(all, next) : next), ''))
