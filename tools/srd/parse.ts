/**
 * `node tools/srd/parse.ts`: reads tools/srd/srd.txt (extract.ts writes it from the PDF), makes the
 * fixes in tools/srd/fixes.json, and writes the SRD's data, one JSON file to each kind, to
 * src/config/data/. parse.test.ts checks the committed files are what
 * this writes, so they are never edited by hand.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { classes, invocations, skills } from './parse-classes.ts'
import { equipment } from './parse-equipment.ts'
import { alignments, backgrounds, feats, languages, species } from './parse-origins.ts'
import { monsters } from './parse-monsters.ts'
import { glossary, magicItems, rulesSections, subclasses } from './parse-rules.ts'
import { spells } from './parse-spells.ts'
import { readSrd, type Line } from './text.ts'

export const DATA_DIR = resolve(import.meta.dirname, '../../src/config/data')

/** Every kind of the SRD's data, by the name of its file. */
export function parseAll(lines: readonly Line[] = readSrd()): Record<string, unknown> {
  return {
    skills: skills(lines),
    languages: languages(lines),
    alignments: alignments(lines),
    species: species(lines),
    backgrounds: backgrounds(lines),
    feats: feats(lines),
    classes: classes(lines),
    invocations: invocations(lines),
    spells: spells(lines),
    equipment: equipment(lines),
    monsters: monsters(lines),
    glossary: glossary(lines),
    rules: rulesSections(lines),
    subclasses: subclasses(lines),
    'magic-items': magicItems(lines),
  }
}

/** A kind's file as it is written. */
export const fileText = (data: unknown): string => `${JSON.stringify(data, null, 1)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  mkdirSync(DATA_DIR, { recursive: true })
  for (const [kind, data] of Object.entries(parseAll())) writeFileSync(resolve(DATA_DIR, `${kind}.json`), fileText(data))
  console.log(`wrote ${DATA_DIR}`)
}
