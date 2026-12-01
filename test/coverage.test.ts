import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { COMPENDIUM } from '../src/compendium.ts'
import { KIND_DEFAULT, LEDGER_ENTRIES, coverageOf } from '../src/coverage.ts'

const SYSTEM_DIR = resolve(import.meta.dirname, '../src')
const kinds = COMPENDIUM.kinds.map(kind => kind.id)

test('every entry the coverage ledger names is in the compendium, and every row but text only says where it plays', () => {
  for (const { kind, id, coverage } of LEDGER_ENTRIES) {
    assert.ok(COMPENDIUM.entries(kind).some(entry => entry.id === id), `${kind}/${id} is not an SRD entry`)
    assert.ok(coverage.status === 'text' || coverage.where, `${kind}/${id} says where it plays`)
  }
  for (const kind of Object.keys(KIND_DEFAULT)) assert.ok(kinds.includes(kind), `${kind} is a kind`)
})

test('every file the ledger names for where a rule plays is a file of the 5e system', () => {
  const rows = [...LEDGER_ENTRIES.map(each => each.coverage), ...Object.values(KIND_DEFAULT)]
  for (const where of new Set(rows.map(row => row.where).filter(where => where !== undefined))) {
    assert.ok(existsSync(resolve(SYSTEM_DIR, where)), `srd52/${where}`)
  }
})

test('a partly played entry says what is missing, and an entry not named takes its kind\'s default or is text only', () => {
  for (const { kind, id, coverage } of LEDGER_ENTRIES) if (coverage.status === 'partial') assert.ok(coverage.note, `${kind}/${id}`)
  assert.equal(coverageOf('glossary', 'telepathy').status, 'text')
  assert.equal(coverageOf('monsters', 'goblin-warrior').status, 'partial')
  assert.equal(coverageOf('glossary', 'dash').status, 'played')
  assert.ok(COMPENDIUM.entries('spells').every(entry => entry.coverage), 'the compendium carries each entry\'s coverage')
})
