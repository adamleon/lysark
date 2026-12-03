# The type check: browser code and the build's own files

The author said yes to `@types/node` on 2026-12-03, and it was built the same night (ade29f4).
This is dev tooling only: courses and student files are unchanged. An earlier version from
2026-11-27, never merged, had this note; it is rewritten here for what main has.

## What it checks

`npm run typecheck` runs tsc twice, and engine CI's Typecheck step runs that same script:

1. `tsconfig.json` checks `src/` as browser code. Its only extra types are `vite/client`.
2. `tsconfig.node.json` checks the `.ts` files at the repository root: the Vite plugins
   (`vite-plugin-*.ts`), `vite.config.ts`, and the root tests (`*.test.ts`), 14 files today.
   It extends `tsconfig.json`, so the rules are the same. It adds Node's types for the build's
   own code, and keeps `vite/client` for `import.meta.glob` in `theme-tokens.test.ts`. On the
   way it also reads the 46 `src/` files those files import, directly or through others, with
   Node in view.

A new file at the root is checked without touching the config, if its name fits one of the
three patterns. The config keeps the base's `lib`, DOM included, because the `src/` files the
build imports also run in the browser. The second run takes about 2.6 s.

## Node's types

They come from the dev dependency `@types/node` 24.19.2, on the 24 line to match CI's Node 24,
and bring one package along, `undici-types`. Courses don't get either: npm never installs the
dev dependencies of a package that is itself a dependency. Vite's and Vitest's optional
`@types/node` peer uses the same copy.

What matters is that the package is installed. Vite's own types refer to Node's, so the root
files see Node's globals even without the `node` entry (checked: the second run without it
finds no error). Before `@types/node` was installed, tsc never read the root files at all:
only the first config existed. Vitest runs the root tests, but it strips the types without
checking them. A run from a scratch config on 2026-11-26 found 38 errors there, all from the
missing Node types.

## Why two configs

With `"node"` in `tsconfig.json`, Node's globals (`Buffer`, `process`, `require`) would
type-check inside `src/`. That code runs in the browser and from `file://`
(lysark-design.md §9), where those globals don't exist. With two configs, a `Buffer` in `src/`
is a type error. Checked on 2026-12-03 with a file in `src/` that used `Buffer` and `process`:
both are errors.

Nothing in the `src/` program brings Node's types in today. If a later Vite or Vitest does,
through types that `src/` or its tests import, the guard is lost without a word. The fix then
is to leave `src/**/*.test.ts` out of `tsconfig.json` and check those files in
`tsconfig.node.json`, since the tests run in Node anyway.

## Not covered

`bin/lysark.mjs` and `scripts/*.mjs` are JavaScript. The second run reads the three scripts the
root files import (`scripts/lectures.mjs`, `media-pieces.mjs`, `site.mjs`) for their types,
but `checkJs` is off, so none of them is checked.

## A course's code

A course's own scene code is checked another way, with declarations of `lysark/api` the
engine commits (`types/`) and settings it gives to extend (`tsconfig.course.json`), by the
TypeScript the course installs itself if it wants its code checked: [api.md](api.md), "How
course code is type-checked". Engine CI's "Type-check the test course's code" step does it on
the test course, installed as a course is. `npm run typecheck` doesn't read `types/`: the test
`scripts/api-types.test.mjs` holds them to what `src/` makes.
