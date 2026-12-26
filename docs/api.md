# The public API, `lysark/api`

Step 16 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-03: the
engine has one door for code outside its core, `lysark/api`, and robotics goes through it.
Lectures, the student file and the panel don't change: the demo and the test course build to
within a few bytes of before (the names the bundler picks).

## The two doors

- **`lysark/api`** (`src/api.ts`) is the public door. Course code (steps 17 and 18) reaches the
  engine through this alone, and the engine's tags version it (below).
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

What robotics needed when it moved, and what the test course's own scene and widget needed since
(`loadModel` in step 17; `parseBinding` and `readField`, with their types, in step 18), and
nothing designed ahead of a user, as the proposal says. Robotics uses every other value; ten of
the types it doesn't name itself (`PidParams`, `PidChannelOptions`, `EngineHost`, `Features`,
`WidgetBuilder`, `WidgetContext`, `WidgetHandle`, `Slider`, `SliderOptions`, `SlideTargets`), but
each is what one of the values takes or gives, so its shape is promised with that value anyway,
and naming it lets code write it down:

| Group | Values | Types |
| --- | --- | --- |
| three.js | `THREE` | |
| a scene | `PID`, `PidChannel`, `buildStage`, `disposeSceneGraph`, `channelNamed`, `loadModel` | `SceneModule`, `SceneInstance`, `GainDefaults`, `PidParams`, `PidChannelOptions` |
| a course's widget | `parseBinding`, `readField` | `ParsedBinding`, `ChannelField` |
| a course's script | | `Script`, `ScriptEntry`, `ScriptSpec` |
| colours and words | `themeColor`, `themeFont`, `sceneColor`, `inLanguage` | |
| a module's page half | `createSlider` | `EngineModule`, `EngineHost`, `Feature`, `Features`, `SlideEntry`, `WidgetBuilder`, `WidgetBuilders`, `WidgetContext`, `WidgetHandle`, `Slider`, `SliderOptions` |
| a compiled slide | | `CompiledSlide`, `SlideTargets`, `WidgetSpec`, `WidgetSpecs` |

Each name's entry, with its signature or its members, is in
[api-reference.md](api-reference.md), which `api-reference.test.ts` holds to the declarations.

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
with `?inline`, and the build checks every file a course's scene code imports, its own code too:
at most 5 MB, brought with `?inline` or `?raw`, never as an address (`?url`), a worker or a
stylesheet; and what its code asks for as it runs, `import.meta.url`, a worker, `import()`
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
the deck drops (its build came after 20 s, it couldn't be set up, or its `restore()` threw) gets
its `serialize()` once as it is dropped; the engine never calls a scene's `dispose()`. A minor tag. `lysark check` isn't part of
`lysark/api`. A course's own scenes are new in this version, so no scene a course had before can
fail the check, and the engine's own scenes always return their state, so they are restored as
before. A lecture without a course's scene passes as before: the demo and the test and course
lectures were measured first. Two of the rules were the engine's already: a slide without a scene
does no frame work at rest (lysark-design.md §4), and no text is drawn in the 3D scene (§4.2). That
a scene's own timers, listeners and elements may not stay is a new rule, for a course's scenes.

From engine v2.24.0 a course has widgets of its own ([course-widgets.md](course-widgets.md)).
For them `parseBinding` and `readField` read a channel as a slide names it (`joint2.error`), as
the engine's plot does; `WidgetBuilder` takes any spec with a `type`, where it took only the
engine's `WidgetSpec`s; and `WidgetBuilders.add` takes `replace`, which a course's widget is
added with, in the place of the engine's or a module's of its type. A widget whose builder,
`onFrame` or `dispose()` throws no longer takes its slide or the other widgets with it: one whose
builder fails is left out of its slide, one whose `onFrame` or `dispose()` fails stays while the
others run on, and the error names it. A minor tag: names added, a type and a method grown so
that every use before still holds, and a widget that worked works as it did.

From engine v2.28.0 the print theme (the PDF export, and `?theme=print` as its preview) runs the
deck on a clock of its own ([pdf-clock.md](pdf-clock.md)): the `now` a feature is started and
framed with, and the `t` a widget's `onFrame` gets, are that clock's time, not the wall clock's,
and a feature's `frame` and `afterMotion` and a widget's `onFrame` run only while the slide's
motion steps, from when its content is in place until it rests. A minor tag: the types are
unchanged, and the classroom deck is as before. A course can't install a feature yet, and the
engine's and robotics' each time themselves against that `now`; `t` never had a promised origin,
and a widget that draws from its channel shows where the motion came to rest
([course-widgets.md](course-widgets.md)).

From engine v2.29.0 a course has scripts of its own ([course-scripts.md](course-scripts.md)):
`Script` is what a script's code gives as its default export, `ScriptEntry` what its `start` is
called with, and `ScriptSpec` a slide's `script:` as the build checked it, which `CompiledSlide`
has as `script`. A minor tag: names added, and a field added to a type the engine hands out. A
lecture without a script runs as before: its lecture file carries none of it but the runner, and
the demo's PDF, exported from v2.28.0's lecture file and from v2.29.0's by one exporter, is the
same file.

`THREE` is the engine's own three.js. Code that takes three.js from the API draws with the
three.js the engine was tested with, and its objects are the ones the engine's renderer knows;
a course doesn't install three.js itself. Robotics takes it from the API too.

A module adds to the compiled slide's types by declaration merging, through the door: robotics'
`src/robotics/types.ts` has `declare module '../api'` and adds its widgets to `WidgetSpecs` and
its `trajectory` to `CompiledSlide`. (Checked: the merge goes through the re-export; through a
module that doesn't re-export the types it fails.) A course's widgets don't: each names its own
spec, `WidgetBuilder<GaugeSpec>`, which `WidgetBuilder` takes since step 18
([course-widgets.md](course-widgets.md), "Writing one"). A course that took the engine's `plot`
with a spec of its own would otherwise declare `plot` twice with two types, which TypeScript
refuses (TS2717).

## Where `lysark/api` comes from

package.json's `exports` has `"./api"`, whose code is `./src/api.ts` and whose declarations
for TypeScript are `./types/api.d.ts` (from engine v2.22.0, "How course code is type-checked",
below), `"./tsconfig.course.json"` for a course's type-check to extend, and `"./package.json"`,
as packages commonly give it. Once a package has `exports`, only the paths listed there can be
imported from it; nothing imports any other path from lysark today (the engine, the AIS2105
course and the extension were checked), and `bin` is not affected.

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

**A course's workflows.** A course keeps the two workflows it started with (Publish lectures and
Update engine): a course made from the template repo gets its files, not its history, so no later
fix to them reaches it ([template.md](template.md)). What they call is under the same rule (the
author's yes, 2026-12-14):

- the commands `lysark site`, `lysark site-pdf` and `lysark site-status`, and their options;
- `pdfTodo` in `lysark-state.json`, which the workflow reads to decide whether to make PDFs;
- `versions.json`, which a publish leaves on the site and the next one reads back;
- the editor runtime at `_lysark/editor/` on the site, where the VS Code extension loads it;
- Chromium as `npx playwright-core install --with-deps chromium` installs it;
- Node.js 24.

Changing one of them so that a course's workflow stops working is a major tag, and its release
note gives the lines of YAML a course changes. No order of the two keeps every publish working:
the publish that Update engine starts runs the old lines on the new engine, and lines changed
first run on the old one. So the release note also says what that one publish does (fails and
publishes nothing, or what it publishes instead), and a course with a clone can change the lines
and run `npm install github:adamleon/lysark#<tag>` in one commit, as the template repo is
refreshed ([template.md](template.md#keeping-the-template-repo-in-step)). Adding an option or a
field is a minor tag. The release note is the tag's message,
on the engine's [tags page](https://github.com/adamleon/lysark/tags), where a course's README
sends a lecturer to pick a tag. Engine CI holds the engine to it on every push: it makes a course
from `template/`, whose workflows are the ones a new course gets, and runs what they run, a
first publish and a second (`scripts/check-template.mjs`).

Since the API hands out three.js, an update of three.js is part of it. three.js renames and
removes things in most of its releases (its migration guide lists them), so the rule (the
author's yes, 2026-12-03) is: an update of three.js is a major tag when its migration guide
lists a removal or a change in what the engine's three.js hands out, otherwise a minor tag, and
its release note names the new three.js version. Leaving three.js outside the promise would
have been simpler, but would let a three.js update break a course's code in a minor tag.

`@types/three`, three.js's types, which a course that type-checks installs at the version the
engine names ("How course code is type-checked", below), is released on its own: 0.185.1 to
0.185.4 came after three.js 0.185.1, the engine's, with no three.js release between, so the rule
above, which reads three.js's migration guide, can't judge it. The type check is outside the
promise (the author's yes, 2026-12-04): the build applies none of it, so it never changes what a
lecture runs, and any release may change `tsconfig.course.json` (the settings a course's type
check extends), the TypeScript version the engine names, or `@types/three`, its release note
naming each change. `@types/three` moves only when three.js does, to the newest `@types/three`
for that three.js, so the types of what the API hands out change only in a release that says
three.js changed, which the rule above judges; until then the engine keeps 0.185.0. Judged by the
rule above, nearly every TypeScript release would be a major tag, as each lists breaking
changes, for something that changes no lecture.

## How course code is type-checked

Type-checking means a tool reads code before it runs and points out mistakes the build lets
through: a misspelled name, a number where text belongs, an option the API doesn't have. Vite
only strips the types, so the build never checks them: such a mistake shows, if at all, as
something wrong when the code runs. The author left the way to me (2026-12-03, "Choose
yourself"), and it is built as proposed, with step 17: the engine gives declarations for the
API, and a course installs TypeScript only if it wants its code checked. Writing lectures still
needs nothing installed.

**In a course.** One command checks a course's own code (from engine v2.23.0; the author left
the tools around the check to me, 2026-12-04):

```sh
npx lysark typecheck
```

It finds `typescript` and `@types/three` where Node finds them from the course: in its
`node_modules`, or a workspace's above it. It holds them to exactly the versions the engine's
`package.json` has in its `devDependencies` (TypeScript 6.0.3 and `@types/three` 0.185.0 in
engine v2.22.0). When either is missing or of another version, it checks nothing and says the
line that installs them as the course's dev dependencies, so the course's CI has them too:

```sh
npm install --save-dev --save-exact typescript@6.0.3 @types/three@0.185.0
```

So after the Update engine workflow moves the engine (it moves only the engine), the next
`lysark typecheck` says when three.js's types must move too: they must be those of the three.js
the engine hands out. The workflow needn't install them itself.

What it checks depends on whether the course has a `tsconfig.json`:

- With none, it checks the code in `lysark/` with the engine's `tsconfig.course.json`. A course
  with no `.ts` or `.js` file there passes with nothing installed: none as TypeScript reads the
  folder, into linked folders, past names starting with `.`, `node_modules` and `.min.js`.
- With one, it checks what that file names, with its settings, as `npx tsc` would. A mistake in
  the file is named with its line, and a file that names no code fails (TS18003). This is the
  file to write, which also lets VS Code show each mistake as the code is written:

```json
{ "extends": "lysark/tsconfig.course.json", "include": ["lysark"] }
```

It says what `tsc` says, in its order, and fails:
`lysark/scenes/parts.ts(38,46): error TS2554: Expected 1 arguments, but got 2.` As with `tsc`, a
syntax mistake holds back the rest until it is fixed, so one typo isn't buried under what follows
from it. It writes in colour when `tsc` would: in a terminal, with `FORCE_COLOR` and not
`NO_COLOR`, or as the `tsconfig.json`'s `pretty` says. When the code is right it says
`no mistakes found in 4 files` (the test course's four: its two scenes, its widget and its
script).

It runs only in a course's folder, the one with its `package.json` and its `lectures/` or
`lysark/` (with a `tsconfig.json`, the `package.json` is enough), and anywhere else it fails
rather than find no code and pass.

It takes about 4 s on the test course. The two packages are about 36 MB in `node_modules`
(`typescript` 24 MB; `@types/three` and what it brings 12 MB, most of it a physics engine's
WebAssembly).

A course's CI installs them with its `npm ci`, and a step running `npx lysark typecheck` after
it checks the code on each push. That step is the course's to add once it has code of its own
(AIS2105 has none yet).

The command is `scripts/typecheck.mjs`. Its test, `scripts/typecheck.test.mjs`, checks courses
made for it, with the engine and the two packages linked into their `node_modules`, as npm
links a local package.

**What the engine gives.**

- `types/`: the declarations of `lysark/api`, made by `scripts/api-types.mjs` from `src/api.ts`
  and the files it takes types from (TypeScript's own declarations, with the engine's
  settings), 24 files that refer to no package but `three`, and to each other by their file's
  name with `.js`, so a course whose `tsconfig.json` resolves modules as Node does (`module`
  `nodenext`) reads them as well as one with the engine's `bundler`. Keep `bundler`, which
  tsconfig.course.json gives, all the same: it is how Vite reads a scene's imports, and not every
  package a course adds is ready for `nodenext`. urdf-loader (0.13.0 and 0.13.1) names its own
  declarations without `.js`, so tsc stops in `node_modules/urdf-loader` (TS2835), which the
  course can't change, and with `skipLibCheck` on its robot would be `any` instead. One more,
  `types/imports.d.ts`, says what a scene brings: a `?inline` import is a string (its `data:` URL),
  a `?raw` one a string (its text). The 25 are 63 KB, committed, and a test
  (`scripts/api-types.test.mjs`) fails when they aren't what `src/` makes now: after changing what
  the API hands out, run `node scripts/api-types.mjs`. The same test type-checks the test courses'
  scene code against them, and requires the mistakes in a file of its own to be found, under
  `bundler` and, for that file, under `nodenext` too.
- `package.json`'s `exports` gives TypeScript the declarations and Vite the source:
  `"./api": { "types": "./types/api.d.ts", "default": "./src/api.ts" }`. So `tsc` never reads
  the engine's own `.ts` files (it would check them under the course's settings, and need every
  type package the engine uses), and a course needs none but three's.
- `tsconfig.course.json`: the engine's own rules (strict, JavaScript allowed beside TypeScript)
  but for the two about unused names, which would fail a scene half written; every `.d.ts`
  checked (`skipLibCheck` off), the course's own and the ones it reads, so a mistake in one is
  said rather than taken as `any`; `types: ["three"]`, so a course that hasn't installed
  `@types/three` is told so at once ("Cannot find type definition file for 'three'") rather than
  have three.js and everything typed with it taken as `any`; and `resolveJsonModule`, so a
  `.json` file's data is typed. A course whose code wants `import.meta.env` typed adds Vite's
  `importMeta.d.ts` beside three in its own `tsconfig.json`,
  `"compilerOptions": { "types": ["three", "vite/types/importMeta.d.ts"] }`, not `vite/client`:
  that declares the `?inline` and `?raw` imports again, and with every `.d.ts` checked the two
  collide in files the course can't change (TS2300, "Duplicate identifier"). `lysark/api` types
  those two already, and the others `vite/client` declares (`?url`, `?worker`, a stylesheet) the
  build refuses.
- Engine CI type-checks the test course's code this way, with `lysark typecheck` and the engine
  installed from its packed tarball, as a course has it.

**The build doesn't apply it.** Vite's esbuild would read the `tsconfig.json` nearest a scene's
code as it makes it JavaScript, and take from it how class fields are made: with none, a field
declared without a value isn't made at all; with `tsconfig.course.json`'s ES2022 target, it is
the instance's own, as JavaScript makes it. So adding the file would change what a scene's code
does, and a copy of a course without `node_modules` would stop on its `extends`. The engine's
`vite.config.ts` gives esbuild its settings itself, as a string, so the transform that makes a
course's code JavaScript reads no `tsconfig.json`: a course's code is made as the engine's own
(`useDefineForClassFields`), with the file or without it (vite-config.test.ts). Loading
`vite.config.ts` itself, esbuild still reads the `tsconfig.json` in the folder `lysark` runs in,
and applies nothing from it; where its `extends` can't be found, as in the engine's test course,
which has no `node_modules/lysark`, it warns `Cannot find base config file
"lysark/tsconfig.course.json"`, which changes nothing built.

## What a course can't do yet

The author's rule (2026-12-03, lysark-v2.md section 8): their own scenes, widgets and scripts
stay in the engine repo, written against `lysark/api` as if a course had written them, and what
they need is added to the API. Robotics' page half and its scenes already take everything from
`lysark/api`. Two of its files still take from the internal door, and each marks something a
course can't do yet; `src/robotics/boundary.test.ts` holds the list, so it only shrinks:

- `src/robotics/compile.ts`, the compile half: the `trajectory:` slide key, checked at build
  time, and the six robotics widgets' checks, with `isFiniteNumber` and `isMapping`. A course's
  widgets get their checks from the `.yaml` beside them, as `plot` does (step 18,
  [course-widgets.md](course-widgets.md)); robotics' six could move onto that form once a
  description has a parameter that is one of a few words and one that is a list
  ([course-widgets.md](course-widgets.md), "Not yet"). A slide key of a course's own has no plan
  yet. A course's script (engine v2.29.0, [course-scripts.md](course-scripts.md)) is a slide's
  code with settings described in `.yaml`, but `trajectory:` can't become one yet: its ends are
  maps of joints or names of poses, and it has a setting of a few words, which a description
  can't say (a setting is text, a number, a range or a channel); its six widgets read and drive
  its state, which a script has no way to share with widgets; and the panel changes its ends in
  place as a pose is saved (`inPlace`, `src/compiler/slide-keys.ts`), which a script's settings
  don't.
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
