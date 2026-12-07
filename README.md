# cfg-system-rotfs

**Realms of the Fifth System**: Crit-Fumble's 5e-compatible game system, published as `@crit-fumble/system-rotfs`. It plays
the rules of the System Reference Document 5.2.1 behind the `GameSystem` interface of `@crit-fumble/core-engine`
(`cfg-core-engine`), so any game built on that engine plays them without knowing one: making characters, moving on a grid
and across country, actions and Reactions in rounds and turns, conditions, spells, rests, mounted combat, and Foundry dnd5e's
Actors and Items, read and written.

```ts
import { srd52 } from '@crit-fumble/system-rotfs'
```

Each module is also its own entry point, by its path under `src/` without its ending. It installs from GitHub Packages,
which asks for a GitHub login even for a public package (see cfg-core-engine's README).

## The SRD's data

The rules data is read from the SRD 5.2.1 itself. `npm run srd:extract -- <SRD_CC_v5.2.1.pdf>` writes its text to
`tools/srd/srd.txt`; `npm run srd:parse` applies the hand corrections in `tools/srd/fixes.json` and writes one JSON file to
each kind in `src/config/data/`. `tools/srd/parse.test.ts` checks the committed files are what the parsers write, so they
are never edited by hand. `src/config/coverage.ts` is the ledger of which rules play, partly or as text only.

## Develop

Node 24 or later. With a GitHub token for the engine package
(`env "npm_config_//npm.pkg.github.com/:_authToken=$(gh auth token)" npm ci`), then `npm run typecheck`, `npm test` and
`npm run build`. A `v*` tag publishes a release (`.github/workflows/release.yml`).

## License and attribution

The code is AGPL-3.0-only (`LICENSE`). The rules text and data are the SRD 5.2's, under CC BY 4.0:

> This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.
