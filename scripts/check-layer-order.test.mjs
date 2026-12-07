/**
 * check-layer-order.mjs — the layout rules, each held at zero.
 *
 * The check is only worth having if it fails when it should: on a break of any rule, on a folder nobody classified, on an
 * import it cannot place, and on a scan that found nothing. Each of those is a way for a structural guard to go green
 * while guarding nothing, so each has a case here. It runs the real script over a fixture tree (CFG_LAYERS_SRC), so it
 * tests the shipped code path rather than a copy of it.
 */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'check-layer-order.mjs')

/**
 * A tree that obeys docs/layout.md: rules over utils over config over types, the package root over the rules, a rule that
 * holds module state, a test and a fixture beside their file, and a test of a util that uses the config below it.
 */
const CLEAN = {
  'types/grid.ts': `export type Vec = { x: number; y: number }\n`,
  'config/grid.ts': `export const ORIGIN = { x: 0, y: 0 }\n`,
  'utils/grid.ts': `import type { Vec } from '../types/grid.ts'\nimport { ORIGIN } from '../config/grid.ts'\nexport const at = (v: Vec) => v.x - ORIGIN.x\n`,
  'utils/grid.test.ts': `import { at } from './grid.ts'\nimport { ORIGIN } from '../config/grid.ts'\nat(ORIGIN)\n`,
  'rules/scene.ts': `import { at } from '../utils/grid.ts'\nlet decider = null\nexport const scene = at\nexport const decide = (d) => { decider = d }\n`,
  'rules/scene.fixture.ts': `export const SCENE_AT = { x: 2, y: 2 }\n`,
  'rules/scene.test.ts': `import { scene } from './scene.ts'\nimport { SCENE_AT } from './scene.fixture.ts'\nscene(SCENE_AT)\n`,
  'index.ts': `import { scene } from './rules/scene.ts'\nexport const system = { scene }\n`,
}

/** Runs the checker over a fixture tree: its combined output and exit code. */
function runChecker(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'layers-fixture-'))
  try {
    const src = path.join(dir, 'src')
    for (const [rel, body] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(src, rel)), { recursive: true })
      fs.writeFileSync(path.join(src, rel), body)
    }
    try {
      const out = execFileSync('node', [SCRIPT], { encoding: 'utf8', env: { ...process.env, CFG_LAYERS_SRC: src }, stdio: ['ignore', 'pipe', 'pipe'] })
      return { code: 0, out }
    } catch (error) {
      return { code: error.status ?? -1, out: `${error.stdout ?? ''}${error.stderr ?? ''}` }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Asserts the checker fails on a tree, naming `id`. */
function failsNaming(files, id) {
  const { code, out } = runChecker(files)
  assert.equal(code, 1, out)
  assert.ok(out.includes(id), out)
}

/** A file of exactly `n` lines. */
const lines = (n) => `${Array.from({ length: n }, (_, i) => `export const v${i} = ${i}`).join('\n')}\n`

describe('check-layer-order: the layer order', () => {
  test('passes a tree that obeys every rule', () => {
    const { code, out } = runChecker(CLEAN)
    assert.equal(code, 0, out)
    assert.ok(out.includes('nothing breaks docs/layout.md'))
  })

  test('fails on an import that points up a layer, naming both files', () => {
    failsNaming({ ...CLEAN, 'config/bad.ts': `import { scene } from '../rules/scene.ts'\nexport const again = scene\n` }, 'config/bad.ts -> rules/scene.ts')
  })

  test('counts a type-only import', () => {
    const held = `import type { scene } from '../rules/scene.ts'\nexport type Held = typeof scene\n`
    failsNaming({ ...CLEAN, 'types/scene.ts': held }, 'types/scene.ts -> rules/scene.ts')
  })

  test('fails on a test that goes through a layer above the file beside it', () => {
    const up = `import { at } from './grid.ts'\nimport { scene } from '../rules/scene.ts'\nat({ x: 1, y: 1 }); scene({ x: 0, y: 0 })\n`
    failsNaming({ ...CLEAN, 'utils/grid.test.ts': up }, 'utils/grid.test.ts -> rules/scene.ts')
  })

  test('lets an integration test beside the package root go through it', () => {
    const whole = `import { system } from './index.ts'\nsystem.scene({ x: 0, y: 0 })\n`
    const { code, out } = runChecker({ ...CLEAN, 'index.play.integration.test.ts': whole })
    assert.equal(code, 0, out)
  })

  test('fails on a rule that imports the package root', () => {
    failsNaming({ ...CLEAN, 'rules/root.ts': `import { system } from '../index.ts'\nexport const root = system\n` }, 'rules/root.ts -> index.ts')
  })

  test('ignores packages and paths that leave src/', () => {
    const version = `import pkg from '../../package.json'\nimport { z } from 'zod'\nexport const all = [pkg, z]\n`
    const { code, out } = runChecker({ ...CLEAN, 'config/version.ts': version })
    assert.equal(code, 0, out)
  })
})

describe('check-layer-order: nothing passes by not being looked at', () => {
  test('fails on a top-level folder LAYERS does not name', () => {
    const { code, out } = runChecker({ ...CLEAN, 'widgets/thing.ts': `export const thing = 1\n` })
    assert.equal(code, 1)
    assert.match(out, /^ {2}widgets$/m)
  })

  test('fails on a file directly in src/', () => {
    const { code, out } = runChecker({ ...CLEAN, 'loose.ts': `export const loose = 1\n` })
    assert.equal(code, 1)
    assert.match(out, /^ {2}loose\.ts$/m)
  })

  test('fails on an internal import that resolves to no file', () => {
    const lost = `import { nope } from '../config/missing.ts'\nexport const lost = nope\n`
    failsNaming({ ...CLEAN, 'rules/lost.ts': lost }, 'rules/lost.ts imports ../config/missing.ts')
  })

  test('fails on an import without its .ts ending, which names no file', () => {
    failsNaming({ ...CLEAN, 'rules/bare.ts': `import { at } from '../utils/grid'\nexport const bare = at\n` }, 'rules/bare.ts imports ../utils/grid')
  })

  test('fails when the scan finds no internal imports at all', () => {
    failsNaming({ 'config/grid.ts': `export const ORIGIN = { x: 0, y: 0 }\n` }, 'The scan is broken')
  })
})

describe('check-layer-order: the rest of docs/layout.md', () => {
  const breaks = [
    ['a util that reads a file', { 'utils/read.ts': `import fs from 'node:fs'\nexport const read = () => fs.readFileSync('x')\n` }, 'utils/read.ts'],
    ['a util that fetches', { 'utils/get.ts': `export const get = () => fetch('/x')\n` }, 'utils/get.ts'],
    ['a util that reads the page', { 'utils/title.ts': `export const title = () => document.title\n` }, 'utils/title.ts'],
    ['a util that holds state', { 'utils/counter.ts': `let n = 0\nexport const next = () => ++n\n` }, 'utils/counter.ts'],
    [
      'a util with a cache',
      { 'utils/cache.ts': `const seen = new WeakMap<object, number>()\nexport const has = (o: object) => seen.has(o)\n` },
      'utils/cache.ts',
    ],
    ['a util that imports above utils', { 'utils/up.ts': `import { scene } from '../rules/scene.ts'\nexport const up = scene\n` }, 'utils/up.ts'],
    ['an env read', { 'config/port.ts': `export const port = () => process.env.PORT\n` }, 'config/port.ts'],
    [
      'a re-export from another module',
      { 'rules/again.ts': `export { at } from '../utils/grid.ts'\n` },
      `rules/again.ts: export … from '../utils/grid.ts'`,
    ],
    ['a re-export of an imported name', { 'rules/again.ts': `import { at } from '../utils/grid.ts'\nexport { at }\n` }, 'rules/again.ts: export { at }'],
    ['an index file', { 'rules/index.ts': `export const all = 1\n` }, 'rules/index.ts'],
    ['a file over 400 lines', { 'rules/long.ts': lines(401) }, 'rules/long.ts'],
    ['a test beside no file of its name', { 'utils/lost.test.ts': `import { at } from './grid.ts'\nat({ x: 0, y: 0 })\n` }, 'utils/lost.test.ts'],
    ['a fixture beside no file of its name', { 'rules/lost.fixture.ts': `export const LOST = 1\n` }, 'rules/lost.fixture.ts'],
    [
      'a module that imports a fixture',
      { 'rules/uses.ts': `import { SCENE_AT } from './scene.fixture.ts'\nexport const uses = SCENE_AT\n` },
      'rules/uses.ts -> rules/scene.fixture.ts',
    ],
    [
      'a module that imports a test',
      { 'rules/uses.ts': `import './scene.test.ts'\nexport const uses = 1\n` },
      'rules/uses.ts -> rules/scene.test.ts',
    ],
  ]
  for (const [name, extra, id] of breaks) {
    test(`fails on ${name}`, () => failsNaming({ ...CLEAN, ...extra }, id))
  }

  test('fails on a file over 800 lines, naming the cap', () => {
    failsNaming({ ...CLEAN, 'rules/huge.ts': lines(801) }, 'rules/huge.ts (801 lines, past the 800-line cap)')
  })

  test('reads a ReadonlySet table and an error type in utils/ as pure', () => {
    const extra = {
      'utils/kinds.ts': `export const KINDS: ReadonlySet<string> = new Set(['a'])\nexport class KindError extends Error {}\n`,
    }
    const { code, out } = runChecker({ ...CLEAN, ...extra })
    assert.equal(code, 0, out)
  })

  test('does not count a name that is only a property, a binding or a comment', () => {
    const extra = {
      'utils/named.ts':
        `// reads process.env and document in config\n` +
        `export const named = (o: { fetch: number; document: string }) => o.fetch + o.document.length\n`,
    }
    const { code, out } = runChecker({ ...CLEAN, ...extra })
    assert.equal(code, 0, out)
  })

  test('names a test for an aspect by the file beside it', () => {
    const { code, out } = runChecker({ ...CLEAN, 'utils/grid.edges.test.ts': `import { at } from './grid.ts'\nat({ x: 0, y: 0 })\n` })
    assert.equal(code, 0, out)
  })
})
