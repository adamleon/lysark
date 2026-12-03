# The public API, `lysark/api`

Step 16 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-03: the
engine has one door for code outside its core, `lysark/api`, and robotics goes through it.
Lectures, the student file and the panel don't change: the demo and the test course build to
within a few bytes of before (the names the bundler picks).

## The two doors

- **`lysark/api`** (`src/api.ts`) is the public door. Course code (steps 17 and 18) will reach
  the engine through this alone, and the engine's tags version it (below).
- **The internal door** (`src/api-internal.ts`) is what the engine's own modules use besides it:
  the compiler's checks and hooks for a module's compile half, and the editor's hooks for its
  editor half. It isn't in package.json's `exports` and it is outside the versioning promise.
  Since the author's rule of 2026-12-03, each use of it is something a course can't do yet, to
  be closed by giving courses the same means (below, "What a course can't do yet").

Robotics (`src/robotics/`) imports the engine through these two files only, and
`src/robotics/boundary.test.ts` fails on any other import of the engine from robotics' code,
type merges included. Its tests may still build the engine's parts directly (a motion system,
the features) to run robotics as the page does. Packages robotics uses on its own (three.js's
Collada loader and geometry utilities, urdf-loader, uPlot) it imports as before.

## What is in it

What robotics needed when it moved, and nothing designed ahead of a user, as the proposal says.
Robotics uses each value; ten of the types it doesn't name itself (`PidParams`,
`PidChannelOptions`, `EngineHost`, `Features`, `WidgetBuilder`, `WidgetContext`, `WidgetHandle`,
`Slider`, `SliderOptions`, `SlideTargets`), but each is what one of the values takes or gives, so
its shape is promised with that value anyway, and naming it lets code write it down:

| Group | Values | Types |
| --- | --- | --- |
| three.js | `THREE` | |
| a scene | `PID`, `PidChannel`, `buildStage`, `disposeSceneGraph`, `channelNamed`, `loadModel` | `SceneModule`, `SceneInstance`, `GainDefaults`, `PidParams`, `PidChannelOptions` |
| colours and words | `themeColor`, `themeFont`, `sceneColor`, `inLanguage` | |
| a module's page half | `createSlider` | `EngineModule`, `EngineHost`, `Feature`, `Features`, `SlideEntry`, `WidgetBuilder`, `WidgetBuilders`, `WidgetContext`, `WidgetHandle`, `Slider`, `SliderOptions` |
| a compiled slide | | `CompiledSlide`, `SlideTargets`, `WidgetSpec`, `WidgetSpecs` |

`src/api.test.ts` pins these names, so adding, removing or renaming one fails it until the list
is changed too, and the list's change is the reminder of which tag the release needs. It reads
the names from `api.ts` with TypeScript's parser, and `api.ts` therefore holds only two forms,
`export * as X from` and `export [type] { … } from`; any other statement there
(`export type * from`, an `export interface`), wherever it sits on its line, fails the test,
since it could add names the test can't list.

Since 2026-12-03 the host a module is installed with also says whether the page is being made
into the PDF (`EngineHost.printing`), so a feature that moves on its own can hold one pose there,
as the trajectory does (docs/features.md, "In the PDF"). A field added to a type the engine
hands out: a minor tag.

From engine v2.22.0 `Features` has `moving()`, whether a feature moves channels on purpose,
which the camera asks before it stops following an anchor (docs/features.md). A method added to
a type the engine hands out: a minor tag.

From engine v2.21.0 a scene's `SceneInstance` needs to name in `defaults.joints` and
`defaultGains` only what differs from how its channels are built: once `build()` returns, the
scene manager fills in every other channel, with the setpoint and the gains it was built with
(lysark-design.md §4.3), by assigning new objects to the two properties. They must therefore be
writable, as the type has always declared them; an instance that is frozen, or has them as
getters only, fails as its scene is built. A minor tag: the type is unchanged, and code that
already named every channel sees the same defaults.

From engine v2.22.0 a scene's code failing doesn't stop the deck: a `build()` that throws or
rejects, or returns a promise that hasn't settled after 20 s, or a `restore()` that throws,
leaves its slide shown without the scene, with a note saying why; a `serialize()` that throws
leaves the slide the deck goes to shown without a scene, with the note naming the scene
([course-scenes.md](course-scenes.md), "A scene that fails"). The 20 s are the one new limit: a
build that returns a promise must settle within them (one that returns its scene at once is
never timed). A minor tag: the types are unchanged, and a scene that worked works as it did.

From engine v2.22.0 `disposeSceneGraph` frees what every kind of three.js object holds on the
GPU, not only meshes, lines and points: sprites, instanced, skinned and batched meshes, shadow
materials, textures in uniform arrays and structs, and those an object holds itself
([course-scenes.md](course-scenes.md), "Freed and counted"). A minor tag: it frees more, and
keeps the CPU data as it did.

From engine v2.22.0 `loadModel` reads a model a course's scene brings, a .glb or .stl imported
with `?inline`, and the build checks every file a course's scene code imports: at most 5 MB,
brought with `?inline` or `?raw`, never as an address (`?url`), a worker or a stylesheet; and
what its code asks for as it runs, `import.meta.url`, a worker, `import()`
([course-scenes.md](course-scenes.md), "Files a scene brings"). A minor tag: a name added, and a
course's own scenes are new in this version, so no scene a course had before brings a file the
build now refuses.

From engine v2.22.0 `lysark check` fails a lecture whose scene leaves something behind when the
deck leaves it: a frame loop, an interval or a timeout of its own still running, a listener on the
window or the document, an element in the page, an object in the 3D world outside its root; or
whose scene draws text into a texture ([course-scenes.md](course-scenes.md), "What else a scene
leaves"). A scene stops what it starts in `serialize()` and starts it again in `restore()`, which
the engine now calls each time the deck comes back to the scene, whatever `serialize()` returned
(not after one that threw); before, it skipped `restore()` when that was `undefined`. A scene
built but never shown (its build came after 20 s, or its objects couldn't be added) gets its
`serialize()` once as it is dropped. A minor tag. `lysark check` isn't part of
`lysark/api`. A course's own scenes are new in this version, so no scene a course had before can
fail the check, and the engine's own scenes always return their state, so they are restored as
before. A lecture without a course's scene passes as before: the demo and the test and course
lectures were measured first. Two of the rules were the engine's already: a slide without a scene
does no frame work at rest (lysark-design.md §4), and no text is drawn in the 3D scene (§4.2). That
a scene's own timers, listeners and elements may not stay is a new rule, for a course's scenes.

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

The build gives the name `lysark/api` this engine's `src/api.ts` wherever the importing file is
(`vite-plugin-api.ts`, in both of `vite.config.ts`'s modes). A course's code and the engine
therefore share one copy of every engine module: one `MotionSystem`, one three.js. It takes two
settings, each for one way of running:

- an alias, for an engine run from a checkout against a course that has its own installed engine
  (the engine's dev server on a course's lecture, lysark-v2.md section 4): without it the
  course's code would get the course's pinned copy, two engines and two three.js;
- leaving `lysark/api` out of the dev server's pre-bundling (`optimizeDeps.exclude`), for the
  usual case, the engine installed in the course's `node_modules`: there the alias's target is a
  file in `node_modules`, which `lysark dev` would otherwise pre-bundle for the course's import
  into a copy of its own, while the engine's own files import the source. (Found by the review
  of step 16; `lysark build` does no pre-bundling, so the student file was never affected.)

`vite-plugin-api.test.ts` runs a dev server on a stand-in engine in both arrangements and checks
that the course's `lysark/api` and the engine's own `./api` are one module; the same test checks
that the stand-in makes two copies without the plugin, so it tests what it says. Inside the
engine the name resolves without the plugin too (the package names itself, and `exports` lists
`./api`), so `vite-config.test.ts` asks Vite's resolver, with the real config in both modes, from
a file in a folder outside the engine, and checks the exclude.

The step's other tests: `stays-out.test.ts` now follows re-exports (`export … from`) and the
name `lysark/api`, and reads the statements with TypeScript's parser rather than a pattern, so
a compile half that took a value from the API would be seen to bring three.js along. The
compile half takes types only from it, and its values from the internal door. (Taking a value
from `lysark/api` by name there also fails at once in Node: the build's config loader resolves
the name itself, to this engine's `src/api.ts`, and leaves that file to Node, which can't run
it: Node 20 doesn't load `.ts`, and Node 24 strips the types but can't resolve the file's
extensionless imports, such as `./engine/pid`.) The boundary test also fails on an
`import.meta.glob` in robotics' code, which could reach any engine file unseen.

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
removes things in most of its releases (its migration guide lists them), so the rule (the
author's yes, 2026-12-03) is: an update of three.js is a major tag when its migration guide
lists a removal or a change in what the engine's three.js hands out, otherwise a minor tag, and
its release note names the new three.js version. Leaving three.js outside the promise would
have been simpler, but would let a three.js update break a course's code in a minor tag.

## How course code is type-checked

Type-checking means a tool reads code before it runs and points out mistakes the build lets
through: a misspelled name, a number where text belongs, an option the API doesn't have. The
author left the way to me (2026-12-03, "Choose yourself"), and it is the proposal below:
declarations for the API in the engine, and TypeScript in a course only if that course wants its
code checked. It is built with step 17, against the test course's first scene code, so the
declarations and the course's settings are tried on real course code rather than designed
ahead of it. Facts found on 2026-12-03:

- Vite only strips the types: the build never checks them. A type error shows, if at all, as
  something wrong when the code runs (`lysark check` and the panel see what throws; a misspelled
  option or a string where a number belongs may just do the wrong thing).
- If a course's `tsc` reads the API as source (`src/api.ts`, as `exports` points today), it
  type-checks the engine's own files too, under the course's settings: an experiment showed
  `tsc` reports errors in a `.ts` file inside `node_modules` (`skipLibCheck` only skips `.d.ts`).
  The course would then need every type package the engine's code uses, and the engine's
  compiler settings.
- Declarations for the API alone are small: `tsc --emitDeclarationOnly` from `src/api.ts` gives 19
  files, 29 KB, and they refer to no package but `three`.

The way: the engine commits those declarations (`types/`, made by a script, with a test
that fails when they are out of date), and `exports` gives them to TypeScript
(`"./api": { "types": "./types/api.d.ts", "default": "./src/api.ts" }`). A course that wants its
code type-checked then adds `typescript` and `@types/three`, pinned to the engine's versions, as
its own dev dependencies, and the engine gives it a `tsconfig` to extend. That is about 35 MB:
`typescript` 24.3 MB, and `@types/three` 1.8 MB with 8.8 MB of packages it brings along (a
physics engine's WebAssembly, 7.5 MB, most of it). Course CI's `npm ci` installs them too, from
its cache, and could then check the course's code on each push. Writing lectures still needs
nothing installed. The other ways were: the engine moves `typescript` and `@types/three` to its
dependencies (every course install gets those 35 MB, those that only write lectures too, and
course CI on every push), or course code isn't type-checked at all, so a lecturer finds such
mistakes only when a slide shows something wrong.

## What a course can't do yet

The author's rule (2026-12-03, lysark-v2.md section 8): their own scenes, widgets and scripts
stay in the engine repo, written against `lysark/api` as if a course had written them, and what
they need is added to the API. Robotics' page half and its scenes already take everything from
`lysark/api`. Two of its files still take from the internal door, and each marks something a
course can't do yet; `src/robotics/boundary.test.ts` holds the list, so it only shrinks:

- `src/robotics/compile.ts`, the compile half: the `trajectory:` slide key, checked at build
  time, and the six robotics widgets' checks, with `isFiniteNumber` and `isMapping`. A course's
  widgets get their checks from the `.yaml` beside them, as `plot` does (step 18); robotics'
  six can move onto that form then. A slide key of a course's own has no plan yet: step 18's
  course scripts, with their settings described in `.yaml`, are the likely way, and how a
  trajectory would look as one is for step 18 to show.
- `src/robotics/editor.ts`, the editor half: the drag of the robot's tool in the panel, by IK.
  A course's code reaches the panel with the course's editor build (step 7), but it has no
  editor hook. Not scheduled; it is a proposal for when a course scene needs it.

## Models a course's scene brings (step 17)

Course scenes want model loaders: robotics' own robots need three.js's Collada loader, which
`THREE` doesn't include (three.js keeps its loaders in `three/addons`), and the engine loads STL
and GLB models for scene files (`src/scene/models.ts`). Step 17 asked whether the API hands out
loaders or the engine's model loading. Decided: the engine's model loading, as `loadModel`, for
STL and GLB, so a course's models are checked as a scene file's are and read the same way, a
GLB's textures from the file itself (three.js's GLTFLoader would give them `blob:` addresses,
which a lecture file can't have). Other formats a scene reads with three.js's loaders from
`three/addons`, which are the engine's copy, as robotics does: the API doesn't hand them out
([course-scenes.md](course-scenes.md), "Files a scene brings").
