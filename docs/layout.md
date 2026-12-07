# Where code lives

Every file in `src/` has one home, chosen by what the file is. When a file does two things, it is two files.

`src/index.ts` is the package root: `@crit-fumble/system-rotfs` is the game system itself, `srd52`. Each other module is
also an entry point of the package, by its path under `src/` without its ending
(`@crit-fumble/system-rotfs/rules/combat/combat`). Moving a module changes what a game imports, so a move ships in a new
minor version, and its release notes list each old path beside its new one.

## The homes

| folder | what belongs |
|---|---|
| `src/types/` | every type another file imports, by domain. A file's own types stay with it |
| `src/config/` | fixed data: the SRD's data files and what is read from them, and the tables written by hand |
| `src/utils/` | pure helpers that know no rule: no file system, network or module state |
| `src/rules/` | every rule the system plays, pure or not, by domain |
| `src/index.ts` | the package root: the `GameSystem` the engine plays, put together from the rules |

- `types/` holds a creature's state in play, a character's sheet and the shapes of the SRD's data.
- `config/` holds the SRD's data files (`data/`, written by `tools/srd/`) and the compendium read from them, the coverage
  ledger, what each spell does, the sprite each stat block stands as, the world settings, a Starting Scene's options, the
  ready-made characters, and the lists of abilities and sizes. The compendium and the sprites read their files from beside
  them as they load; nothing reads the environment.
- A list of every member of a union is typed by that union, written out in `types/` (the engine's `EveryOf`), so a list
  that leaves a member out or misspells one does not compile.
- `utils/` names each file for what it does, never `helpers.ts`.
- `rules/` has a folder a domain: `character/`, `combat/`, `magic/`, `equipment/`, `movement/`, and `documents/` (a
  character or a stat block as Foundry's dnd5e system keeps its Actors and Items).

The rules hold one piece of module state: the decider the engine sets while a player's choices are asked
(`rules/combat/prompts.ts`), which is why they sit above `utils/`.

`tools/srd/` is not published: it reads the SRD's text and writes `src/config/data/`.

## Imports point down

```
types  <  config  <  utils  <  rules  <  index.ts
```

A file imports its own layer and the layers below it. A type-only import counts: it is still a dependency on the layer it
names. Code two layers share belongs in the lower one. The domains of `rules/` import one another. A test or a fixture is
in the layer of the file beside it, and imports what that file may.

Import by a relative path with its `.ts` ending (`../combat/checks.ts`); the build writes each as `.js`. Import the engine
by the module that holds a name (`@crit-fumble/core-engine/utils/dice`). A comment names a file by its path from `src/`
(`rules/combat/checks.ts`).

## One file, one size

A file over 400 lines becomes a folder: `foo.ts` becomes `foo/foo.ts`, with its parts beside it. There is no `index.ts`
but the package root, and no barrel: import a part by its own name. 800 lines is the hard cap.

A module exports only what it holds, never a name from another module, so each name has one path to import it by.

## Tests

Each kind of test has one home, and reaches only as far as its home allows.

- **A unit test** proves one file. It sits beside it: `foo.ts` is tested by `foo.test.ts`, and by `foo.<aspect>.test.ts`
  when it has more than one. It imports what `foo.ts` may import, its own layer and the layers below, so a rule's test
  plays through other rules and builds a character with `rules/character/characters.ts`, never through the package root.
- **An integration test** proves several files together, through the highest of them. It sits beside that file, named
  `foo.integration.test.ts` (or `foo.<aspect>.integration.test.ts`); one that plays the whole system through `index.ts`
  sits beside `index.ts`.
- **End-to-end tests** drive a running process as its user does. The system runs in no process of its own: a game that
  plays it tests it end to end.
- **A fixture** several tests share sits beside the file it stands for, as `foo.fixture.ts` (or `.json`).

The parsers' test is `tools/srd/parse.test.ts`, and the layout check's sits beside it in `scripts/`. `npm test` runs the
layout check (below), then `node --test` over `src/**/*.test.ts`, integration tests included (they need nothing outside the
process), `tools/**/*.test.ts` and the check's own test. The build leaves every test and fixture out of `dist/`, so none
is published.

## How it is enforced

- `scripts/check-layer-order.mjs` reads every file in `src/` and fails on:
  - an import that points up a layer, a test's included;
  - a util that does I/O, uses the network or the page, imports above `utils/` or holds module state;
  - a `process.env` read anywhere;
  - a module that exports a name another module holds;
  - an `index.ts` but the package root;
  - a file over 400 lines, and any over 800;
  - a test or a fixture whose name does not start with the name of the file beside it;
  - a module that imports a test or a fixture.

  It also fails on a top-level entry of `src/` that its layer list does not name, and on an import it cannot resolve.
- `scripts/check-layer-order.test.mjs` shows the check failing on each break.
- Every rule holds at zero: there is no list of exceptions. `npm test` runs the check first, in CI as well.

## Moving a file

Move it with its tests in one commit, and change nothing else in that commit, so `git diff -M` shows a rename and import
lines. A file the coverage ledger names for where a rule plays is renamed in the ledger in the same commit.
