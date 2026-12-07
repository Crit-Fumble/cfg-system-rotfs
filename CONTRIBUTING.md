# Contributing

Changes come in as pull requests into `next`: one review, squashed. Before opening one, run `npm run typecheck`,
`npm test` and `npm run build`, and add tests for what you change. Every rule cites the SRD 5.2.1 section it plays, and quotes
it from the data in `src/config/data/`, never from memory or another edition. A rule the SRD does not have is not added.

Where each file goes, and where its tests sit, is in `docs/layout.md`.
