# The public API, `lysark/api`

Step 16 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-03: the
engine has one door for code outside its core, `lysark/api`, and robotics goes through it.
Lectures, the student file and the panel don't change: the demo and the test course build to
within a few bytes of before (the names the bundler picks).

## The two doors

- **`lysark/api`** (`src/api.ts`) is the public door. Course code (steps 17 and 18) will import
  this alone, and the engine's tags version it (below).
- **The internal door** (`src/api-internal.ts`) is what the engine's own modules use besides it:
  the compiler's checks and hooks for a module's compile half, and the editor's hooks for its
  editor half. It isn't in package.json's `exports` and it is outside the versioning promise.

Robotics (`src/robotics/`) imports the engine through these two files only, and
`src/robotics/boundary.test.ts` fails on any other import of the engine from robotics' code,
type merges included. Its tests may still build the engine's parts directly (a motion system,
the features) to run robotics as the page does. Packages robotics uses on its own (three.js's
Collada loader and geometry utilities, urdf-loader, uPlot) it imports as before.

## What is in it

What robotics needed when it moved, and nothing designed ahead of a user, as the proposal says:

| Group | Values | Types |
| --- | --- | --- |
| three.js | `THREE` | |
| a scene | `PID`, `PidChannel`, `buildStage`, `disposeSceneGraph`, `channelNamed` | `SceneModule`, `SceneInstance`, `GainDefaults`, `PidParams`, `PidChannelOptions` |
| colours and words | `themeColor`, `themeFont`, `sceneColor`, `inLanguage` | |
| a module's page half | `createSlider` | `EngineModule`, `EngineHost`, `Feature`, `Features`, `SlideEntry`, `WidgetBuilder`, `WidgetBuilders`, `WidgetContext`, `WidgetHandle`, `Slider`, `SliderOptions` |
| a compiled slide | | `CompiledSlide`, `SlideTargets`, `WidgetSpec`, `WidgetSpecs` |

`src/api.test.ts` pins these names, so adding, removing or renaming one fails it until the list
is changed too, and the list's change is the reminder of which tag the release needs.

`THREE` is the engine's own three.js. Code that takes three.js from the API draws with the
three.js the engine was tested with, and its objects are the ones the engine's renderer knows;
a course doesn't install three.js itself. Robotics takes it from the API too.

A module adds to the compiled slide's types by declaration merging, through the door: robotics'
`src/robotics/types.ts` has `declare module '../api'` and adds its widgets to `WidgetSpecs` and
its `trajectory` to `CompiledSlide`. A course's widgets will do the same with
`declare module 'lysark/api'`. (Checked: the merge goes through the re-export; through a module
that doesn't re-export the types it fails.)

## Where `lysark/api` comes from

package.json's `exports` has `"./api": "./src/api.ts"` (and `"./package.json"`, as packages
commonly give it). Once a package has `exports`, only the paths listed there can be imported
from it; nothing imports any other path from lysark today (the engine, the AIS2105 course and
the extension were checked), and `bin` is not affected.

The build (`vite.config.ts`) maps the name `lysark/api` to this engine's `src/api.ts` wherever
the importing file is. A course's code and the engine therefore share one copy of every engine
module: one `MotionSystem`, one three.js. A unit test checks that `lysark/api` is that file.

The step's other tests: `stays-out.test.ts` now follows re-exports (`export … from`), so a
compile half that took a value from `lysark/api` would be seen to bring three.js along; the
compile half takes types only from it, and its values from the internal door.

## The versioning rule

The engine is released as tags, `vMAJOR.MINOR.PATCH`, and a course pins one. For `lysark/api`:

- **a major tag**: an export is removed or renamed, or what one takes or gives changes in a way
  that can break code using it (a parameter added without a default, a type narrowed, a field
  removed from a type the API hands out);
- **a minor tag**: an export is added, or something it takes or gives grows in a way that
  doesn't break code (an optional parameter, a field added to a type the engine hands out);
- **a patch tag**: a fix that changes none of the names or types.

The internal door and everything else under `src/` are outside the promise and may change in
any release. Lectures and course files (slides, `lysark/*.yaml`, `custom.css`) keep the
promises they already have, unchanged by this step.

Since the API hands out three.js, an update of three.js is part of it. three.js renames and
removes things in most of its releases (its migration guide lists them), so the proposed rule
is: an update of three.js is a major tag when its migration guide lists a removal or a change
in what the engine's three.js hands out, otherwise a minor tag, and its release note names the
new three.js version. This is on the author's list (2026-12-03): the alternative is to treat
three.js as outside the promise, which is simpler but lets a three.js update break a course's
code in a minor tag.

## How course code is type-checked (for the author to decide)

Course code doesn't exist yet (step 17 brings course scenes), so nothing is built here; what is
decided now is the way. Facts found on 2026-12-03:

- Vite only strips the types: the build never checks them. A type error shows when the code
  runs, in `lysark check` or in the panel.
- If a course's `tsc` reads the API as source (`src/api.ts`, as `exports` points today), it
  type-checks the engine's own files too, under the course's settings: an experiment showed
  `tsc` reports errors in a `.ts` file inside `node_modules` (`skipLibCheck` only skips `.d.ts`).
  The course would then need every type package the engine's code uses, and the engine's
  compiler settings.
- Declarations for the API alone are small: `tsc --emitDeclarationOnly` from `src/api.ts` gives 19
  files, 29 KB, and they refer to no package but `three`.

The proposal: the engine commits those declarations (`types/`, made by a script, with a test
that fails when they are out of date), and `exports` gives them to TypeScript
(`"./api": { "types": "./types/api.d.ts", "default": "./src/api.ts" }`). A course that wants its
code type-checked then adds `typescript` and `@types/three`, pinned to the engine's versions, as
its own dev dependencies (about 24 MB and 3.7 MB; course CI's `npm ci` installs them too, from
its cache, and could then check the course's code on each push), and the engine gives it a
`tsconfig` to extend. Writing lectures still needs nothing installed. The other ways: the engine moves
`typescript` and `@types/three` to its dependencies (every course install gets 28 MB more,
those that only write lectures too), or course code isn't type-checked at all.
