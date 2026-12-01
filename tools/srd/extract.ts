/**
 * `node tools/srd/extract.ts <path to SRD_CC_v5.2.1.pdf>`: reads the System Reference Document's
 * text into tools/srd/srd.txt, which is committed, so the parsers (tools/srd/parse.ts) and their
 * test run without the PDF. The PDF lives in dev-tools' docs/.
 *
 * Each page starts with a `=== page N` line, then its left column and then its right, each top to
 * bottom, a line of the PDF to a line. The PDF's type is kept as marks the parsers read:
 *
 *   ## [14] Heading     a line set larger than the body's 9.5 points, with its size
 *   **bold**            a run in bold, such as a table's label or "Casting Time:"
 *   ***bold italic***   a run in bold italic, such as a trait's or a property's name
 *   _italic_            a run in italic, such as a spell's level and school
 *   a | b               cells of a table's row, where a wide gap parts them
 *     text              two spaces before a line set in from its column's edge: a paragraph's first
 *
 * Nothing else is changed: a word broken at a line's end stays broken, and the parsers join it.
 * The one exception is UNSAID below: the SRD names its publisher's game in passing three times, and
 * the platform says a trademark only in the SRD's attribution, so those lines are reworded.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

const OUT = resolve(import.meta.dirname, 'srd.txt')
/** Text larger than this is a heading. */
const HEADING_FROM = 11.5
/** A gap this wide between two runs on a line parts two cells of a table, in points. */
const CELL_GAP = 7
/** Runs whose baselines are this close are on the same line, in points. */
const SAME_LINE = 2
/** A line set in from its column's edge by more than this, and less than INDENT_TO, starts a paragraph, in points. */
const INDENT_FROM = 3
const INDENT_TO = 20
/** How many of a column's lines must start at a place for it to be the column's edge. */
const EDGE_LINES = 3

/**
 * The three lines where the SRD names its publisher's game, each found by the words round the name
 * and written without it. Each must be found exactly once.
 */
const UNSAID: readonly [RegExp, string][] = [
  [/The three main pillars of \S+ play are social in-/g, 'The three main pillars of play are social in-'],
  [/\(each time you sit down to play \S+\), whether the/g, '(each time you sit down to play), whether the'],
  [/soned \S+ players\./g, 'soned players.'],
]

type Run = { x: number; end: number; y: number; size: number; text: string; style: Style }
type Style = 'plain' | 'bold' | 'bolditalic' | 'italic'

const styleOf = (font: string): Style =>
  /BoldItalic|BoldIt/i.test(font) ? 'bolditalic' : /Bold|SemiBold|Black/i.test(font) ? 'bold' : /Italic|Oblique/i.test(font) ? 'italic' : 'plain'
const MARK: Record<Style, string> = { plain: '', bold: '**', bolditalic: '***', italic: '_' }

/**
 * One line's runs as text. A wide gap is a cell's edge; a space between two runs of one style is
 * part of that style's run, and any other space is plain, so marks close round words.
 */
function lineText(runs: Run[]): string {
  const chars: { c: string; style: Style }[] = []
  let last: Run | null = null
  for (const run of runs) {
    const gap = last ? run.x - last.end : 0
    if (last && gap > CELL_GAP) for (const c of ' | ') chars.push({ c, style: 'plain' })
    else if (last && gap > 0.5 && chars.at(-1)?.c !== ' ' && !run.text.startsWith(' ')) chars.push({ c: ' ', style: run.style })
    for (const c of run.text) chars.push({ c, style: run.style })
    last = run
  }
  // A space keeps a style only between two characters of that style.
  for (let index = 0; index < chars.length; index++) {
    if (chars[index]!.c.trim()) continue
    const before = chars.slice(0, index).findLast(each => each.c.trim())?.style
    const after = chars.slice(index + 1).find(each => each.c.trim())?.style
    chars[index]!.style = before === after && before !== undefined ? before : 'plain'
  }
  let out = ''
  for (let index = 0; index < chars.length; ) {
    const { style } = chars[index]!
    let end = index
    while (end < chars.length && chars[end]!.style === style) end++
    const text = chars.slice(index, end).map(each => each.c).join('')
    out += style === 'plain' ? text : `${MARK[style]}${text}${MARK[style]}`
    index = end
  }
  return out.replace(/ {2,}/g, ' ').trim()
}

async function main(pdf: string): Promise<void> {
  const doc = await getDocument({
    data: new Uint8Array(readFileSync(pdf)), useSystemFonts: false, disableFontFace: true, verbosity: 0, fontExtraProperties: true,
  }).promise
  const pages: string[] = []
  for (let number = 1; number <= doc.numPages; number++) {
    const page = await doc.getPage(number)
    await page.getOperatorList()
    const width = page.getViewport({ scale: 1 }).width
    const content = await page.getTextContent()
    const columns: Run[][] = [[], []]
    for (const item of content.items) {
      if (!('str' in item) || item.str === '') continue
      const font = (page.commonObjs.get(item.fontName) as { name?: string } | undefined)?.name ?? ''
      const [, , , , x, y] = item.transform as number[]
      const size = Math.round(Math.abs((item.transform as number[])[0]!) * 10) / 10
      const run: Run = { x: x!, end: x! + item.width, y: y!, size, text: item.str, style: styleOf(font) }
      columns[x! < width / 2 ? 0 : 1]!.push(run)
    }
    const lines: string[] = [`=== page ${number}`]
    for (const column of columns) {
      // Top to bottom, then left to right along a line.
      column.sort((a, b) => b.y - a.y || a.x - b.x)
      const grouped: Run[][] = []
      for (const run of column) {
        const line = grouped.at(-1)
        if (line && Math.abs(line[0]!.y - run.y) <= SAME_LINE) line.push(run)
        else grouped.push([run])
      }
      for (const line of grouped) line.sort((a, b) => a.x - b.x)
      // The column's edge: the leftmost place that a few of its lines start at.
      const starts = new Map<number, number>()
      for (const line of grouped) starts.set(Math.round(line[0]!.x), (starts.get(Math.round(line[0]!.x)) ?? 0) + 1)
      const shared = [...starts].filter(([, count]) => count >= EDGE_LINES).map(([x]) => x)
      const edge = shared.length ? Math.min(...shared) : Math.min(...starts.keys())
      for (const line of grouped) {
        const text = lineText(line)
        if (!text) continue
        const size = Math.max(...line.map(run => run.size))
        const inset = line[0]!.x - edge
        if (size >= HEADING_FROM) lines.push(`## [${size}] ${text.replace(/\*+|_/g, '')}`)
        else lines.push(`${inset > INDENT_FROM && inset < INDENT_TO ? '  ' : ''}${text}`)
      }
    }
    pages.push(lines.join('\n'))
  }
  let text = `${pages.join('\n')}\n`
  for (const [said, instead] of UNSAID) {
    if ((text.match(said) ?? []).length !== 1) throw new Error(`${String(said)} is not found exactly once`)
    text = text.replace(said, instead)
  }
  writeFileSync(OUT, text)
  console.log(`${doc.numPages} pages to ${OUT}`)
}

const pdf = process.argv[2]
if (!pdf) {
  console.error('Give the path to SRD_CC_v5.2.1.pdf')
  process.exit(1)
}
await main(pdf)
