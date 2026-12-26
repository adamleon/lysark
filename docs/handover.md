# Lysark — handover

Snapshot for resuming after a context clear. Direction, work order, and the backlog
are in [docs/lysark-v2.md](lysark-v2.md); how the runtime works is in
[docs/lysark-design.md](lysark-design.md); working style and the working agreement
are in the repo-root [CLAUDE.md](../CLAUDE.md).

## Where the project is (2026-11-29)

**Step 3 is done (2026-11-29), and with it the steps of [lysark-v2.md](lysark-v2.md).** The
course's `SETUP.md` is rewritten for the extension (github.dev, or desktop VS Code with a clone
and no Node), editor item 5 (adding assets in the panel) is parked in section 7, and extension
0.4.3 is on the Marketplace. Next: the author's review of the proposed work order for Lysark for
others (below); the editor panel aids H and C are its steps 4 and 5. Also open: the
pendulum's shadow fix (5267707) is on main and not tagged, and goes out with the next engine
release; and step 1's check of `SETUP.md` on a second computer, when one is available.
The paragraphs below, up to "Answered, to build", are the history up to here.

**Lysark for others (2026-11-30).** The author wants Lysark usable by other lecturers (goal 6 in
lysark-v2.md section 2): themes, layouts such as two columns, video and audio, their own scenes
and scripts through an API, custom renders, a logo, H and the 16:9 stage, and robotics as a
module of its own. The author answered the questions this raised on 2026-11-29 and 2026-11-30;
the proposed work order, steps 4 to 19, is in
[lysark-for-others-proposal.md](lysark-for-others-proposal.md). Overnight on 2026-11-30, as the
author asked ("Start at point 4 and work your way down the list"), steps 4, 5, 6, 8 and 11 and
step 9's links were built, each with its note (stage.md, layouts.md, logo.md, links.md,
robotics.md); lysark-v2.md section 6 lists what each covers and what waits for the author
(step 7's theme format and course setting file, and with it 10; video and audio).

**Engine v2.15.0 and extension 0.4.4 (2026-11-30).** The author answered the overnight questions
the same morning: the easy theme is a YAML file, one course setting file (`lysark/course.yaml`),
yes to the offline check's `blob:` exception for video, `split` and the logo choices are good
for now, the loading indicator is decided after seeing it live, the classroom is measured later,
yes to the release, and step 7 next. The release has the overnight work and the pendulum's shadow
fix; the extension's only change is the logo on the panel's loading pages. Next: CI builds
`lysark-0.4.4.vsix`, the author uploads it and moves the course with Update engine (0.4.3 and
0.4.4 both work with v2.15.0: the engine makes its stage itself, and the loading page is the
extension's own). Engine CI passed on the release commit 3bba602 (run 46380076015, its `vsix`
artifact 50,030 bytes). The tag waits for the author: the session's permission check refused
pushing it, so the author runs `git tag v2.15.0 3bba602` and `git push origin v2.15.0`.

**Step 7's first part (2026-11-30):** a course's own folder `lysark/` with the course setting
file `course.yaml` and its one setting so far, `language` (en, the default, or nb), for the
engine's own words: the robotics widgets' buttons and default titles, the page's `lang`, and
the course site's index page. The editor runtime is built with the course's files, and course CI
rebuilds every lecture when `lysark/` changes; engine CI builds a test course (`test/course`).
How it works: [course-files.md](course-files.md). AIS2105 needs `lysark/course.yaml` with
`language: nb` before it moves to an engine with this, or its widgets' words turn English.

**Step 7's second part (2026-11-30), which finishes step 7:** the theme. `lysark/theme.yaml`
names colours (`'#rrggbb'`) and fonts (text, headings, code), from the engine's dark or light
palette (`base`), with the PDF's colours under `print:`; the build checks it and adds its CSS to
the end of the engine's stylesheet. `lysark/custom.css` is loaded last, with the files it names
built in. Each theme name is its CSS token (`accent` is `--accent`), so the tokens named after
lecture content were renamed (`--bg` to `--background`, `--cheese` to `--accent-2`, and five
more, no colour changed; theme-tokens.test.ts fails on a token used and not defined), and
`--surface`, `--link` and the three font tokens are new. The plots' labels use the text font.
A review of both parts (four readers, each finding checked by a second agent) found six real
problems, all fixed: on Windows the theme was dropped without a word when the course was opened
with another letter case than the disk's (`cd c:\users\...`), as Vite's ids have the disk's case;
custom.css's `:root` tokens lost to the palettes' and theme's more specific rules, though the note
said custom.css wins (the rules now have their conditions in `:where()`, so the order decides); in
the VS Code panel, VS Code's own stylesheet set the body's font and coloured inline code; an image
custom.css names from outside `lysark/` became a file in the editor runtime, which the panel
can't show (every image is built in now); a font value with an unclosed bracket, comment or quote
swallowed the rules after it; and the note was wrong about what `accent` colours and that a
course without the files looks as before (its robotics widgets' words turn English).

**After step 7 (2026-11-30):** the author's answers: the course logo goes in the lower right
corner, the link colour is fine, tag v2.16.0. They also saw the start-up logo in the top left
corner on reload. That was `lysark dev`, where two things were wrong: the course plugin asked Vite
to watch course files that don't exist, which in dev made the deck fail to load for any course
without course.yaml (the engine's demo included; the build and CI never run dev), and the
start-up screen's styles came with the scripts, so it was unstyled until they ran. Both fixed:
the plugin watches the folder itself, and the start-up screen's styles are in index.html
([logo.md](logo.md)). `scripts/check-dev.mjs` opens `lysark dev` in engine CI for the demo and the
test course, and fails on the old code.

**Engine v2.16.0 (2026-11-30)**, on the author's yes ("tag v2.16.0"): step 7, its review's fixes
and the `lysark dev` fix; the extension stays 0.4.4. AIS2105 has `lysark/course.yaml` (language:
nb) since 46bdf97, so Update engine keeps its words. Tagged v2.16.0 (5e56863) after engine CI
passed (run 46395089208, with the new `lysark dev` check).

**The course logo (2026-11-30), the rest of step 8:** `lysark/logo.svg` (or .png, .webp, .jpg) in
the lower right corner of every slide, 28 px high, the slide counter moved to its left; hidden on
a small stage (under 600 × 500), where the content needs the corner. How it works:
[course-files.md](course-files.md), "The course logo". Released as v2.17.0.

**Step 9's second part, video and audio (2026-12-02):** `<video>`, `<audio>` and `![…](x.mp4)`
in slides.md; MP4 and WebM video, M4A, MP4 and WebM audio (MP3 waits for Firefox ESR). Each file
is stored in the lecture file in pieces of 8 MiB of base64 after the page's script, so no string
comes near a browser's ceiling; the page joins a file into a `blob:` when a slide first shows it,
pauses it when the slide is left. `media-limit` in course.yaml, 100 MB by default. The offline
check allows the media `blob:`s (the author's yes) and fails on a file its browser can't decode;
the PDF shows a frame and a note; the panel a placeholder. How it works: [media.md](media.md).
The test course has four small clips recorded in the browser (no ffmpeg here: Chromium's recorder
records no canvas frames headless, Firefox's does). Released as v2.17.0.

**Step 10, the renderer's settings (2026-12-02):** `render:` in theme.yaml for the course and in a
scene file for its slides: `tone-mapping` (none, the default, or three.js's others), `exposure`,
`shadows` (on or off) and `pixel-ratio` (the cap, 2 before). Each is a `--render-*` token; a
slide's scene file's settings go over the course's when the slide is shown
(`SceneLayer.setRender`). The defaults are the look before. How it works:
[render-settings.md](render-settings.md). Released as v2.17.0.

**Step 12, the scene catalogue (2026-12-02):** a description beside each engine scene
(`src/robotics/scenes/arm.yaml` beside `arm.ts`: its joints in order with their limits, its
anchors, the anchors objects can hang on), read by `vite-plugin-scenes.ts` and handed to the
compiler through `src/scenes/catalogue.ts`, in place of registry.ts, joints.ts, anchors.ts and
all.ts. `lysark check` compares each scene a lecture runs with its description; engine CI builds
and checks `test/course/lectures/every-scene`, which runs all four scenes. The robotics line's
list is down to 11. How it works: [scene-catalogue.md](scene-catalogue.md). Released as engine
v2.18.0.

**Step 13, the feature hook (2026-12-02):** the camera, anchored labels and `idle:` are features
(`src/engine/features.ts`, `src/features/`) that start when a slide is entered and stop when it
is left, and work at fixed points in each frame. A slide's widgets are built by type
(`src/overlay/widgets.ts`). The trajectory, its timing, samples and traces, and its six widgets
are robotics' own (`src/robotics/trajectory/`), installed as a module (`src/robotics/runtime.ts`)
that comes with the lecture's deck. The robotics line's list is down to 4. A check lecture,
`test/course/lectures/trajectories`, with its probe `scripts/check-trajectories.mjs`, runs in
engine CI. Every lecture compiles to the same slides as before, and the PDFs differ from step 12's
only as two exports of one build do. How it works: [features.md](features.md). Released as
engine v2.18.0.

**Step 14, the registries (2026-12-02):** layouts (`src/engine/layouts.ts`), slide keys
(`src/compiler/slide-keys.ts`: the engine's `idle:`, robotics' `trajectory:`) and widget types
(`src/compiler/widget-checkers.ts`) are lists the engine and its modules fill. Robotics is a
module in three halves: `compile.ts` (its slide key and six widget checks, for the compiler),
`runtime.ts` (the page) and `editor.ts` (the IK step of the tool ring, for the panel); its types
join the engine's by declaration merging (`src/robotics/types.ts`). Plot is described in
`src/overlay/widgets/plot.yaml`, from which the compiler makes its check, the path course
widgets will take. A lecture's file carries a module or a described widget's builder only if
its slides use it: the demo carries none of robotics' page half (its arm scene comes by name,
as any scene). The editor asks the slide keys whether a slide moves the robot
(`src/editor/slide-motion.ts`). The robotics line's list is empty. Every lecture compiles to the
same slides as before; one check is stricter, a plot's `label` must be text. Reviewed after it
landed: a module's key can't take a field the compiler writes (`title`, `effective`, ...), and
tests now pin plot's messages, the plot spec against plot.yaml, and the packages the compile
halves stay clear of. How it works: [registries.md](registries.md), [widgets.md](widgets.md).
Released as engine v2.18.0 on the author's yes (2026-12-02: "tag it and go for step 15"), with
steps 12 and 13; the extension stays 0.4.4.

**Step 15, named looks (2026-12-02):** `look:` is the fifth render setting, for a course in
theme.yaml (or the token `--render-look`) and for a scene in its scene file; a slide that names
one is pointed to its scene file. The looks are `toon` (`src/scene/looks/toon.ts`: each lit
material swapped for a toon twin while a frame draws, four bands over the angle to the key
light), `outline` (`outline.ts`: an inside-out hull on each solid mesh, welded so it doesn't open
at hard edges, a fixed 2 px on the stage) and the two together, `toon outline`. Every frame draws
through one place, `src/scene/look-slot.ts`: a look changes the scene only while it draws, and
its run frees what it made when the scene is put away. Before the looks: `lysark check` counts
the shader programs a scene leaves (15.1); the 3D view reads its colour tokens through
`sceneColor`, which says in the console when three.js can't read one (15.2); the stage's lights,
the floor's shadow and the pendulum's parts take their colours from new tokens, at the same
pixels (15.3). A check lecture, `test/course/lectures/looks`, with its probe
`scripts/check-looks.mjs`, runs in engine CI. On the way, the camera's per-frame anchor follow
was made quiet (15de23f), as its warnings made the new probe fail on a busy machine: see the
proposal below, which it settles another way. Every lecture compiles to the same slides; the
PDFs differ only as two exports of one build do. A review of the step found the outline's lines thin
or missing where it matters most: its normals were weighted by area, which left a long box's ends
almost no line (the pendulum's column top); a URDF's boxes and cylinders, unit ones scaled to size,
had their corners leaned by the stretch, which thinned their lines; and its push wasn't measured in
pixels. All three are fixed: the normals are weighted by angle, taken on the shape as it is seen,
and the push is measured on screen. The fix costs the KUKA some specks (looks.md). The review also
found a look's error said once a page instead of each time the slides change to the look, a slide
key named `constructor` or `toString` adding Object's source to its error, and tests that checked
less than they said. A second review found the pixel push turned backwards behind the camera, CAD
slivers turning the KUKA's corner normals, thin plates sharing one stretched shape, and the stretch
cache throwing out shapes it was drawing; all fixed, the last three with unit tests (the push is in
the shader, which no unit test runs). A third found the sliver rule taking a thin rod's sides too,
which left a long rod no line along its length; fixed, with the KUKA's corners unchanged, and a
fourth made that fix measure a needle against its shape's size, not its distance from the model's
origin, which a re-centred KUKA showed. How it works: [looks.md](looks.md). Released as engine
v2.19.0.

**After step 15 (2026-12-03):** the author's answers: the look names and `toon outline` are
fine; CLAUDE.md's colour rule now says the scenes' lights and materials read their tokens with
`sceneColor()`, in the wording proposed. The PDF export's race is fixed (the author's yes): the
export waits for the slide to be entered (`engine.entering`, src/engine/slide-engine.ts) before it
waits for the motion, and `motion.settled()` turns false as soon as a target moves, not at the
next frame's step, so a slide entered between frames isn't taken for settled. Three exports of
one build, before and after: the demo's damping-regimes, objects and split pages differed by up
to 3.4, 7.2 and 6.0 % of the page and now by 0.015 % at most, the trajectories lecture's compare
page by up to 0.5 % and now not at all. What still differs is slides that don't settle within the export's 4 s (idle, the
overshoot and pendulum-swing slides, agilus-joint after the idle slide) and a looping
trajectory's dwell (proposal below). The arm has the colours its URDF names (the author's "it's
probably fine" to changing 8 of the demo's PDF pages): urdf-loader set each `<color rgba>` as
linear light, while the file writes sRGB, as RViz shows it, so its graphite drew as #818690
instead of #383d47; `urdfColorsFromSrgb` (src/robotics/urdf-colors.ts) converts each material
once after `parse`. The arm's yellow is now the pendulum's (`--part-signal`). The KUKA is
unchanged: its colours come from its Collada files, which three.js's loader converts itself. The
outline is a theme's name, `outline` (the author's yes), and a warm mid grey (#8f8896) on the dark
screen palette, where near-black hid the silhouette of anything dark; near-black on the light
palette and in the PDF (looks.md, "The colour").

**The author's answers on 2026-12-03 (01:00):** keep the camera's quiet follow (15de23f) and
drop the `stop()` alternative, which wouldn't have covered the frames while the next scene is
built (a slide's features stop only once the next slide is entered); yes to `@types/node`; and
build all the step 13 and 14 proposals, then go on down the work order, deciding as I go and
keeping a list of what is the author's to decide. Type-checking the root plugins is done:
`@types/node` 24.19.2 (the Node 24 that CI runs, pinned to a release older than two weeks) is a
dev dependency, which courses don't get (npm never installs a dependency's dev dependencies),
and `tsconfig.node.json` covers `vite-plugin-*.ts`, `vite.config.ts` and the root tests;
`npm run typecheck` and engine CI run both configs. It found no error. How it works is in
[typecheck.md](typecheck.md).

**The step 13 and 14 proposals, built (2026-12-03):** each its own commit with its note, checked
by the unit tests, the check lectures and the browser gate (engine CI's checks, check-dev and
the demo PDF twice):
- the anchor names slides and views use are checked by the build, with the line, the closest
  name and the list (docs/scene-files.md, "Anchor names are checked too");
- leaving an `idle:` slide puts back the setpoints its sweep started from, at the next slide's
  start in that scene, except for channels that slide sets (docs/features.md, idle and "The
  order"); the check lecture's `after-idle` slide checks it;
- a trajectory with `dwell: 0` shows its labels once the camera has arrived: the trajectory
  feature reports `moving()` while it plays (docs/features.md, "Still");
- the trajectory's small bugs: the curve's and the comparison's markers show the time along the
  leg, under `time` and `auto`; the joints graph's marker shows s under `time` too; the
  comparison toggle starts afresh on every slide, and the scene shows the first robot solid
  (docs/features.md, "The trajectory's widgets"); and `compare`'s `label` is its title
  (docs/widgets.md, the robotics widgets). The task-space
  comparison's ghost stays a proposal: it is unreachable;
- the running deck's errors show in the panel's banner with the slide they happened on, and the
  frame loop says each slide's errors again (docs/editor-host.md, "The banner").

The choices made on the way, and the PDF changes they bring, are on the author's list for the
morning, with step 16.

**Step 16 and its review (2026-12-03):** the public API, `lysark/api` ([api.md](api.md)), with
robotics going through it. A review in five parts (the runtime, the panel's errors, the
compiler's checks, the API, the docs against the code), each finding then checked by a second
agent trying to refute it, found nothing wrong in the runtime or the compiler's checks, and:
- in `lysark dev`, with the engine installed in a course, a course's `lysark/api` would have
  been pre-bundled into a second copy of the engine; `vite-plugin-api.ts` leaves it out of the
  pre-bundling, and a test runs a dev server on a stand-in engine to show one copy;
- the tests of the API's name, its pinned names and the stays-out rule didn't test all they
  claimed; each now fails when its rule is broken (checked by breaking it);
- a scene that fails to build for a slide passed over on the way to another is put in the
  panel's banner as the next slide's error, and the failed change of scene leaves the next slide
  shown wrong; a first fix in the slide engine only hid it, and was dropped on review; the fix
  was a proposal (a failed change of scene), unreachable until course scenes, and is built with
  step 17's second part;
- docs: the type-check proposal's sizes (35 MB, not 28), the channel-name proposal put back in
  the list below (it went with the anchor bullet), and three wrong pointers.

**Engine v2.19.0 (2026-12-03)**, on the author's "Tag and push as you feel": all of step 15
(v2.18.0 has none of it) and the fixes after it, the step 13 and 14 proposals and step 16.
Before it, the local browser gate (21 checks) passed on the final branch, and engine CI passed
on the release commit 4764a4d (run 47015669134). The extension stays 0.4.4, and the course
stays on v2.14.1 until the author moves it (the course repo's Update engine workflow, from its
Actions tab). What moving it changes was checked on a copy of the course: Baneplanlegging
builds with v2.19.0 (36 KB larger, 4,294,782 bytes) and passes `lysark check`, which now also
finds both its scenes as described. Its PDF, made twice with each engine, is the same on the
text slides. Pages 3 and 4 (the `bane` and `ptp` slider slides) now show the robot settled at
`from`: v2.14.1's export photographed them before the slide was entered, with the robot and the
camera still moving, and they differed between its own runs by 2-2.5 %; with v2.19.0 they
vary by 0.003 %. Pages 11 to 14, the four profile slides (`kubisk` to `femteordens`, looping
trajectories), differ between the engines by about as much as each engine's runs differ from
each other (0.1-0.9 %, the open question about a looping trajectory's picture): the curve's
marker, which now shows time, sits near the start of a leg in either picture. Page 15
(`sammenligning`) is the same with both.

**The author's list (2026-12-03, given in the session's last message).**
- **Blocking step 17:**
  - the course-code rule: lysark-v2.md section 8 proposes "scene code", the proposal doc's
    decision 5 "scene, widget and script code";
  - how course code is type-checked (api.md).
- **Also open:**
  - three.js in the versioning rule (api.md);
  - the dependency updates, which are downloads: vite 6.4.6, markdown-it 14.3.3, vite's postcss,
    nanoid and source-map-js, and vitest 4.1.12 in one change; katex 0.19.1 later, with a maths
    PDF check;
  - a looping trajectory's PDF picture (the proposal below).
- **Choices made overnight**, which stand unless the author says otherwise:
  - the trajectory's `moving()`, the curve's marker (time; at 0 on slider slides), the duo's
    first robot solid on entry, `compare`'s label (features.md, widgets.md);
  - the banner's rules (editor-host.md, "The banner");
  - idle's put-back (features.md).
- **The proposals below**, each a yes or no.
- **For the author to do:**
  - move the course to v2.19.0 (now v2.21.0);
  - delete the merged branch `baneplanlegging-lecture` and the worktree `modest-volhard-d22092`
    (local only; its commit is replaced on main, config and docs/typecheck.md).

**The author's answers (2026-12-03, morning)** to that list, recorded in lysark-v2.md
section 8:
- course code: a course may hold scene, widget and script code; the author's own code stays in
  the engine repo, written against `lysark/api` as a course's would be ("exposing api needed as
  if users could have made it for their course"). Robotics' compile and editor halves, the two
  files that still use the internal door, are the list of what a course can't do yet (api.md,
  "What a course can't do yet"), and `boundary.test.ts` holds that list;
- the type-check way was left to me: declarations for the API in the engine, `typescript` and
  `@types/three` in a course that wants its code checked, built with step 17 (api.md);
- yes to three.js in the versioning rule (api.md, CLAUDE.md);
- yes to the dependency updates, done in two commits. vite 6.4.6, markdown-it 14.3.3, vitest
  4.1.12, postcss 8.5.33, nanoid 3.3.20 and source-map-js 1.2.2 (its fix release; 1.2.3 and
  1.2.4 rewrote it the day after) change no student file by a byte, nor any compiled slide.
  katex 0.19.1 renames twenty of its internal classes with a `katex-` prefix and brings its own
  types (`@types/katex` is gone). The compiled maths is the same apart from those renames, and
  the PDF's maths pages are the same within each export's noise. npm audit finds nothing now;
  every version is more than two weeks old (installed with `--before=2026-11-18`);
- yes to holding a playing trajectory's end in the PDF: built (features.md, "In the PDF";
  `EngineHost.printing` in the API).

The choices made overnight stand (no answer), and the proposals below are still open.

**Engine v2.20.0 (2026-12-03)**, on the author's "Tag and push as you feel": the dependency
updates, katex 0.19.1, the trajectory's hold in the PDF and the course-code rule's test. Before
it, the browser checks passed on main (Firefox's editor check headless: headed Firefox failed at
random points this morning, for last night's build too), and the PDFs were made twice. Pages 11
to 15 of Baneplanlegging, its profile and comparison slides, are now the same in both exports
(they differed by 0.25-0.73 %), and show the end of each leg; its other pages are as before. A
review of the hold found the new print-theme check couldn't pass (it sampled before the slide's
text was in, and asked for a marker on a slide without a plot); fixed, and checked to fail with
the hold switched off. The extension stays 0.4.4. Moving the course from v2.14.1 now also brings
these (the Update engine workflow, from the course repo's Actions tab, with `v2.20.0`).

**The author's answers (2026-12-03, late morning)** to the proposals: the choices made
overnight stand; yes to every joint having a default (the fix "from the idle fix") and to idle
holding still in the PDF; yes to checking channel names at build time, with how to treat
agilus-duo's `ghost_` channels left to me; the failed change of scene is built with step 17;
the rest of the proposals stay. Robotics' `label` check wasn't understood, so it is asked again,
in plain words (it stays below). Built, each its own commit with its docs:
- 7a0d43c, every joint has a default: right after a scene is built, the engine fills its
  `defaults.joints` with each channel's setpoint as built, and its default gains the same way,
  under what the scene says itself (`fillDefaults`, src/engine/scene-manager.ts; lysark-design.md
  §4.3). Every slide then sets every joint, so a slide looks the same however it is reached:
  Baneplanlegging's `tittel` reached backward sweeps around 0 again. Idle's put-back and the
  editor's fallbacks for a joint no slide names are gone with it. A test compares every slide of
  a small lecture with idle, trajectories and two scenes with its deep link, arriving from every
  other slide three ways (straight, through a slide without a scene, after a trajectory), poked
  or not (src/robotics/trajectory/arrival.test.ts); it fails without the fill.
- 53d3c8b, idle holds still in the PDF: in the print theme each channel `idle:` sweeps stays at
  its sweep's centre, and idle doesn't count as moving, so the export photographs a still robot
  and an idle slide's page is the same in every export (features.md, "In the PDF").
  check-trajectories checks it and fails with the hold switched off.
- 1b2d933, channel names checked at build time: every channel a slide names (`joints:`,
  `idle:`, a slider's or plot's `bind:`, an anchored vector's `joints:`, a trajectory's `from:`
  and `to:`) must be one of its scene's, with a "Did you mean" (docs/scene-files.md, "Channel
  names are checked too"). Before, a wrong name only warned in the browser's console, which the
  panel doesn't show. agilus-duo's ghost joints are listed in its description under a new key,
  `channels:`, rather than allowed by their `ghost_` prefix: a name is a channel exactly when the
  description says so, and `lysark check` now fails a description that leaves out a channel of
  its scene. A trajectory's comparison on a scene with no ghost channels is now a build error
  (it warned in the console and moved one robot). Every lecture builds as before.

**Engine v2.21.0 (2026-12-03)**, on the author's "Tag and push as you feel": the three changes
above, and what two reviews of them found (the line a misspelled name in a YAML block is
reported at, a comparison's two errors, stale notes on idle in the PDF), in 7c1a824 and cbbfe1e.
Before it, the release gate passed on main: the unit tests, `lysark check` on every lecture,
the editor check in Chromium and Firefox (headless), the test course's checks, check-dev, and
the PDFs made twice. The last fixes change no lecture's file by a byte, and the editor and dev
checks passed again on them. Baneplanlegging (4,298,784 bytes, 206 more) passes `lysark check`,
and its PDF is v2.20.0's but for page 1, `tittel` (0.9 %): its idle robot now holds still, and
the page is the same in both exports (v2.20.0's two differed by 0.16 %). The demo's idle pages,
1 and 11, are held the same way. Its pages 4 (`overshoot`, whose arm still rings when the
export's 4 s wait runs out), 10 (the swinging pendulum) and 12 differ between any two exports,
as they did with v2.20.0. The extension stays 0.4.4. Moving the course from v2.14.1 now brings
these too (the Update engine workflow, with `v2.21.0`).

**The author's answers (2026-12-03, after v2.21.0)**: "yes to 18, yes to the camera fix, start
step 17" (lysark-v2.md section 8); 18 is the robotics `label` question above. Built, each its own
commit with its docs:
- 441cf67: robotics' six widgets (`curve`, `path`, `toggle`, `transport`, `compare`,
  `jointgraph`) want their `label` as text, as a plot does: a list or a mapping stops the build
  with "slides: slide N <type> label must be text" ([widgets.md](widgets.md)). No lecture changes.
- 1057066: a camera flight whose anchor a feature keeps moving (idle, a playing trajectory)
  follows it for 2 s at most, then comes to rest and hands the view back
  ([features.md](features.md)). It fixes the test course's idle slide, whose labels waited for a
  camera that never arrived; the PDF doesn't change. A review found the 2 s counted a long first
  frame in full (a robot built just before the slide), so the follow was cut short on a slow
  machine: a frame now counts as 0.1 s at most, as the trajectory's does.

Step 17 (course scenes) starts, in five parts, each its own commit with its note: course scenes
found and built; a scene whose build fails; `lysark check` freeing and counting what a course
scene makes; size limits for a course scene's files; type-checking course code.
- Part 1, course scenes found and built ([course-scenes.md](course-scenes.md)):
  `<course>/lysark/scenes/<name>.ts` with `<name>.yaml` beside it, read by
  `courseScenes` and merged with the engine's by `mergeScenes` (vite-plugin-scenes.ts); a
  description says `course: true`, and `sceneCodePath` finds its code in the course's folder for
  the lecture's deck and the editor runtime. Decided on the way, as plain defaults: every `.ts`
  directly in the folder is a scene and needs its `.yaml` (and the other way round), so a
  forgotten description is an error rather than a scene that silently isn't there; shared code
  goes in a subfolder; a course scene with an engine scene's name wins with a warning in the
  build log and a GitHub Actions annotation (`ciWarning`, scripts/ci-note.mjs).
  `resolve.dedupe: ['three']` gives course code the engine's three.js, and `lysark check` fails on
  three.js's "Multiple instances" warning, tried both ways on a stand-in course with its own
  three.js. The test course's `cart` scene is in every-scene, so engine CI checks it built as a
  course builds it, in `lysark dev`, and in the editor runtime. Messages say "a scene of the
  engine's or the course's" where they said "engine scene". The demo's lecture file is byte for
  byte as before. A review found, and the next commit fixed: `cart.TS` passed the check and then
  failed to import on Linux (it is now an error naming the file); a folder named `models.yaml`
  crashed the build and a link to a scene's file was missed by the check (the check and the
  reading now use one list of files, a link counting as its file); the replacement warning named
  `arm.yaml` for an `arm.yml`; and the editor runtime registered every scene, so one course
  scene with a wrong `id` stopped the panel for every lecture (it now registers the scenes the
  lecture runs, `scenesRun`, as a lecture file does). Two docs quoted messages wrongly. Left as
  it is, written down in course-scenes.md: a course scene that throws as it is imported stops
  the panel for every lecture, as the panel imports every scene.
- Part 2, a scene that fails ([course-scenes.md](course-scenes.md), "A scene that fails"): the
  scene manager's transition catches a scene that can't be brought in or put away, sweeps what
  was active, removes the snapshot, hides the canvas, and crosses a boundary next
  (`boundaryNext`, which replaces `virgin`); it rejects with an error naming the scene
  (`sceneFailure`), and remembers a failed build or restore (`failed`) so the next slide of the
  scene fails at once. The slide engine enters the slide without its scene, keeps the error as
  `failure` (the PDF export stops on it) and rejects with `SlideSceneError`, which carries the
  slide's number so the editor panel's banner names the right slide (`errorSlide`'s `of`).
  main.ts shows the note (src/overlay/scene-note.ts, `.scene-note` in styles.css). Decided on
  the way, as plain defaults: the slide is shown without its scene and with a note in the
  course's language, not a blank page or a modal; a build that waits gets 20 s
  (`BUILD_TIMEOUT_MS`) and one that doesn't wait is never timed, so a heavy scene on a slow
  machine isn't failed for its work; a failed scene isn't tried again until the page loads
  again; a `serialize()` that throws still frees the scene and fails the transition, so the
  error is seen where it happens; `lysark check` and the export wait 30 s for a slide's scene
  and fail one that takes longer, working or waiting, though the deck never times a build that
  doesn't wait. scripts/check-failed-scene.mjs checks it in engine CI on
  `test/failing-course`, whose `broken` scene waits 400 ms and fails; its broken slide has a
  joint, a camera, a label, a slider and a plot, all left out without another error. The engine's
  camera, labels, idle, trajectory and widgets already did nothing without a scene. This builds
  the proposal from the review of the panel's errors, a failed change of scene. Its review
  found (all fixed, each fix of code with a test that failed before it): a `dispose()` of the scene's own that
  threw in the sweep left the scene half put away, its channels and active scene behind, so the
  sweep now frees the rest and throws after, and putting away frees what it can and fails once;
  the scene before's last frame failing to draw was blamed on the next scene, which was then
  never tried again; the editor panel's joints, objects, camera and pose said "loading" forever
  on a failed slide (their check is one function now, `sceneToEdit`); the note and the busy mark were over the presenter's overview and help (now
  in the overlay layer, under them); the PDF export said "its scene" of a scene that wasn't the
  slide's; and docs claimed more than was true of the 30 s and of `serialize()`.
- Part 3, its first half, freed and counted ([course-scenes.md](course-scenes.md), "Freed and
  counted"): `disposeSceneGraph` frees what every kind of three.js object holds (sprites;
  instanced meshes' buffers, by their `dispose` event, not `dispose()`, which drops the morph
  texture's CPU data; skinned meshes' bone textures; batched meshes' and lights' textures, as
  textures an object holds itself; shadow materials; uniform arrays and structs), keeping the CPU
  data. `lysark check` counts every WebGL object by wrapping the context's create and delete
  calls (`countGlObjects`), and fails when a slide without a scene has more than before the first
  scene, but for three's lighting table and the shadow map's programs; measured on the demo and
  every test course lecture first, which matched exactly. The count found a three.js 0.185 bug:
  a point light's shadow depth (a `CubeDepthTexture`) is never deleted, a texture each time the
  scene is shown; `freePointShadowDepths` deletes it through the renderer before the sweep. The
  test course's `parts` scene has one of every kind, drawn, in `every-scene`. Decided on the
  way: a render target a scene keeps outside its graph isn't freed by the sweep (the check fails
  on it); the scene frees it itself in `serialize()` (part 3b's review).
- Part 3, its second half, what else a scene leaves ([course-scenes.md](course-scenes.md),
  "What else a scene leaves"): `lysark check` wraps the page's frame callbacks, timers, the
  window's and document's listeners, 2D text drawing and WebGL texture uploads (`watchPage`),
  notes the page just before the first slide (by wrapping `engine.start`), and on the last slide
  without a scene, once the overlay has swapped and the frame loop stopped, fails on anything
  still running (run in a second, an interval alive, a timeout set since and waiting) or left on
  the page since (a window or document listener, added or set as an `on…` property; an element in
  the head, the body or the stage; an object in the 3D world); and on any canvas with text
  uploaded as a texture. Measured first on the demo, the test course's lectures and a copy of the
  course's lecture: all clean. Two things the first measurement found and the check now leaves
  out: the browser automation's own window listeners (only those added from the lecture file's
  code count) and the slide's own content element. The failing test course has a lecture for each
  verdict, `left-running` (`spinner`), `left-on-page` (`litter`) and `left-text`
  (`signboard`), and `left-nothing` (`fan`), which stops its own loop and listeners in
  `serialize()` and starts them in `restore()`; scripts/check-left-behind.mjs, in engine CI,
  requires the check to fail each of the three on its own line alone and to pass the fan.
- Its review found: the engine's own start-up fallback, a 10 s timeout, was never cleared and
  failed a clean lecture whose check reached its last slide without a scene just then (src/main.ts
  clears it as the first slide shows, and a timeout set before the deck starts doesn't count); a
  timeout chain slower than the check's second, `on…` properties and the head went unseen; a
  lecture whose every slide has a scene got no word that this wasn't checked; one lecture for every
  verdict let one verdict fail the file for another; a timer's handler lost its `this`; and the
  docs said a scene's own loop had nothing to stop it, when `serialize()` and `restore()` are
  where a scene stops and starts what it runs. Decided on the way: the engine calls `restore()`
  whatever `serialize()` returned, `undefined` too (it skipped it then), so a scene that keeps
  no state starts again what it stopped; course scenes are new and the engine's own return their
  state, so no scene behaves differently. A hook for a scene's own per-frame code is a proposal
  (lysark-v2.md section 7, "Scene hooks").
- Part 4, files a scene brings ([course-scenes.md](course-scenes.md), "Files a scene brings"):
  `sceneFilesPlugin` (vite-plugin-scenes.ts, `enforce: 'pre'`, since Vite's own resolver answers
  a relative import before a plugin in the usual place, which a first try missed) resolves each
  import of a course's scene code and refuses, naming both files, one over 5 MB, one as an address
  (`?url`, a plain import of a file that isn't code) or a worker, and a model with `?raw`; it
  makes each `?inline` file itself as a `data:` URL (Vite inlines only the types it knows, not
  .glb or .stl), checking a model with the scene file's `checkModel`. The API's `loadModel`
  reads that data: URL with `parseModel`'s own look. Decided on the way: the engine's model
  loading rather than three's loaders in the API (three's GLTFLoader makes a GLB's textures
  `blob:` addresses); other formats through `three/addons` with `?raw`, as robotics does. The
  test course's `parts` scene brings the looks lecture's textured marker this way. Tried: with
  three's GLTFLoader in its place, `lysark check` fails every-scene on a `blob:` request; and in
  `lysark dev` a change to the marker loads the page again (the plugin watches the file).
- What a review of part 4 found, fixed: the check missed a course reached through a link (Vite's
  ids are real paths; a junction to the course turned it off, and `?inline` then failed), the
  course's own code a scene imports outside `lysark/scenes/`, network imports, and what code asks
  for with no import (`new URL(…, import.meta.url)`, `new Worker`, `import()`), which a second
  plugin now refuses after Vite has made the code JavaScript (`this.parse`, so comments don't
  count); `buildLecture` now stops on any file the build makes beside the page. An `?inline` id
  now ends in `.lysark.js`, so Vite's JSON and CSS plugins leave it alone (`.json?inline` failed
  the build), and `load` serves only what an import asked for (any file on disk could be read
  through lysark dev). `?raw` of a file that isn't UTF-8 is refused, and a stylesheet. The reason
  given for refusing `?url` was wrong: the single-file build inlines it, so it worked from disk;
  the real one is that it is an address in dev and a `data:` URL in the lecture file. Decided on
  the way: a model a scene brings is checked for what
  loads offline and fills the graphics card, not for how it would look on the stage (no metallic,
  blended or missing-texture-coordinate refusal, no "material:" advice), as the scene's code owns
  its look (a `brought` look in model-types.ts); its points must be numbers with no unit too; and
  `loadModel` makes a mesh without a material, and an STL's, grey, with shadows, as a scene file's.
  Found on the way: once the parts scene's marker cast a shadow, `lysark check` failed every-scene
  on one texture. three.js 0.185's shadow map draws every caster with materials of its own, gives
  them each caster's texture, but switches their shader only on a version change and keeps the last
  texture when a caster has none, so the next scene's shadow loaded the swept texture again. The
  engine now notes those materials as the renderer draws a shadow with them and frees them before
  each sweep (src/scene/shadow-depths.ts), beside the point-shadow fix of part 3a.
- What a review of part 3b's fixes found, fixed: a scene built but never shown (its build came
  after 20 s, or its objects couldn't be added) kept running what its build started; the engine
  now calls its `serialize()` once as it drops it. `lysark site` led a failed check with its first
  line, "slides stepped", when the verdict was what a scene left; `checkOffline` now gives the
  failing lines as `problems`, and site and `lysark check` lead with the first. The fan example
  turned fast after a key let go while it was put away (`start()` sets its speed). The docs said
  top-level code goes unseen (what keeps running is seen when it runs in the second the check
  watches, or, for a timeout that sets itself again, once it has set itself again since the deck
  started; it belongs in `build()`), that a scene
  whose `serialize()` threw is built anew (it comes back as it was left), that a freed render
  target comes back with its picture (it comes back empty), and listed too little of what the
  check can't see: a one-shot timeout that runs out before the check's last slide, listeners on
  other event targets, observers, `<html>`'s own children. Seeing those is a proposal
  (lysark-v2.md section 7, "What `lysark check` can't see a scene leave").
- Part 5, type-checking a course's code ([api.md](api.md), "How course code is type-checked"):
  `scripts/api-types.mjs` makes `types/`, TypeScript's declarations of `src/api.ts` and what it
  takes types from (23 files, which refer to no package but `three`), and `imports.d.ts` for
  `?inline` and `?raw`; `exports` gives them to TypeScript and the source to Vite; a course
  extends `tsconfig.course.json` and runs the TypeScript it installs itself. Engine CI
  type-checks the test course installed from the packed engine, and `scripts/api-types.test.mjs`
  fails when `types/` isn't what `src/` makes, type-checks both test courses' scene code, and
  requires the mistakes in a file of its own to be found. Decided on the way: the declarations
  are committed rather than made as the package is packed, so a course installing the engine
  from a tag gets them with no build step; `types/**` has LF line ends, since the test compares
  bytes; the course's settings are the engine's but for the two rules about unused names, which
  would fail a scene half written, and `types: ["three"]` (since a review); no declaration for a
  stylesheet, which the build refuses, and a `.json` file's data through `resolveJsonModule`. Found
  on the way: Vite's esbuild read the course's `tsconfig.json` too and followed its `extends` into
  `node_modules` (no longer: see the review below). A `lysark typecheck` command, and a type check
  in the course's CI, are proposals for the author, as is the Update engine workflow installing
  `typescript` and `@types/three` again at the new engine's versions when the course has them.
- What reviews of part 4's and part 3b's fixes found, fixed. `?inline` on the course's own code
  gave the code, unchecked, not its bytes; it gives a `data:` URL now, as for any file. In
  `lysark dev` a file brought with `?inline` or `?raw` was checked only as it was first imported;
  it is checked again each time it loads. A link deeper in `lysark/scenes/` than its top hid the
  code behind it from the check; every link in the course is followed now (but in `node_modules`
  and folders whose names start with a dot). The 5 MB limit didn't
  hold for the course's own code; it does. `new Worker(…)` of a class of the code's own was
  refused; a `?raw` file in UTF-16 was "not text" (the message now says to save it as UTF-8).
  Two of the look checks a brought model skipped were not about looks: a transmission material makes
  three.js keep a render target the size of the view for the rest of the page, and a texture on a
  coordinate set past the fourth gives a shader that doesn't compile; both were refused for a
  brought model too (the first is freed now instead, below). The shadow-map fix heard of the
  materials through `Object3D.prototype.onBeforeShadow`, which a caster with its own (a batched
  mesh) never calls; it now wraps the renderer's `renderBufferDirect`, which draws every shadow, and
  a material whose `dispose()` throws no longer stops the others or the sweep. The check's allowance
  for the shadow map's programs went with it: they are freed now, and the gates show none left. A
  scene whose `restore()` throws is put away with its `serialize()` too; the frozen-instance case of
  that rule is tested and documented; `dispose()`'s doc says the engine never calls it. The check
  leads a deck that didn't start with the page's own error, and names the file a "Failed to load
  resource" is about. The docs overclaimed what the check sees of top-level timers (those that run
  in the second it watches, and a timeout that has set itself again since the deck started) and
  placed the one-shot timeout's boundary too early; the timeouts-by-scene proposal named the active
  scene, which is unset while a scene's `build()` and `restore()` run.
- What a review of part 5 found, fixed. A course without `@types/three` passed its check with
  three.js taken as `any`, as `skipLibCheck` hid the missing types and `types: []` asked for
  none: `tsconfig.course.json` now names `three` in `types`, so tsc says it is missing, and checks
  every `.d.ts` (a course's own too), about 4 s instead of 1.3 s on the test course. The
  declarations named each other without an extension, so a course resolving as Node does
  (`nodenext`) got `lysark/api` as `any`; the generator now writes `.js`, and a test checks the
  mistakes file under `nodenext` too. `allowJs` was missing from the course's settings, though
  the build takes JavaScript in a scene's shared code. The test's guard against a package other
  than three in the declarations saw only single-quoted imports, not the `import("…")` TypeScript
  writes for an inferred type; it reads them as TypeScript does now. The generator looked for
  `vite/client` from the folder it was run in. And adding the course's `tsconfig.json` changed how
  Vite made a scene's class fields (none: a field without a value not made; with it: the
  instance's own); `vite.config.ts` now gives esbuild the engine's setting as a string, so its
  transform reads no `tsconfig.json` and a course copy without `node_modules` builds; the demo, the
  course lecture and every-scene build to the same bytes. The versioning rule now covers
  `tsconfig.course.json` and the TypeScript and `@types/three` versions, and the docs say to install
  those exactly, and again on each engine update.
- What a review of the fixes for parts 4 and 3b found, fixed. Refusing a brought model's
  transmission material rested on a wrong claim, that nothing can free the picture of the stage
  three.js keeps for it: three gives the material that picture's texture as it draws it, which
  knows its render target, so the engine now notes the target then (it wraps
  `renderBufferDirect`, as the shadow-map fix does) and frees it before the sweep, and three
  makes it again (src/scene/transmission-targets.ts); the build passes such a model, and the
  test course's `parts` scene has a see-through bead, which `lysark check` fails on "1 texture,
  2 framebuffers, 3 renderbuffers" without the freeing. A texture on coordinates past the fourth
  was told to unwrap the mesh, which has the coordinates; the message now says which UV map to
  choose, and a `KHR_texture_transform` with `texCoord: null`, a shader that doesn't compile too,
  is refused. In `lysark dev`, a `?raw` file in `lysark/scenes/` never loaded: Vite's `?raw`
  module asks for the file it watches, and the plugin took that for an import of the scene's;
  it now looks only at imports from code, and the `parts` scene brings a text file, which
  check-dev serves. A file brought with `?inline` or `?raw` that was refused at first didn't
  load the page again once fixed, as Vite's graph never had it; the plugin watches it and loads
  the page again itself. A scene's own file had no 5 MB limit, only the code it imports; a link
  loop anywhere in the course stopped every build with ELOOP; the check printed a broken `data:`
  URL's whole megabytes. The docs said the editor gives a `data:` URL for `?url` (only for a
  file in `lysark/` or an image), left USDLoader out of the loaders that make `blob:` textures,
  and said every link in the course is followed.
- What a review of part 5's fixes found, fixed. The test's guard that the declarations name no
  package but three read imports with `ts.preProcessFile`, which doesn't see `export * as THREE
  from 'three'`, the one way `api.d.ts` names a package; it reads the syntax tree now, and checks
  `api.d.ts` names three. The generator added `.js` to what looked like an import in the text, a
  comment's too, and made `./dir/` the file `dir.js`; it rewrites the names in the syntax tree
  now, a folder's to its `index.js`, with a test of each. A course that adds `vite/client` for
  `import.meta.env`, as Vite's own templates do, fails its check with every `.d.ts` checked, as
  it declares `?inline` and `?raw` again; the docs say to name `vite/types/importMeta.d.ts`
  instead, and a test holds both. The docs offered `nodenext` without saying urdf-loader's types
  fail under it, said the test checks the scenes under `nodenext` (only its mistakes file), and
  that Vite reads no `tsconfig.json` (its transform doesn't; esbuild reads the one where
  `lysark` runs as it loads `vite.config.ts`, applies nothing, and warns in the test course that
  it can't find `lysark/tsconfig.course.json`). The versioning paragraph made `@types/three`
  updates major on a rule of its own, beside the author's three.js rule; how `@types/three`,
  `tsconfig.course.json` and the TypeScript version are versioned is a proposal now (lysark-v2.md
  section 7, "Versioning the type check"), as `@types/three` is released on its own and the
  three.js rule can't judge it (the next round's review).
- What a review of the last round's fixes found, fixed (wxo7tljkn, ten findings, three refuted).
  The looks made a toon twin of glass (transmission), which draws it opaque, and outlined it,
  though three draws the opaque hull into the picture of the stage glass is drawn from; both
  leave it as it is now (`seeThrough` in looks/lit.ts), and a material that turns to glass has
  its twin freed. A batched mesh got an outline of its geometries packed at its origin; it gets
  none. A loop of links (ELOOP) in `lysark/scenes/` or `lectures/` stopped the scene list and
  both lecture lists; they pass over it, as over a link to nothing. In `lysark dev`, scene code
  whose first load failed (an import refused, a syntax error) never loaded the page again once
  fixed: it comes in as an import of the scenes module, so Vite's graph has it unanalysed and
  its update stops there. The plugin notes the scene code Vite begins to make and loads the page
  again for one Vite never analysed; the dev test loads it through an importer, as lysark dev
  does (a page asking for it itself, as the test did, Vite reloads on its own, so the test
  passed without the fix). Blender writes `texCoord: -1` for a textured mesh with no UV map,
  which the last round refused as not a glTF file; the checks read a texture's own `texCoord`
  as GLTFLoader does, only above 0, and a transform without one leaves it the channel, each
  with a test. The `ModelLook` doc still said a brought model's transmission was refused. And
  `@types/three` is released on its own (0.185.1 to 0.185.4, three.js unchanged), so the
  three.js rule can't judge it: it joins the versioning proposal, with a lockstep way, and the
  engine keeps 0.185.0 until the author decides. Each new test fails with its fix undone.
- What a review of those fixes found before they landed (w8gjviu9f, seven findings, two refuted),
  fixed in the same commit. The texture count, older than step 17, refused files three holds
  within the limit: it took a copy of a texture for data (a turned normal map, say) as never in
  sRGB, but GLTFLoader makes the copy when it reads that material, and one made after a colour
  set sRGB on the texture keeps it, the same upload; and it took a transform that changes nothing
  as a copy. It follows GLTFLoader's order now (`loadedMaterials`: each scene's nodes depth first,
  then the nodes animations move; `loadedTextures`: each material's textures as loadMaterial and
  the extensions ask for them), counts only the textures GLTFLoader loads (not a material no
  node's mesh has, an unlit material's normal map, or an unknown extension's), and the
  texture-coordinate check reads the same list. A test in models.test.ts loads fourteen files with
  the real GLTFLoader and counts the textures on their materials against the check's verdict; twelve
  mutants of the count each fail a test. The dev test of a failed first load passed without its fix
  (fixed in the round above). Course code a scene imports, refused for its size as its import
  resolved, never loaded the page again once smaller; it is watched and noted as refused now, as a
  file brought with `?inline` or `?raw` is. Older too: the toon look drew a dithered see-through
  material (`alphaHash`) opaque, as its twin left the setting out, and the outline look gave a
  wireframe a hull, which showed between its lines. The looks doc said a twin is kept for the
  scene's run (a material that turns to glass loses it), and the `ModelLook` doc said only three
  kinds of problem are refused for a brought model, leaving out bones, GPU instancing and an
  extension lysark doesn't read.
- What a review of that round found before it landed (wiwfmtiy8, six findings, one refuted), fixed
  in the same commit. The walk of the nodes passed over a node, mesh or material named by text
  (`'4'`) or in a list (`[4]`), which GLTFLoader follows as 4, so a file over the limit passed: such
  a file is refused as no glTF now, as is a scene, node, mesh, primitive or channel target that
  isn't an object, or a list of them that isn't a list (glTF allows none of them; GLTFLoader fails
  on some and reads others as none). The count took two images of the same bytes as two, where
  lysark's loader gives them one `data:` address and GLTFLoader one texture for it through each
  sampler, whose picture is the image of the first texture naming it: it keys textures as GLTFLoader
  does now, and the reviewer's file, which three holds as 5 copies and the check counted as 4, is
  refused. It counted a clearcoat's, iridescence's, anisotropy's or transmission's map (a
  thickness's too) whose factor is 0, which three never draws, and the texture-coordinate check read
  such a map's coordinates; neither does now. The real-loader test counted the textures on the
  materials, which agreed with the check because both overcounted; it asks three's own
  `WebGLPrograms` which maps each shader draws now, over thirty-seven files: eight orders no test
  held, siblings under one node, a move or a scale alone, the same bytes, and each extension's
  factor. A second test shows GLTFLoader following a node, mesh or material named by text.
  Forty-seven mutants of the count each fail a test.
- What a review of that found before it landed (w75ifbp03, six findings, none refuted, in three
  matters), fixed in the same commit. The count took in materials three never draws, so it
  refused files that fit: another of the file's scenes' (Blender exports every scene unless told
  otherwise), a node's only an animation moves (`parseModel` plays none), a line's or points'
  (`parseModel` drops them). It counts the textures of the shown scene's triangles only now, and
  keeps the other materials' reads for the colour spaces they set. The reason the walk gave for
  refusing a scene, node, mesh, primitive or channel target that isn't an object, or a list that
  isn't a list, was wrong for several (GLTFLoader reads some as none); the refusal stays, as glTF
  allows none of them, with the right reason. And the real-loader test held six of a material's
  orders and no node deeper than one: it now pairs each map GLTFLoader reads as data with the
  colour read just before it and the one just after (twenty-eight files), has a node two deep,
  and states each file's count, three's and, for a file over the limit, the check's, over
  sixty-three files. The reviewers' six order mutants and their breadth-first walk each fail it,
  and all sixty-two mutants of the count each fail a test.
- What a review of that found before it landed (wkdn0m336, seven findings, one refuted), fixed in
  the same commit. The look and texture-coordinate checks still read every material and mesh, so
  a Blender file with another scene was still refused for a material or a mesh in it: they read
  only what three draws now, the shown scene's triangles. The count took in a cut-out material
  whose colour's alpha alone is under its cutoff, which `parseModel` hides (`shadowedCutOut`); it
  leaves it out now (`cutAway`, comparing the values as three compares them, so a cutoff or alpha
  of null is 0, as three takes it), and its colour still sets sRGB. A node under itself passed the
  count (GLTFLoader follows it without end, to a stack overflow), and nothing tested the walk's
  guards against it: such a file is refused as no glTF now, as is a node under two nodes, which
  GLTFLoader leaves under the last it loads, so the count took a node three shows in another scene
  for shown (the refuted finding, as an overcount only, of a file glTF doesn't allow; refusing it
  is three lines). No test left the file's `scene` out. The real-loader test held a file that fits
  only to fitting, and the bullet above said all sixty-two mutants fail it, where fifteen fail only
  the unit tests: each of its files has a box more now, which takes it past the limit so the check
  says its count, and it leaves out a material three doesn't draw (`visible` false); seventy-six
  files (seventy-seven with the next bullet's), the check's count and three's uploads alike. Three places still said bones and GPU
  instancing are refused as dispose.ts doesn't free them, which it has since step 17's part 3a;
  they give the reasons that stay. Eighty-one mutants of the count each fail a test; two of them,
  which let a loop past the refusal, hung the tests (and would hang a build) until the walk of
  the shown scene took each node once, so it ends whatever passes.
- What a review of those fixes found before they landed (wf_c7edde30: three reviewers, two
  skeptics a finding; one confirmed, by all three, two split, one refuted), fixed in the same
  commit. The walk of the shown scene spread a node's children into `push()`, which throws past
  some 125,000 arguments, so a valid file of 1.3 MB stopped the build with a bare RangeError: it
  pushes them one at a time now, as the walk above it does. The check of what the loader built
  still refused a cut-away material with transmission as see-through, though three draws it in no
  pass: it passes a material that isn't `visible` now, as the bytes' check leaves it out. Nothing
  held `cutAway` to read an alpha from a list only, as GLTFLoader does: a unit test and a file for
  the real loader do now. The refuted one: an image over 2048 a side is refused even when only
  another scene reads it, which is the per-image rule as the author confirmed it (a proposal in
  step 17's report). Eighty-three mutants of the count each fail a test.

**Engine v2.22.0 (2026-12-04)**, on the author's "Tag and push as you feel": step 17, course
scenes, in its five parts, and what the reviews of each found, the last in fc248b6. Before it,
the release gate passed on main: the unit tests, `lysark check` on every lecture, the editor
check in Chromium and Firefox (headless), the test course's checks (offline too), the failing
course's and what a scene leaves, check-dev on the demo, every scene and the test course, the
API's declarations against `src/`, and the PDFs made twice. The last round's fixes change no
lecture's file by a byte, so those results hold for it. Baneplanlegging (4,303,939 bytes, 5,155
more) passes `lysark check`, and its PDF is v2.21.0's within 0.02 % on every page. The demo's
pages 10 and 12 differ between any two exports, as before; its page 5 was 1.5 % off in one export,
and eight more, four of this and four of v2.21.0, were each within 0.09 %. The export takes each
photo at a moment the wall clock sets, while joints still ring within the settle tolerance. The
camera's coming to rest, first thought the cause, isn't (lysark-v2.md section 8, 2026-12-04),
and a fixed clock for the export is a proposal below. The extension stays 0.4.4. The author
moved the course from v2.14.1 to v2.22.0 the same afternoon (its Update engine workflow, run on
158fa1e); a course that wants its scene code type-checked installs `typescript` and
`@types/three` at the versions [api.md](api.md) names.

**Engine v2.23.0 (2026-12-04)**, on the author's "Tag and push as you feel": what came of their
answers to step 17's proposals (lysark-v2.md section 8), in 3dc5a5d and 6b75eee. `npx lysark
typecheck` checks a course's own code in one step. It holds the course's `typescript` and
`@types/three` to the versions the engine names and says the line that installs them when they
differ, and says what `tsc` says ([api.md](api.md), "How course code is type-checked"). Engine
CI's jobs have time limits. The camera snap the author said yes to didn't make the PDF's pages
the same, so it isn't in; a fixed clock for the export is proposed below instead. A minor tag
for the new command; `lysark/api` and every lecture's file are unchanged (nothing in `src/`
moved), so v2.22.0's gate holds for them, and engine CI passed on 6b75eee. The extension stays
0.4.4. Moving the course to it brings the command; AIS2105 has no code of its own, so nothing
else changes for it.

**Engine v2.24.0 (2026-12-04)**, on the author's "Tag and push as you feel": step 18's first
part, a course's own widgets ([course-widgets.md](course-widgets.md)). A widget is
`lysark/widgets/<name>.ts` with `<name>.yaml` beside it, described as plot is. One with the
type of an engine widget (plot, the slider, robotics' six) takes its place with a build
warning: the compiler drops the engine's or the module's check for it, the page adds the
course's builder after the modules with `replace`, and a lecture whose only robotics was that
type no longer carries robotics' page half. A widget whose builder, `onFrame` or `dispose()`
throws, or whose builder gives no `{ el }`, doesn't take its slide or the other widgets with it.
Its error (`WidgetError`, src/overlay/overlay.ts) names its type, when it failed and its slide,
and each of several widgets failing in one frame is said (`FrameErrors`, src/engine/frame-loop.ts).
The panel's banner says a widget's error only on the widget's own slide. The course-code checks
hold a widget's code as a scene's, in its words, and now follow a link from elsewhere in the
course into `lysark/widgets/` or `lysark/scenes/`; that link was a gap for scenes since step 17.
A described widget's parameter named as every object's members are (`constructor`) now works,
and `__proto__` is refused. `lysark/api` adds `parseBinding`, `readField`, `ParsedBinding` and
`ChannelField`, `WidgetBuilder` takes any spec with a `type`, and `WidgetBuilders.add` takes
`replace`: a minor tag. The test course has a `gauge`, written against `lysark/api` alone, which
check-test-course checks on screen and in the print theme. A gauge that reads its colour as its
module loads fails that check (tried on a copy). Two review rounds found what is fixed above, and
the gauge slide's first place, which broke the lecture's scene order. They also found
check-editor's probe of a widget that throws in every frame, which now also throws once as it is
put away. Gate, run here with the engine packed and installed as a course installs it:
- vitest (951, 2 of them file-link tests skipped on Windows), tsc, the API's declarations;
- the demo and Baneplanlegging, built and `lysark check`ed;
- every test-course lecture built and checked, with check-trajectories, check-looks and
  check-test-course;
- check-editor in Chromium and Firefox, check-dev on three lectures, check-failed-scene and
  check-left-behind;
- the course type check (3 files).

Every lecture's file changes (the overlay and the frame loop), in nothing a lecture without a
failing widget shows. The extension stays 0.4.4. AIS2105 has no widgets of its own, so moving
it changes nothing it shows. Two proposals came of the step: the questions course and lecture
scripts wait for, and `lysark pdf` on a widget that failed (below).

**Engine v2.25.0 (2026-12-04)**, on the author's "Tag and push as you feel": step 18's second
part, `lysark check` on what a widget leaves behind ([course-widgets.md](course-widgets.md),
"What a widget leaves"). The check's page script (`watchPage`, scripts/check-offline.mjs) now
knows whose code runs. While a widget's builder, `onFrame` or `dispose()` runs, it is the
widget's; so are the timers and frame callbacks those set, and what those set in turn. The hook
is the overlay's `show`: its `createWidget` and the handle it gives are wrapped, the handle read
live, as the overlay reads it. What starts then (a timer, a frame callback, a window or document
listener) is the widget's, and so is what is first put on the page then (an element, a handler
set as a property, an object in the 3D world). On the last slide without a scene, a widget's
leftovers are said on a line of its own, "Left behind by the widget 'ticker': …", which fails
the lecture; the rest stays on the scenes' lines. In a lecture with a widget, those lines end
saying a widget may have left it, from code the check can't follow (a listener's, a promise's).
The engine's frame loop, when a widget's `wake()` starts it, counts as the widget's in its first
frame but runs as no one's, so the scene's code in its frames isn't blamed on the widget. Intervals
are now compared with the first slide's by id, not by count, a little stricter. The failing test
course has `ticker`, which leaves each kind behind (lecture `left-by-widget`), and `clock`, which
puts away what it starts (on `left-nothing`, which passes, and on `left-on-page`, whose verdict
stays the scenes' line). check-left-behind also tests the rules in a page of its own with a
stand-in for the deck, and the lines' wording (`whatWasLeft`) in each case; any one of twelve
rules left out fails it.
The first review found that the handle was read only once, at build, and that a scene's handler
a widget's `dispose()` put back was blamed on the widget. It also found tests that didn't cover
`onFrame`, the 3D world or the second line's ending, a wrong sentence about a widget file's top
level, and this file and the CI step's name not yet updated. Its verification refuted one claim, a
widget on the measured slide: the compiler refuses one on a slide without a scene. The second review found the test of a
lecture without a widget empty (each lecture failing on a scenes' line had the clock), so
`left-running` lost its clock and the wording got its own test; and wording that called the
clock lectures' verdicts the scenes' alone. Gate, run before the reviews and again after their fixes:
- vitest (951, 2 of them file-link tests skipped on Windows), tsc, the API's declarations;
- the demo (its check 19 s, as before) and Baneplanlegging, built and `lysark check`ed;
- every test-course lecture built and checked with the engine packed and installed, with
  check-trajectories and check-looks; no widget line on any of them;
- check-failed-scene, check-left-behind, the course type check.

No lecture's file changes; only `lysark check` does. AIS2105 has no widgets of its own, so moving
it changes nothing it is told.

**`lysark pdf` on a widget's error (2026-12-04)**, the first built of the author's answers given
after engine v2.25.0 (lysark-v2.md section 8): `lysark pdf` stops on a widget's error, naming
the slide, as it stops on a scene's ([course-widgets.md](course-widgets.md), "A widget that
fails"). Before, it made every page and said the PDF was made: a widget that failed as it was
built, or in a frame, missing or stopped on its page, and what one that failed as it was put
away didn't stop running on the pages after. The overlay keeps the deck's first widget error, as
it was built, in a frame or as it was put away (`overlay.failure`, with the widget's slide); the
export asks for it after each slide's picture, the last one's too, and names the slide by
`engine.indexOf`: for a widget put away, the slide before the one just pictured. The failing
test course has `faulty`, which throws where its slide says, and the lectures `failed-widget`
and `failed-widget-last`; `scripts/check-failed-widget.mjs` (engine CI) requires the deck to go
on past each, keep the first error, and the export to stop on it, also on the last slide, writing
no PDF, and the PDF of `left-nothing`, whose widget doesn't fail, to be made.
The review (three readers, each finding checked by two more) found the API's declarations
(`types/overlay/overlay.d.ts`) not made again, which fails CI's unit tests; that the export asked
before the last slide's picture and nothing after it, and no test held the ask after the
slide's widgets are built (an ask moved before the build still passed, the put-away error being
kept until the next slide's): the ask is now after each picture, and `failed-widget-last` fails
an ask before the build; and the stop's reason, which left out a widget put away. In the docs:
course-widgets.md still said scripts wait for answers, "the first of the author's answers that
day" (it is the first built of the second set), the order of the work written as the author's
(it is mine), and three places still pointing at "Proposals (not built)". The second review found
the code and tests sound, and two sentences of course-widgets.md the new widget and lectures made
untrue (the failing course's "two widgets", and check-left-behind's "lectures with widgets").
Seven mutants are caught, each of the three places the error is kept, the first kept and not the
last, no stop, the current slide named for the widget's, and the ask moved before the slide's
widgets are built. Gate, after the reviews' fixes:
- vitest (950, 2 skipped on Windows), the type check, the API's declarations;
- the demo and Baneplanlegging built, `lysark check`ed and exported to PDF (14 and 15 pages);
- every test-course lecture built, checked and exported with the engine packed and installed,
  with check-trajectories, check-looks and check-test-course (its PDF page with the gauge);
- check-editor (Chromium), check-failed-scene, check-failed-widget, check-left-behind, the
  course type check.

Released as engine v2.26.0 (2026-12-04), on the author's "Tag and push as you feel": a minor tag,
`lysark/api` unchanged. Every lecture's file changes (the overlay and the slide engine), in
nothing a lecture without a failing widget shows. The extension stays 0.4.4. AIS2105 has no
widgets of its own, so moving it changes nothing it shows, and its PDFs are made as before.
Engine CI passed on the release commit f7aa7cd (run 47438876988).

**The side limit for drawn images only (2026-12-04)**, the second built of the author's answers
given after engine v2.25.0 (lysark-v2.md section 8): the limit of 2048 pixels a side is read only
for an image a texture three draws names, as the total already counted only those
([scene-files.md](scene-files.md), "Models"). Before, an image that only another of the file's
scenes, a part three never draws (points or lines, a cut-out material parseModel hides, a
clearcoat at 0) or no material used was refused, though the graphics card never gets it.
`ownLookProblem` (src/compiler/model-types.ts) still reads every image's header, so a broken or
mislabelled image is still refused, and now holds the side to the limit once it knows which
textures three draws, before the total, which names no image to scale down. It names the image
the drawn texture names: of two images with the same bytes, which lysark's loader reads as one,
the one the material uses. The build, the panel and a course scene's brought model all go through
it.
The review (two readers, each finding checked by two more) found that this let a file through
which the lecture then can't load: GLTFLoader gives the browser every image a loaded material's
texture names, drawn or not, and Chromium can't open one of 2^29 pixels or more (width x height x
4 bytes overflow an int32), so `parseModel` fails with "couldn't be read". The old limit kept those
out. So, mine and not the author's, an image a loaded material names, drawn or not, may be at most
16384 pixels on a side (2^28 pixels), with limits on, as the side limit is; it never refuses what
the old limit passed. One no loaded material names is never opened, and stays free. It also found
the module's first comment still saying every texture was held to 2048, and the order's reason
wrong (the image isn't always the total's cause). A texture a course scene's code turns on (a
clearcoat at 0) draws an image the build didn't size, as the total already allowed; course-scenes.md
says so.
A second review (the same shape) found:
- an image only loaded, earlier in the file than a drawn one of the same bytes, was refused for the
  ceiling, telling the author the model doesn't show it, when its pixels are drawn and the drawn
  one is to be scaled to 2048. The two limits are now read in two passes, every drawn image against
  2048 first, then every loaded one against 16384;
- the message said such an image is "more than a browser opens", false for a thin one (Chromium's
  limit is on the pixels in all, not a side; 30000 x 16 opens). 16384 a side is a bound that keeps
  under it and says which side to scale; the message now says the limit is "so that a browser can
  open it";
- `limits: off` lifts the ceiling with the side limit, which scene-files.md, the module's comment
  and a test's name didn't say. They do now; keeping the ceiling on with limits off is a proposal
  below;
- nothing held the order of the two checks, nor the ceiling for the file's first image, nor which
  of two images of the same bytes, both only loaded, is named (the first in the file, as for the
  side).
Unit tests (model-types.test.ts): a drawn image refused, also read by a part not drawn, and named
by its texture, also when one of its bytes comes first and is only loaded; each way of not being
drawn passed; limits off; the side said before the total; a tall image, and a drawn one past
16384; and the ceiling, at 16384 and one more, wide and tall, through a clearcoat at 0 and another
scene, for the file's first image, naming the first of two of the same bytes, not for an image no
texture loads, nor with limits off, and for a course scene's model. Seventeen mutants, all caught:
every image's side, the image whose picture GLTFLoader keeps named instead of the texture's, any
read and not only a drawn one, limits off ignored, the width alone, the height alone, 2048 itself
refused, the first image skipped, no ceiling, the ceiling skipping the first image, read for drawn
images only or for every image, refusing 16384 itself, or naming the image whose picture
GLTFLoader keeps, the two checks swapped, one pass over both (as before the second review), and the total said
first.
A third review (two readers, each finding checked by another) of the second's fixes found three
comments still saying what the second had taken out of the docs: two test comments calling a
20000 x 16 image one a browser can't open; the ceiling's own comment saying it never refuses more
than the side limit (it refuses only what the side limit, now for drawn images, passes; what it
never refuses more than is the limit before, 2048 for every image); and `ModelLimits`' comment
saying limits off lifts only the three and every check that a file can be shown holds. All three
are corrected.
Gate: every unit test, the type checks and the API types; the demo and Baneplanlegging built and
`lysark check`ed; every test-course lecture built and checked with the engine packed and
installed, with check-trajectories, check-looks and check-test-course; check-editor (Chromium),
check-failed-scene, check-failed-widget, check-left-behind, the course type check.

Released as engine v2.27.0 (2026-12-05), on the author's "Tag and push as you feel": a minor tag,
`lysark/api` unchanged, and the build passes every model it passed before. No lecture's file
changes, as the check runs in the build and the panel: the demo's and Baneplanlegging's are byte
for byte as before. The extension stays 0.4.4. AIS2105 can move to it without a change of its
own. Engine CI passed on the release commit 4ba3a0a (run 47488913489).

**The PDF's own clock (2026-12-05)**, the third built of the author's answers given after engine
v2.25.0 (lysark-v2.md section 8): every export of a deck makes the same pages
([pdf-clock.md](pdf-clock.md)). In the print theme the deck's frame loop runs on `PrintClock`
(src/engine/print-clock.ts), given to it in main.ts as its `requestFrame` and `now`, and to the
features as their `now`. A slide's motion steps from when it is entered and its content is in
place until it has been settled on the slide for 0.15 s, or for 4 s of the clock at most, and
then holds, joints, camera and view shift, until the next slide is entered. The clock's time
advances 1/60 s in each frame that steps and stands still in every other, so a slide's frames
come at the same times in every export. The export waits for `printClock.held` (60 s of the wall
clock at most), then for media and 550 ms as before; a file built before has no clock and is
waited for as before. pdf-lib no longer writes the export's date into the file, so the same pages
make the same file. The classroom deck is unchanged: there `printClock` is null and every branch
is as before.
Before building, four readers mapped every way time reaches a printed page (the motion and the
slide timeline, the features, the overlay and its widgets, the exporter), and a fifth checked
them. The proposal as written would not have made the demo's pages the same, so, mine, each
needed for that:
- "until the slide changes" means until the next slide is entered, its targets set, not `goTo`:
  between the two, a scene's 280 ms fade (to a slide without a scene) and a model's images run
  frames of the wall clock, in which the slide before's joints would step, and a scene keeps the
  state it is put away with for its next slide;
- a slide's motion steps only once its content is in place (`Overlay.swapping`, new: the
  overlay's swap comes 160 ms of the wall clock after a slide is entered), so a live plot sees
  the motion from its first step; and widgets tick only in the frames that step, so a plot stops
  where the motion rests;
- the clock's time stands still in the frames that don't step, so a plot's axis, which shows it,
  is the same in every export;
- a slide that never settles holds after 4 s of the clock, and not only counts it: five of the
  demo's fourteen slides (a low `kd`) don't settle within 4 s, and stepping on through the
  export's waits would keep them different;
- only the held state is drawn: under software GL a drawn page comes at 3 to 14 frames a second
  here, and 1/60 s a frame drawn would make an export two to seven times slower. Frames that
  don't draw come at 60 a second, so an export takes about as long as before (the demo's
  fourteen pages 80 s, against about 70 before; Baneplanlegging's fifteen about 60);
- the clock counts its frames in whole numbers, so no sum's rounding decides when a slide holds;
- in print the view is still for the labels once the slide holds, settled, and the loop stops on
  a held slide without a scene.
I first had the clock step 1/64 s, a number a computer holds exactly, so that each frame's step
would be the same however long the clock had run; a mutant with 1/60 s still made the same
pages, as the time standing still between slides already makes every export's times the same.
So it is the author's 1/60 s.
Its review: five readers (what still makes two exports differ; the classroom deck unchanged; the
export and check scripts; the docs against the code; the tests), each finding then checked by
one trying to refute it. The classroom deck was found unchanged in every branch, and the exporter
and the tests without fault. Two findings stood, both in what the docs and declarations say:
- `?theme=print` in `lysark dev`, the PDF's preview, is the print theme too, so it runs on the
  clock, and pdf-clock.md said only the export did. Mine: the preview keeps the clock, as its
  docs promise it shows what the PDF shows, and without it it would show another moment; once a
  slide holds there, its sliders change nothing until another slide. pdf-clock.md and
  step-2-images-print.md now say so. Making the clock the export's only (`__LYSARK_THEME__`)
  would keep the preview's sliders working, at the cost of a preview that can differ from the
  PDF.
- `lysark/api`'s declarations said a feature's `SlideEntry.now` is performance.now, and that its
  `frame` and `afterMotion` run every frame; in the print theme neither holds now. Their comments,
  the types, `onFrame`'s, features.md's table and api.md (a v2.28.0 note) now say what holds. No
  page was wrong: every feature there is reads the one clock, and a course can't install one yet.
The check: `scripts/check-pdf-same.mjs` exports a lecture file twice and compares the two files
byte for byte, naming the pages that differ and how many pixels; it first checks that its
comparison sees one pixel changed. Engine CI runs it on the demo (`.github/workflows/build.yml`).
Negative control: the demo as v2.27.0 built it differs on 9 of its 14 pages, by 4,821 to 395,109
pixels of 5,760,000. Unit tests (print-clock.test.ts): held before the first slide; stepping only
once the content is in place, the time advancing only then; the hold at 0.15 s settled and not
before, at 4 s for a slide that never settles, also one whose frames throw; a slide entered
starting again; three slides' frames at the same times however many frames each waited or held;
and the frame loop on it. Ten mutants of the clock: nine caught (no hold at 4 s, or a frame
early; no 0.15 s, or a frame early; the content not waited for; stepping before the first slide;
the slide's time kept from the slide before; the time advancing in every frame, or after the frame
asks for it), and one equivalent (a waiting slide holding on settle: its time is 0 then, under
the 0.15 s). In the browser, with the demo exported twice: the motion stepping before the content
is in place (pages 4, 10 and 12 differ, by 15 to 15,230 pixels) and the time advancing in every
frame (the same pages, by 5,304 to 5,520) are caught. Stepping while the slide waits for its
content was caught once, on page 13 by 771 pixels, when the clock stepped 1/64 s, and not in the
five runs since; its frames step the motion by 0 s, which the motion's fixed step makes no step
at all, and the overlay doesn't tick while it swaps, so I found nothing it changes. What page 13
showed is lost: the next mutant's PDFs were written over it. (Most likely the floor grid as the
GPU drew it, a level apart: page 13 has no scene, and Baneplanlegging's page 9 differed by the
same 771 pixels in course scripts' gate; below, "The page's own pixels in the PDF".) The code as it is made the same file
in all nine of its runs here; should engine CI ever see two differ, it now keeps both PDFs
(`demo-pdfs-that-differ`). Widgets ticking in held frames too isn't caught: the demo's widgets
draw from the motion or from `t`, which a held frame doesn't change, so it matters only for a
widget that counts its frames. Nor is no hold at 4 s, which the unit tests catch: the demo's ringing slides do settle
within 40 s of the clock, so its export only waited longer (278 s against 150) and showed them
settled.
Gate: every unit test, the type checks and the API types; the demo and Baneplanlegging built,
`lysark check`ed and exported twice the same; every test-course lecture built and checked with the
engine packed and installed, with check-trajectories, check-looks and check-test-course, and
exported twice the same (every-scene, looks, trajectories, course-files); check-editor
(Chromium), check-failed-scene, check-failed-widget, check-left-behind, the course type check.

Released as engine v2.28.0 (2026-12-05), on the author's "Tag and push as you feel": a minor tag,
as `lysark/api`'s types are unchanged and only their comments say what the print theme does now
(api.md). Every lecture's file changes, in what it does in the print theme only: the classroom
deck is as before. The extension stays 0.4.4. AIS2105 can move to it without a change of its own,
and its PDFs are then the same in every export. Engine CI passed on the release commit 585ad8c
(run 47516637966).

**Course scripts, the first part (2026-12-07)**, the last built of the author's answers given
after engine v2.25.0 (lysark-v2.md section 8, the six answers): a course's script is
`lysark/scripts/<name>.ts` with `<name>.yaml` beside it, and a slide runs one with `script:`
([course-scripts.md](course-scripts.md)). The description says the joints the script drives and
the settings a slide may give it, read as a widget's (`src/compiler/script-descriptions.ts`); the
build checks the slide against it, and refuses one that sets a driven joint in `joints:`. One
engine feature, `scripts` (`src/features/scripts.ts`), added after the modules', runs the
slide's script: it starts it with its settings, its reveal step and `printing`, hands it each
reveal step (the slide engine's new `onReveal`, said only when the step changed) and each frame,
and stops it as the slide is left. A lecture's file carries only the scripts its slides run; the
VS Code panel has every one, turns the driven joints' sliders off with a note, and leaves them
out of P and Save pose as. The test course's `sway` (on `course-files`' last slide) is checked on
screen at each step, in the PDF and in the panel's runtime (`scripts/check-test-course.mjs`), and
the failing course's `faulty` fails at each call (`scripts/check-failed-script.mjs`, a new
engine CI step).
Where it goes past the six answers, or differs from how I put them, mine:
- A script's default export is a `Script` (`start`, `reveal`, `frame`, `stop`, each optional),
  run by the one feature, not a feature of its own as I first put it: a feature is installed
  once for the whole deck, while a script runs on its slide only and needs what a feature's
  `start` doesn't have (its settings, the reveal step, `printing`); and `moving()` is the engine's
  to say from `drives` (answer 4). Nothing needs `afterMotion`, `afterRender` or `settling` in a
  script yet; adding one later is a minor tag.
- Answer 4 as I put it said `moving()` keeps the camera following an anchor. Since engine v2.22.0
  it does the opposite: with `moving()` true the camera follows an anchor for 2 s at most, then
  hands the view back, and the labels show once it has arrived (features.md). Built as the
  answer says, `moving()` true while a script that drives joints runs, so it does what idle's
  does: the view comes to rest, and the labels show.
- `moving()` holds for the script's whole slide, read from `drives`, not from what the script
  does in a frame; never in the PDF.
- The engine keeps the scene's setpoints and gains as they are before a script's `stop()`, and
  puts them back after it, since the next slide's are set by then; and it ends every playback on
  the scene's joints, which nothing else clears and a scene keeps when it is put away. A failed
  script gets the same.
- A slide that names a pose setting a driven joint is refused as `joints:` is. Every pose the
  panel saves sets every joint, so a script's slide can't name one; the message says to name it
  on the slide before.
- The panel: P never writes a driven joint, Save pose as offers no pose that sets one and no new
  pose, and the tool's ring is off on a script's slide (it moves every joint the tool needs).
- `reveal` doesn't come as the slide is entered (`start` has the step: 0 forward, the last
  backward), nor in the PDF, where `start` gets the last step. `reveal` and `frame` go to the
  script only while its scene is the one shown.
- A failure is also: a call that gives back a promise, a hook that is `async` or a generator, and
  a default export that isn't an object of functions, each before any of it is called. TypeScript
  lets an `async` hook through (a promise fits `void`). The first error is kept; one from the
  `stop()` that follows a failure is added to it.
- `lysark check` steps through each reveal step of a script's slide and back one, so a script
  that fails at a step fails the check; `lysark pdf` names a script's error and a widget's in the
  slides' order when both came before one picture.
- A setting can't be called `name`, which is the script's in `script:`; and a script gets a copy
  of the slide's settings, so one that changes them can't change the slide.
Not built, proposals (course-scripts.md, "Not yet"): refusing `idle:`, a slider widget bound to
a driven joint and a `trajectory:` that moves one, which fight the script as `joints:` does; and
scripts of the engine's own, a folder merged as widgets' is. Until the second part, `lysark
check` names what a script's code leaves behind on the scenes' line, not the script's.
Its review: five readers (the runner, the build, the panel, the checks and the export, the docs),
each finding then checked by one trying to refute it. All twelve findings stood, and each is
fixed:
- the runner read a script's hooks, and looked at what a hook gave back, outside its guard: a
  hook that is a getter that throws (a class's, a Proxy's) escaped the slide's entry, so the slide
  never came in. It now reads the four once, as the script is started, under the guard, and calls
  them on the script; a `then` that throws is the script's failure;
- the panel: a save on a slide before that moves a joint a script drives wasn't counted among the
  slides that change with it, though the script starts from it (`robotShown` left a script's
  joints out, as it does a trajectory's); a channel a script drives that isn't a joint
  (agilus-duo's ghost joints) withheld the new pose and showed a note for a slider that isn't
  there; Save pose as on a script's slide started on an existing pose, with a name field no row
  was for; a pose carried onto the script's slide shown was put in place under the script, which
  went on from the old one (it now loads the panel afresh); and a driven joint's tooltip was
  wiped as soon as it was set;
- `lysark check` stepped a script's slide back only once, and left it before its last step: it
  now steps to the last, back to the first, and to the last again;
- check-test-course left the sway slide with the cart at rest, where nothing it read could fail:
  it now leaves as the cart sways, and reads `moving()`;
- the docs said a script's setpoint wins over a trajectory's (a trajectory plays its joints back),
  that every setting is required or has a default, that every call gets `now` (`stop()` gets
  nothing), and that every failure is tested (a `stop()` that gives back a promise and a generator
  hook weren't; they are now).
The panel's three fixes in runtime.ts and joint-panel.ts have no unit test. I checked them in the
real panel, with a one-off copy of check-editor's harness booted on the test course's lecture,
against the editor runtime built before the fixes (the tooltip, the name field and the in-place
update each failed) and after (all passed). A proposal: check-editor runs on the demo only, which
has no script; its harness as a module of its own would let a check of the panel run on the test
course too, its script slide among it.
Mutants: 37, of the runner, the reveal step, the key and the panel's driven joints, each caught by
a unit test; one (the step's clamp) only once a test for it was added.
Gate: every unit test (1010), the type checks and the API types; the demo and Baneplanlegging
built, `lysark check`ed and exported twice the same; every test-course lecture built and checked
with the engine packed and installed, with check-trajectories, check-looks and check-test-course,
and exported twice the same; check-editor (Chromium), check-failed-scene, check-failed-widget,
check-failed-script, check-left-behind, `lysark dev` for the demo and course-files, the course
type check (4 files); and the demo's PDF, exported from v2.28.0's lecture file and from this
one, the same file, so a lecture without a script exports as before.

**The page's own pixels in the PDF (2026-12-07)**, mine, a fix that keeps v2.28.0's promise that
every export makes the same pages ([pdf-clock.md](pdf-clock.md), "The page's own pixels"). In
course scripts' gate, Baneplanlegging's two exports differed on page 9, a slide without a scene,
by 771 pixels, each one colour level apart, all in the CSS floor grid; most likely v2.28.0 had it
too (the demo's page 13 in its mutant run, a slide without a scene, the same 771 pixels, which I
had put down to the mutant; those PDFs weren't kept).
Chromium drew the page itself on the GPU, SwiftShader's for the export, where the grid's
gradients came out in one of up to four pictures, depending on what had been drawn before. The
export now launches Chromium with `--disable-gpu-rasterization` (`launchChromium` takes the
browser's switches); the 3D scene is drawn by WebGL as before. Measured with a loop that enters
the same slide from the one before, again and again: three or four pictures in 20 to 40 showings
on the GPU, one picture in all of 30 on the CPU, through the same launcher.
An export takes as long as before. Its pages differ from one drawn on the GPU in the antialiasing
of edges: up to 1 % of a page's pixels, nearly all by one level of 255, a line's end or a root
sign's bar by up to 74; side by side (the demo's most different spots), nothing shows.
Gate: every lecture exported twice the same with it, each in about the time it took before (the
demo 155 s against 157, Baneplanlegging 120 against 122, every-scene 154 against 157, looks 156
against 159, trajectories 116 against 116, course-files 77 against 72); check-failed-script,
check-failed-widget, check-failed-scene and check-left-behind, which launch through the changed
launcher; the type checks.

Released as engine v2.29.0 (2026-12-07), on the author's "Tag and push as you feel": a minor tag,
as `lysark/api` adds `Script`, `ScriptEntry` and `ScriptSpec`, and `CompiledSlide` has the
slide's `script` (api.md). A lecture without a script runs as before; the PDF export's pixels
change once, by the fix above. The extension stays 0.4.4. AIS2105 can move to it without a change
of its own. Engine CI passed on the release commit 666b245 (run 47792682284).

**Course scripts, the second part (2026-12-07)**: `lysark check` names what a course's script
leaves behind on a line of the script's own, as it does a widget's ([course-scripts.md](course-scripts.md),
"What a script leaves"). The check's page script (scripts/check-offline.mjs) wraps the deck's
runner of scripts on its handle: its feature's start runs as the script of the slide entered, its
frame and stop and the runner's reveal as the one running; what that code starts, or first puts
on the page, is the script's, keyed "script <name>", so a script and a widget of one name are two.
Nothing under src/ changes, so no lecture's file does; only `lysark check` does (and `lysark
site`, which runs it): the runner on the handle, and the features called by name each time, give
the seam. A lecture without a script passes or fails as before, and what a script left failed the
check before too, on the scenes' lines. But the check now steps a script's slide back to its first
step (below): a script that fails, or leaves something, only as it is stepped back after a
backward entry, or left from its first step, passed the check at v2.29.0 and fails it now, as it
would in class (the failing course's `failed-script-at-first` is one).
Where it goes past widgets' part, mine, each from its design's review (three critics, each
finding then checked by one trying to refute it; six stood):
- the check steps a script's slide back to its first step after entering it backward, and the
  lecture's last slide before it is left, so a script is stopped from its first step too, as ←
  leaves it in class; before, it was only ever stopped after its last step;
- a failing GPU line, in a lecture with a widget or a script, ends saying one may have left it, as
  the scenes' lines do, since GPU memory isn't tied to anyone's code (`whatGpuHolds`, now a
  function of its own, with its wording tested);
- the docs say what the check can't tie to a script (a three.js callback it sets, `onBeforeRender`
  among them) and can't see (what it changes or adds in its scene), and that a script frees what
  it makes.
Not built, a proposal (course-scripts.md, "Not yet"): naming the objects a script, or a widget,
leaves in its own scene, from the objects under the scene's root as it starts and after its
`stop()`, tied to it by the check's rule for elements. My design's first version of it, comparing
the scene's object count across entries, misses the likeliest case: an object kept at the
module's top level and added again at each start, which three moves rather than adds twice.
Fixtures: the failing course's `beacon` (leaves things behind, on `left-by-script`) and
`metronome` (puts away what it starts, on `left-nothing` and `left-on-page`); `faulty` gets
`fails: stop-at-first`, on the last slide of `failed-script-at-first`, which
check-failed-script requires lysark check to fail.
Its review: four readers (whose code it says, the tests and fixtures, the docs, what else it can
break), each finding checked by one trying to refute it. All seven stood, and each is fixed:
- the check never stopped a script on the lecture's last slide from its first step, which the
  docs promised (the pass back never enters the last slide): it now steps it back first;
- the stand-in tested the runner's own work with no script running only before one had run, so a
  check that kept the last script's name passed (and the mutant of it survived): it now runs the
  runner again after the script's stop;
- the wording test's order of the widget's and the script's lines held without the sort, as its
  fixture listed the widget first: it now lists the script first, as a deck sets them;
- the GPU lines' tail was made outside the function the tests call, and only their joint failure
  was tested: `whatGpuHolds` now takes what the lecture ran, and each of its three failures alone
  is tested (shader programs, GPU memory, WebGL objects; the last from the fact-check below);
- course-scenes.md still said only a widget's code gets a line of its own, and course-scripts.md
  said a script gets every step both ways after a backward start too (it gets every step back).
Its mutants: twenty changes to check-offline.mjs's new rules, each applied alone and the check
that guards it run (check-left-behind, or check-failed-script for the last slide's step back), the
file put back after each. The first run's sixteen left one standing, the runner's own work said as
the last script started rather than the one running, which the stand-in's second pass now
catches; with four more, all twenty are caught, and a twenty-first after the fact-check below (the
WebGL objects' line's tail given only with the memory line's), caught by the case it added alone.
A fact-check of these notes and the release's against the code (three checkers, each finding
checked by one trying to refute it) found five, each now fixed: the notes said no lecture's pass
or fail changes, and that the engine's source doesn't, where `lysark check` is the engine's and
its stepping can fail a lecture it passed; said each of the GPU lines' failures was tested alone,
where the WebGL objects' line wasn't, which a case now tests; and faulty.yaml's comment didn't
name `stop-at-first`.
The gate, all passing: the unit tests, the type check and `lysark/api`'s types; the demo and
Baneplanlegging built and `lysark check`ed; the engine packed and installed in the test course,
its four lectures built and checked, with trajectories' and looks' own checks; check-failed-scene,
check-failed-widget, check-failed-script and check-left-behind; and the failing course's own code,
`beacon`, `metronome` and `faulty` among it, type-checked as a course does it.

Released as engine v2.30.0 (2026-12-07), on the author's "Tag and push as you feel": a minor tag,
as `lysark/api` doesn't change; nothing under src/ does either, so no lecture's file changes, only
`lysark check`. What a course's script leaves is said on a line of its own, and a script is left
from its first step too, so a lecture whose script fails, or leaves something, only there now
fails the check; one without a script passes or fails as before. The extension stays 0.4.4.
AIS2105 has no scripts, so it can move to it without a change of its own.
Engine CI failed on the release commit 1d1b010 (run 47803639170), in check-left-behind alone:
`lysark check` failed `left-nothing` on CI's machine for "4 textures, 3 framebuffers" of WebGL
objects left, where here it passes (six runs). Those are what three.js makes as it sets up a WebGL
context, the 3 framebuffers of WebGLRenderer's initGLContext and WebGLState's 4 empty textures:
the page's WebGL context was lost and restored as the check ran, which three only logs, and the
check took what the restore made for something the scenes left. A loss forced here gives the same
kind of line, textures and 3 framebuffers and nothing else. The count puts the loss before the
first scene was drawn, the start-up loss of the gotchas' headless Chromium on Windows. Engine CI
passed on the next commit, 6ff98bb (run 47807109734), whose code is the release's: a loss on the
runner, once in the last sixty runs. What would keep it from failing a lecture again is a
proposal ([context-loss-proposal.md](context-loss-proposal.md)).

**A lost WebGL context, the author's yes (2026-12-08)**: "yes to both", the proposal's two small
changes, each landed on its own. The first, scripts/browser.mjs passing
`--use-angle=swiftshader` to Chromium on Linux as on Windows (24cf3ce), failed engine CI (run
48004003616) and is taken out again, mine. The proposal said the renderer would be the one CI
already used; it wasn't. "Export the demo to PDF twice" took 346 s against 179 s the run before
(47813698760), on a runner as fast by its unit tests (78 s both), and "Build and check the test
course" failed in check-trajectories' compare check: joint_1 stood at -1.5 in 6 of 7 samples a
quarter-second apart, and the ghost repeated -0.70, so frames came slower than the samples. Kept,
the flag would slow every course's `lysark pdf` on Linux CI too, for a loss that came once in
sixty runs, and the second change copes with that loss by itself. Which renderer CI's Chromium
picks without the flag is still not read (CI's logs need a sign-in); that it is a faster one is
all the timings say. CI passed on ad3d040, the flag taken out (run 48006457826), the PDF export
taking 181 s again. Back on 2026-12-09, on the author's word (below).

**The check noticing a lost WebGL context, built (2026-12-08)**: the proposal's second change;
how it works is in [course-scenes.md](course-scenes.md), "Freed and counted". scripts/check-offline.mjs's
countGlObjects notes each WebGL canvas's losses and givings back from its first `getContext`,
each with its slide and whether three.js had drawn, kept once it had (three's own listener makes
its counts anew as the context is given back, before the check's runs). `__lysarkContextLosses()`
gives the engine canvas's once the deck has started, and every canvas's before: a loss as three.js
makes the deck's renderer keeps the deck from starting, three reading
`getShaderPrecisionFormat(…).precision` from the lost context, null. A run that lost it checks
neither GPU line, and checkOffline checks the lecture once more in a new browser
(checkAgainIfLost): with no loss, the second run's verdict stands, and what the first alone found
of a kind a loss can't cause fails it too; lost again, it fails, the loss its first problem. A
loss is a warning annotation from every caller. The losses are read with a 5 s limit: page.evaluate
has none, and a page whose main thread never comes free held the check for good (a module looping
as it loads: no report after 150 s without the limit, 35 s with it). It differs from the proposal
in five places, mine, named in its status line. Two reviews, each finding checked by one trying to
refute it: 19 of 19 stood, then 8 of 10, all fixed. 23 mutants, all caught (L17 once didNotStart
was taken out of checkOnce to be tested on its own). The tests: scripts/check-offline.test.mjs
(vitest, stand-in runs), and scripts/check-lost-context.mjs, engine CI's new step "Check a lost
WebGL context": a page of its own with three canvases, and the failing course's lectures
`lost-context`, `lost-at-start` and `never-loads` (scenes `blackout`, `blackout-at-start`,
`endless`). The gate passed: every `lysark check` (demo, baneplanlegging, the test course's four
lectures), the unit tests and types, the API's types, the engine packed and installed as a course
installs it, every check script one at a time, and the failing course's code type-checked as a
course does it.

Released as engine v2.30.1 (2026-12-08), on the author's "Tag and push as you feel": a patch tag,
as the proposal said, `lysark/api` and src/ unchanged, only `lysark check`. A lecture whose check
lost the WebGL context once passes or fails on a second run now; one with no loss passes or fails
as before. The extension stays 0.4.4. AIS2105 can move to it without a change of its own.
Engine CI passed on the release commit 47c6a9c (run 48016009077): "Check a lost WebGL context"
took 78 s, the PDF export 182 s, and no run lost its context (no such warning among the
annotations).

**The flag on Linux again, the author's yes (2026-12-09)**: "yes to the linux flag", knowing it
doubles engine CI's PDF export and failed check-trajectories. scripts/browser.mjs passes
`--use-angle=swiftshader` to headless Chromium on Linux again, as on Windows. In the run with it
(48004003616), check-trajectories' one failure (its compare check, by the check-run annotations)
stopped the test course's step, so check-looks, check-test-course and every step after it
(lysark dev, the failing course's checks, the lost-context check) never ran with the flag.
Before putting it back, every Chromium check engine CI runs was run here with the frames slowed
by a preload (in the session's scratchpad, not the repo) that spends 500 ms of the main thread on
the first WebGL draw of each task: a frame that draws the 3D view comes half a second later, one
that draws nothing doesn't, as on CI, where the print checks, whose stepping frames draw nothing,
passed. So slowed, the old check-trajectories failed its compare check as on CI (joint_1 at -1.5
in 6 of 7 samples), and two checks CI passed, so CI's frames on agilus-duo came somewhat faster
than two a second. Two harsher stand-ins, every frame slowed or every frame held back by a timer,
failed more, mostly where nothing draws (the PDF clock's stepping frames) or where the stand-in
broke the check's own count of frame callbacks; those weren't taken as findings. An audit of the
check scripts (four readers, each timing finding tried by one refuting it) found where a check
reads what a frame changes after a fixed wait. check-trajectories now takes each sample at least
250 ms and one deck frame after the one before, seven of them, then more for up to 20 s until
what it looks for has come (`sampled`); `show` waits for the slide's content to be shown, as its
print part did, not 600 ms; idle's label gets 40 s, not 8 (the camera follows the swept tool for
2 s counted in frames of at most 0.1 s, 20 frames or more); the path slider waits a frame.
check-test-course waits two frames before it reads the cart's setpoint and the renderer's shaders,
and for the content to be shown before it reads the title's stripe. check-editor's edits get the
file's default 20 s, not 6: slowed, Scene Actions' new pose (a choice, a name, the name asked
again, another, the edit) took longer. With drawing frames at two a second all of it passed:
lysark check of the demo and of the test course's four lectures, check-trajectories, check-looks,
check-test-course, check-dev, the failing course's four checks, the lost-context check and the
editor check in Chromium. Not changed, from the audit: check-editor's other fixed waits (it
passed under the flag on CI, and slowed here), the `blackout` scene's loss on its own loop's
third frame, and `lysark check`'s waits of 450 and 300 ms on each slide (both passed slowed).
Which renderer CI's Chromium picks without the flag is still not read; the job installs Mesa
(`libgl1-mesa-dri`, `libegl1`) for Firefox before any Chromium check, so Mesa's llvmpipe is
likely, unconfirmed. `lysark check` and `lysark pdf` start Chromium through the same
scripts/browser.mjs, so a course's on Linux CI gets the flag too with the next engine release,
and its PDF export likely takes about twice as long. A review of the change (three lenses, each
finding tried by one refuting it) found nothing wrong in the checks; what it found was these
docs, not yet written then, and a header that claimed more than the change did, both fixed. At
full speed the gate passed: the unit tests and types, the API's types, every check above, and
the editor check in Firefox too. Engine CI passed on the change, 8766502 (run 48419049368).

Released as engine v2.30.2 (2026-12-09), on the author's "Tag and push as you feel": a patch tag,
`lysark/api` and src/ unchanged. `lysark check` and `lysark pdf` start Chromium with the flag on
Linux too, so a course's CI draws its 3D views with SwiftShader, and its PDF export likely takes
about twice as long; its 3D pictures may differ slightly from v2.30.1's, drawn by another
renderer. The extension stays 0.4.4. AIS2105 can move to it without a change of its own.
Engine CI passed on the release commit 157490d (run 48422760051).

A race in the editor check that SwiftShader made possible (2026-12-14). Engine CI failed on
e6abd1b, a docs and template change, in the editor check in Chromium: leaving a slide whose
widget throws in every frame for a slide with no scene, it found that the widget never ran while
the panel entered that slide. It can't, when no frame comes in that time: the 3D view's fade
before a scene-less slide is entered is a 280 ms timer (src/engine/scene-manager.ts), and a frame
that draws the arm in software WebGL can take longer. Every item before it passed, and the check
had passed on every run since it came (2026-12-03), four of them with SwiftShader. The check now
counts the frames that come while the panel enters, and asks for the widget's error only when
there was one; when none came, it says that this part was not checked, as it does for the other
parts a lecture can't show (scripts/check-editor.mjs, 2i).

The demo's two PDF exports differed once on engine CI (2026-12-26), on 938ae9a, step 19's last
change (run 51922212388, "Export the demo to PDF twice, the same file"). The change can't have
caused it: it builds `dist/demo.html` byte for byte as 28c90bb does, whose run passed the step an
hour before, and the step took 267 s against 271 s then, so the runner wasn't slow. Here the
check passed four times over, eight exports, on Windows with SwiftShader. Which pages differed,
and by how many pixels, is in the job's log and in its artifact `demo-pdfs-that-differ`, which
GitHub shows only to a signed-in account: not read yet. It is the step's first failure on engine
CI since the check came (2e3e290, 2026-12-05); every other failed run since failed in another
step. The one difference seen before was here, page 13 by 771 pixels while a mutant of the clock
was tried (above), likely the floor grid as the GPU drew it, a level apart. If the log names a
page with a scene, the GPU's drawing is the likely cause again, and the check may need to allow
it; a page without one would point at the clock or the page.

Released as engine v2.31.0 (2026-12-26), on the author's "Tag and push as you feel": a minor tag,
the first with `template/`, the files a new course starts from, pinned to it. With it come step
19's README and references (docs/slides.md and docs/api-reference.md, each held to the code by a
test). `lysark/api` doesn't change, and src/ only in comments and in the compiler's and robotics'
lists of keys, exported for those tests; what a lecture's page does is as before. The extension
stays 0.4.4. AIS2105 can move to it without a change of its own. Engine CI passed on the release
commit 2eb4cfe (run 51924506261), the demo's two PDF exports the same file there.

**v2 is under way.** Step 0 of [lysark-v2.md](lysark-v2.md) is done, and the author
confirmed the section 8 decisions. **Step 1 (the split) is done (2026-10-14):**
lectures live in per-course repos and the engine is a package with a `lysark`
command; how that works is in [step-1-split.md](step-1-split.md). The first course repo is
[adamleon/ais2105-lectures](https://github.com/adamleon/ais2105-lectures), pinned to
engine `v2.0.0`, and published at https://adamleon.github.io/ais2105-lectures/.
The first publish (2026-10-13) passed: HTML live 81 s after the push (HTML job 73 s:
Chromium install 24 s, build + offline check 17 s, deploy 18 s), then the PDF job
109 s. The author's github.dev typo fix was live 64 s after the commit. Still open
from step 1: setting up a second computer from the course's `SETUP.md` alone,
deferred until the author has one (not critical).

**Step 2 (images and the print PDF) is done (2026-10-15)**, released as engine
`v2.1.0`; how it works is in [step-2-images-print.md](step-2-images-print.md). Images
referenced from slides are built into the lecture file; the PDF uses a light print
theme, and theme colours come from the CSS tokens (see the colour rule in CLAUDE.md).
The course runs `v2.1.0`: the author moved it with the Update engine workflow (its first
real use), and the published PDF is light. The engine feature freeze has ended.

**Step 3 (the VS Code extension and the visual editor) is under way**, at its test;
how it works is in [step-3-editor-test.md](step-3-editor-test.md). The extension
(`extension/`, Marketplace publisher `simply-wyvern`, ID `simply-wyvern.lysark`) is
a thin host: its panel page loads the editor runtime's files (`src/editor/`, built by
`lysark editor-build`) from `<site>/_lysark/editor/`, where course CI publishes them.
The panel follows the cursor, reloads on save, and saves a camera view into the slide's
frontmatter (V in the panel, or the camera button in its title bar). The first version
(0.1.0, engine v2.2.0) framed the site's page and failed in github.dev in Firefox
(`NS_ERROR_DOM_COEP_FAILED`: github.dev isolates its panels); 0.2.0 with engine v2.3.0
loads the files with CORS instead, and the author confirmed the preview shows in github.dev
and vscode.dev (2026-10-16). A saved view only reached the panel on Ctrl+S, so leaving
the slide and coming back flew to the old view; 0.2.1 with engine v2.3.1 sends it at once
and the runtime puts camera-only changes into the running deck without reloading.
The author confirmed both in github.dev and vscode.dev (2026-10-16): the test is done
and the thin host stays, and desktop VS Code works too. The scene file format is decided
([scene-files-proposal.md](scene-files-proposal.md), all eight decisions as recommended,
2026-10-16). Its step 1, finishing the thin host, is released (2026-11-03,
[editor-host.md](editor-host.md)): extension 0.3.0 is a plain host (read, list, edit, ask;
messages version 3, and still version 2 for courses on v2.3.x), the editing runs in the panel,
images show in the panel, and V works over unsaved typing. The Marketplace has 0.3.0 (the
author confirmed it works) and the engine is tagged v2.4.0; the course moves to it with the
Update engine workflow (done 2026-11-03: the course runs v2.4.0). Step 2, named camera
views, is released (2026-11-04): engine v2.5.0, no extension change. The course runs v2.5.0,
and the author confirmed it works in github.dev the same day. How to write them is in
[scene-files.md](scene-files.md). The demo lecture has `scenes/arm.yaml` with two views.
Baneplanlegging's camera blocks can now become names (the author's choice). Next: step 3,
Save view as…

What tripped the author up while trying it: the panel updates only on Ctrl+S (github.dev's
auto-save doesn't count), and the two errors hit (a copied slide's duplicate `id:`, and a scene
returning after another scene ran) didn't say what to do. Engine v2.5.1 (2026-11-04): the
panel's hint starts "Ctrl+S in the text updates the preview", and those two errors name the
slides, the line in slides.md and the fix.

Step 3, Save view as… (Shift+V), is built and checked (2026-11-05), released 2026-11-09: engine
v2.6.0, no extension change. The panel opens its own dialog (VS Code's lists may only open right
after a click on the panel's buttons); Scene Actions… offers the same in VS Code's list. The
proposal asked for it to be tried in github.dev before release (a two-file edit and its undo);
the real-extension check does that in VS Code for the web, and the author tried it on
2026-11-09 with steps 4 to 7 (see "Released" below).

Step 4, named poses, is built and checked (2026-11-06), released 2026-11-09: engine v2.7.0, no
extension change. `poses:` in a scene file (a q list in joint order, or a mapping of some
joints), used as `joints: <name>` and a trajectory's `from:`/`to:`; the build checks a list's
length and the joint limits against src/scenes/joints.ts, a table of each scene's joints that a
test keeps in step with the URDF files and the pendulum scene's constants.

Step 5 lands in three parts. 5a is built and checked (2026-11-06), released 2026-11-09: engine
v2.8.0, no extension change. J opens joint sliders in the panel (src/editor/joint-panel.ts), which
move the robot at once; P saves the joints moved into the pose the slide names or into its own
`joints:` block (src/editor/pose-edit.ts), put into the running deck in place. A slide's own
slider now follows its joint (src/main.ts), its own small engine change.

5b is built and checked (2026-11-07), released 2026-11-09: engine v2.9.0, no extension change.
Shift+P, "Save pose as…" (only this slide, an existing pose, a new pose, creating the scene file
if needed), in the dialog Shift+V uses (runtime.ts, openChoiceDialog) and in Scene Actions….

5c is built and checked (2026-11-07), released 2026-11-09: engine v2.10.0, no extension change. A
ring at the robot's tool while the joint sliders are open (src/editor/tool-handle.ts); dragging it
solves the scene's position IK (src/scene/ik.ts) and jogs the joints as the sliders do. The arm
scene now exposes `ik` too. That finishes step 5.

Step 6 is built and checked (2026-11-09), released the same day: engine v2.11.0, no extension change.
`objects:` in a scene file (box, cylinder, sphere, frame, or an invisible point; `at`, `rotate`,
`material`, `parent`), by decision 7 (y up, `at` at the middle of the underside, turns in
degrees, colours as named presets, each a `--object-*` token). The compiler checks them
(src/compiler/scene-files.ts, with src/scenes/anchors.ts, each scene's anchors, kept in step by
a test) and they travel with the deck as data (`Deck.objects`); the scene manager adds them when
a scene is first built (src/scene/objects.ts), each an anchor. In the panel, a change to an
object loads it afresh (from step 7, a new place goes in at once).

Step 7 is built and checked (2026-11-09), released the same day: engine v2.12.0, no extension change.
M in the panel (src/editor/object-handles.ts) shows a ring on each object of the scene: dragging
it moves the object along the floor (with Shift, up and down), and a dot beside it turns the
object about the vertical, to the centimetre and the whole degree. Letting go writes only the
numbers of `at` or `rotate` that changed into the scene file (src/editor/object-edit.ts),
refused if the file has the object elsewhere than the panel shows (unsaved typing). New text
whose objects of the scene on screen differ only in where they are, dragged or typed, goes into
the running scene in place (runtime.ts, `placeObjects`); any other change to an object still
loads the panel afresh. Next in docs/scene-files-proposal.md is step 8, models from `assets/`.

**Released (2026-11-09):** GitHub Actions were off on the author's account from 2026-11-06 (the
education plan had expired), so steps 3 to 7 were checked locally before each push. The plan is
back: engine CI passed on step 7's push (9a63463), and v2.6.0 to v2.12.0 are tagged on their
steps' commits (20675c8, 6bf9cf9, defeca7, defbfbd, 59c2cf9, 74d13a1, 9a63463). The course runs
v2.12.0 (Update engine, then Publish lectures, live 16:34 UTC). The author tried steps 3 to 7 in
github.dev on Baneplanlegging the same day: they work. Two things looked like failures first: a
preview opened before the site was republished still ran v2.5.1 until the page was reloaded (the
panel's hint shows which: from v2.8.0 it ends "J: pose the robot"), and the panel's keys work only
after a click in it (it follows the cursor in slides.md, but keys typed there go into the text;
now in scene-files.md and lysark-v2.md section 5). Next: step 8, models from `assets/`.

Step 8 is released (2026-11-12, below): engine v2.13.0, no extension change.
The author confirmed decision 9 of scene-files-proposal.md (all four parts as recommended) the
same day: `model: <path>` with `unit: mm|cm|m` and `up: y|z`; paths from the lecture folder, as
for images, the file in the lecture folder or the course's `assets/`; at most 5 MB per file; and
a course commit later (below). An object's model is an STL (binary or text) or a GLB without
textures. The compiler checks the text and reports each model with its scene file and line
(src/compiler/scene-files.ts; src/compiler/model-types.ts holds the checks that need no parse,
shared with the build and the panel). The build (vite-plugin-slides.ts) finds each file as it
finds images, checks it (src/scene/model-check.ts, which parses with three's loaders, in Node)
and inlines it once as base64 in the slides module's `models` export; the deck gets a model
loader (src/scene/models.ts, with the loaders) only when a scene it runs has a model
(vite-plugin-lecture.ts, `Deck.models`), so other lectures are unchanged. The scene manager
parses the models before it adds the objects, and src/scene/objects.ts (`fitModel`) stands each
on its `at` (the middle of its bounding box's underside, after `unit` and `up`) with the preset
material and records `userData.middle` for M's ring, for every shape. The panel reads the files
through the host after the images (src/editor/panel-models.ts), with the same checks and a
"Models not shown:" banner; any change to a model object but its place loads the panel afresh.
Refused (each with a message): textures (step 9), data outside the .glb, Draco and meshopt,
skins, GPU instancing, unknown required glTF extensions, Git LFS pointers. A GLB's lights,
cameras, lines, points and animations are left out without a word. The demo has a bracket
(models/bracket.stl, mm, z up) and a tray (models/tray.glb) on the table, made by
scripts/make-demo-models.mjs, and the engine repo now has a `.gitattributes` (`*.stl binary`,
`*.glb binary`). Checked: vitest, build:demo and check:demo, check-editor in Chromium and
Firefox (with a new section on the models), check-extension with this editor and v2.12.0's (so
extension 0.3.0 serves `../../assets/*.stl` to the panel), and the Baneplanlegging build. A review (2026-11-10) then found and fixed: GLB
layouts that got past the checks (a second JSON chunk, a list written as an object, a skin or
GPU instancing on a node alone; what three.js built is now checked too, and the loader may ask
for no other file); letter case above the lecture folder (`../L1/`) and in the name of the
course's assets folder, which Windows let through, now checked all along the path, for images
too; model paths only the panel refused (a name starting with '.', ~ and a digit, a ':', a
link), now refused by the compiler and the build; and `lysark dev` not reloading after a rename
that fixed letter case. Its proposals (a GLB's own colours and the file's own origin at minimum
priority, as they go against decision 7; `unit: in`, one parse per file, a total per lecture,
image paths the panel can't read refused as model paths are, a GPU-memory check in
check-offline before step 9, and step 9's blocker in the released panel's security rules) are
in scene-files-proposal.md, "Proposals from step 8".

**Released (2026-11-12):** v2.13.0 is tagged on 3cd20ba, after engine CI passed on it. The
course runs v2.13.0 (Update engine, then Publish lectures, 08:05 UTC). Timed locally first
(2026-11-10, two independent runs, a 4,999,984-byte binary STL of 99,998 triangles): the build
takes 0.6-0.7 s longer; the student file is 7.9 MB (3.3 MB gzipped) and the model slide's first
frame comes 0.12-0.17 s later; with a GPU the frame rate is unchanged (without one, 100k
triangles drop it to 14-32 fps); each fresh panel page takes 0.25-0.4 s longer with a GPU. The
author then tried a model in the course's `assets/` in github.dev on Baneplanlegging: it shows,
and a save with it is no noticeably slower than without, so the 5 MB limit stays. (The
browser's Network tab showed no read of the file, even on a reload of the page, so it says
nothing about whether github.dev keeps the file.) The PDF shows models: `lysark pdf` waits for
the scene manager, which waits for the models; checked locally on the demo and on a 5 MB
lecture. The course commit of decision 9 followed: `.gitattributes` (`*.[sS][tT][lL] binary`,
`*.[gG][lL][bB] binary`, as SolidWorks writes `.STL` in capitals) and a README "Models" section
(paths, `unit` and `up`, M to move, 5 MB, no Git LFS), whose example was built into
Baneplanlegging and offline-checked. Next: the discussion below.

Engine v2.13.1 (2026-11-12), a fix on its own: an anchor name that is also a member of every
JavaScript object (`constructor`, `toString`, `valueOf`, `__proto__`, …), written in a slide's
`camera: lookAt`, its `anchored:` or a named view's `lookAt`, found that member instead of nothing,
so the "unknown anchor" warning was skipped and the deck threw `getWorldPosition is not a function`
(V in the panel too). The three lookups (src/main.ts resolveCameraPose, src/overlay/anchor-layer.ts
show, src/editor/runtime.ts currentView) now take own keys only (`Object.hasOwn`), as
src/scene/objects.ts and step 7's handles already did; src/overlay/anchor-layer.test.ts covers the
layer. Written on 2026-11-09 as v2.11.1 on branch `claude/vibrant-matsumoto-662c6a` (202e56a),
which waited while Actions were off, and ported onto step 8 unchanged. The compiler already
refuses an object named like that (src/compiler/scene-files.ts).

**Finding one's way in slides.md** (raised after step 8, as the author asked on 2026-11-09):
while scrolling it was hard to tell which slide you are on and where slides meet, and each
slide's settings block dominated its text. After a prototype in VS Code for the web the author
chose (2026-11-13) "Markdown + plugin": `slides.md` stays in VS Code's own Markdown editor, the
settings blocks are folded when the file opens, and Lysark adds no slide list of its own.
Extension 0.4.0 is released (2026-11-14; built from ac0e55d, whose engine CI passed); no engine
change. The author tried it in github.dev on Baneplanlegging the same day: "perfect". How it works, and its
limits: [slide-navigation.md](slide-navigation.md). It works on a lecture's
`lectures/<name>/slides.md` in a Lysark course (or the engine repo) and leaves every other file
alone. A markdown-it plugin for VS Code's Markdown extension blanks the settings blocks of an
open lecture before Markdown reads it, so the Outline, breadcrumbs, Quick Outline and sticky
scroll show only the slides' headings (through a road VS Code doesn't document); each block is
an "imports" folding range, folded by `editor.foldingImportsByDefault`, which the extension
turns on for Markdown; each slide's opening line carries a separator (`slide 4 · ptp`); and
**Lysark: Fold or Unfold Slide Settings** folds or opens them all. VS Code folds the blocks the
first time a lecture opens in an editor and then keeps the folds as left, also on reopening, so
a slide the author adds stays open until folded (the prototype showed this too; folding every
block on every opening is written down as a proposal in slide-navigation.md, "Not built"). While
a new slide is half typed, the blocks of the last text that split into slides are kept where
they still stand (extension/src/slide-blocks.ts, `SlideTracker`), so the blocks after it stay
folded. A text that splits without one of them counts as half typed only if one of their `---`
lines changed sides or the text ends inside an open code fence, so a finished edit such as a
slide put inside a code fence counts at once. A code review and a hands-on test (2026-11-13 and
14) led to the lecture-only rule, plain (not "imports") ranges in a file opened with nothing to
fold, leaving a file opened half typed as it is, that test for half typing, and a fold command
that works with no block on screen and refuses to fold where the plugin is missing. Checked by
vitest and by a new first section of `scripts/check-extension.mjs` (which also types a slide
between two), with this engine's editor and v2.12.0's. Released by uploading the `.vsix` that
engine CI's extension job built to the Marketplace.

Engine v2.13.2 (2026-11-23, pushed and tagged on 101d204), three small fixes v2.13.1 left as
proposals, each its own commit; no format change, no extension change. Channel names: a name
every JavaScript object has (`constructor`, `toString`, `valueOf`, `hasOwnProperty`, `__proto__`)
in a slide's `joints:`, a slider's or plot's `bind:`, `idle:`, a trajectory or an anchored
vector's `joints:` found that member: it threw (the vector's in the frame loop, freezing the
deck), wrote onto JavaScript's own `Object`, or blanked a task-space trajectory's joint graph.
Every lookup of a channel or joint by an authored name now takes own keys only (`channelNamed`
in src/engine/channel-binding.ts, src/scene/ik.ts, and the panel's pose code in
src/editor/runtime.ts), so such a name warns "unknown channel" like a misspelled one; the
compiler's check that a trajectory's ends set the same joints takes own keys too. The frame
loop: an exception in a frame left `ticking` true with no frame coming, so one bad frame froze
the deck until a reload. The loop is now src/engine/frame-loop.ts: it catches an exception in a
frame and reports it as an uncaught one would be (`reportError`: in the console, so `lysark
check` still fails on it, and to the page's error listeners, so in the panel it reaches VS
Code's status bar for 8 s), once per message and at most 20 messages a page; then it asks for
the next frame or stops as before (a settled scene-less slide stops it entirely, §3). An error
with no message (a thrown object without a prototype) can't stop the loop either, and time a
throwing channel leaves unspent in the motion step is dropped (src/engine/motion-system.ts), so
it doesn't run all at once when the throwing stops.
Silent saves: while a view or pose waited for VS Code's answer, V, P, Shift+V, Shift+P and Scene
Actions' saves returned without a word; they now show "A save is still on its way; try again in
a moment." (runtime.ts, `saveInFlight`). Checked: unit tests that fail on the old code, a
scratch lecture stepped in Chromium and Firefox before and after (a slide per bad name; a throw
injected into the frames), and a new section of scripts/check-editor.mjs whose stand-in host
holds back its answer to an edit (`holdEdits`) while the other saves are pressed.

**Step 9, textured models, is built (2026-11-25), not yet pushed or tagged:** engine v2.14.0, no
extension change, in two commits. The author decided it the same day (decision 10 in
scene-files-proposal.md). 9a, the small change textured models wait for
(scene-files-proposal.md, "Proposals from step 8"): src/scene/dispose.ts frees every texture a
material holds (any texture-valued property, and a ShaderMaterial's uniforms) and lines and
points as well as meshes, each geometry, material and texture once however many share it; and
`lysark check` (scripts/check-offline.mjs) records three's GPU counts (`renderer.info.memory`,
geometries and textures) before the first scene, through a setter on `window.__lysark` installed
before the page's scripts, and after every scene has been shown requires the same counts on a
slide without a scene. three r185 keeps one texture of its own for the page from the first lit
frame (`DFG_LUT`, its lighting table, 16 × 16); the check finds it through a lit material's
uniforms and allows exactly it. The demo ends 0 geometries and 1 texture (that table), and
Baneplanlegging 0 and 0 (no lit material: the KUKA's Collada materials aren't three's
physically-based ones). Shown on a scratch copy: with a textured mesh in the stage, the old
dispose.ts leaves one texture per scene and the check fails ("4 textures … a scene left GPU
memory behind"); with the new one it passes. No engine release of its own: it lands with step 9.

9b, `material: file` (scene-files.md, "A GLB's own materials"): a model keeps its file's materials and
textures only with `material: file` on its object; without a `material:` line a GLB with textures
stops the build at its `model:` line (write `material: file`, or a colour); on an STL it is a
compile error; with a colour the file's look is left out, as before. The compiler reports each
model's look (`ModelRef.look`: file, preset or default) and the build and the panel check a file
once per unit and look (vite-plugin-slides.ts `readModels`, panel-models.ts). With
`material: file`, src/compiler/model-types.ts (`ownLookProblem`) now (with the answers and
their review, below) requires PNG or JPEG images inside the file, at most 2048 px a side (read
from the PNG's IHDR or the JPEG's frame header, `pngSize`/`jpegSize`, in Node without decoding)
and 16,777,216 pixels in all, counted as the copies the graphics card holds; it refuses KTX2,
WebP and AVIF, an image at an address, a see-through material (BLEND, transmission and what
builds on it; a cut-out MASK material is shown), a material more metallic than 0.6 without a
metallic texture (the stage has no environment map: at metalness 1 the demo's tray shows near
black), a texture the file lacks, and a textured mesh without the texture coordinates it uses;
a required extension must be one GLTFLoader reads. A mesh without a material is shown grey
(three's default would be fully metallic). src/scene/model-check.ts parses the
file without its images (Node has no `<img>`) and checks what was built for a see-through
material too. The route that never fetches (src/scene/models.ts, `fileImages`): a GLTFLoader
plugin's `beforeRoot` turns each image's bufferView into a `data:` address in the parser's JSON,
the loading manager lets exactly those addresses through (`own`; anything else still throws
"asks for another file") and hands every `data:` address to a TextureLoader (an `<img>`), so
GLTFLoader's ImageBitmapLoader (which would fetch a `blob:` address) never runs; an image that
doesn't decode rejects the parse with its name rather than GLTFLoader's console line with the
whole address. With a preset (and in the build's check), the plugin takes the materials'
textures out first, so no image is asked for. Own-look meshes keep `uv`…`uv3`, `color` and
`tangent`; objects.ts `fitModel` leaves their materials. The demo: models/tray.glb now has its
own colours (teal, an orange divider) and models/marker.glb is a 6 cm box with an 80 × 80 PNG
fiducial marker on each face (scripts/make-demo-models.mjs, with `png()` and `jpeg()` added to
src/scene/model-test-files.js), both `material: file` on the objects slide. One check-infra fix
came with it: on Windows, headless Chromium's default GPU start lost every page's WebGL context
once in its first seconds, and with the marker the first scene's shaders linked in that window,
so check:demo failed on three's shader errors; scripts/browser.mjs now names ANGLE's SwiftShader
on Windows (`--use-angle=swiftshader`, the renderer it used anyway), and the loss is gone. Checked:
vitest (522, from 493), tsc, the extension's build and tsc, check-editor in Chromium and Firefox (the
marker's texture an `<img>` from a `data:` address, no `blob:` request; the marker without its
`material:` line named in "Models not shown:"), check-extension with this editor and v2.12.0's
(the released extension 0.4.0's panel shows the texture), build:demo and check:demo (0 requests,
GPU memory back to 0 geometries and 1 texture), the student file in Firefox, Baneplanlegging, and
the PDF (the objects page shows the marker's texture and the teal tray). In the student file the
marker's texture leaves the GPU when the arm scene is put away and is uploaded again when it
comes back (Chromium and Firefox); on a scratch copy whose dispose.ts doesn't free textures,
check:demo fails ("2 textures … a scene left GPU memory behind").

Step 9 then had a code review and a hands-on test with real Blender 5.2 exports (2026-11-26), and
their findings are fixed in more local commits, still not pushed. `jpegSize` read `FF 00` as a
marker with a length, where libjpeg (both browsers) skips it to the next `FF`: a crafted JPEG
hid a 4096 × 4096 frame header behind a 16 × 16 one, passed the build and the panel, and showed
at 4096 in both browsers. It now refuses `FF 00` and the markers libjpeg refuses. A
`metallicFactor` that isn't a number (three takes `"1"` as 1) is refused as a broken file;
`KHR_texture_transform`'s `texCoord` counts only when extensionsUsed lists it, as GLTFLoader
reads it; a JPEG labelled `image/jpg` is read as a JPEG. The panel no longer leaves a file out for
every object when one object's unit or look fails: `loadModels` returns `leftOut` (the objects
refused, as `modelObjectKey`: scene file and name), runtime.ts puts it in
`window.__LYSARK_MODELS_LEFT_OUT__`, and deck-from-source.ts finds those objects in its scene
files and hands them to `modelLoader`, which skips them. (A key by unit and look wouldn't do: the
compiler gives an object without a `material:` line `grey`, so the deck can't tell it from one
with `material: grey`.) check-editor now adds a grey copy of the marker while the marker has no
`material:` line, and requires the copy shown. Messages: the over-5 MB advice for a GLB names
its textures and Blender's Images: JPEG Format; 4096 says how to scale an image down in Blender;
BLEND names the Principled BSDF's Alpha; WebP names Blender's settings, and without a
`material:` line says at once that WebP can't be shown; a left-out `metallicFactor` says
Blender leaves it out at Metallic 1. `lysark check` waited a fixed 450 ms before looking for
three's lighting table, so a lecture whose only lit scene was on one slide and built slower
than that failed the GPU check falsely; it now waits until the scene manager isn't busy, in
both directions (shown on a scratch lecture whose scene builds 1.2 s slower: the old check
fails, the new one passes).

The author answered step 9's questions on 2026-11-26 (decision 10 in scene-files-proposal.md),
and three more local commits build the answers, still not pushed. "Refuse textures" meant
textures over 2048 pixels, as built. A file's textures may have at most 16,777,216 pixels in all,
four 2048 × 2048 (the review had packed 290 flat 2048-pixel PNGs, about 6.5 GB of GPU memory, into
a GLB that passed): model-types.ts (`ownLookProblem`, `MAX_TEXTURE_TOTAL_PIXELS`) counted each
image a material's texture uses once (each copy since the review, below), from the same
headers, and the message names the file, so
`checkModel` and `modelBytesProblem` now take the path, which vite-plugin-slides.ts and
panel-models.ts pass. Cut-out materials (MASK, Blender's alpha clip) are allowed and BLEND stays
refused, its message (`MODEL_BLEND_ADVICE`) now naming alpha clip: a Math node set to Round
between the texture's Alpha and the Principled BSDF's Alpha, as the glTF exporter's docs say.
three r185 cuts the shadow out by itself (WebGLShadowMap's `getDepthMaterial` gives a material
with a map and an alphaTest a depth material with both), but that depth material leaves out the
colour's own alpha, so `parseModel` moves it into the alphaTest (models.ts, `shadowedCutOut`;
a colour cut out entirely is not drawn). Alpha painted on vertices can't be moved so: such a part
casts its whole shadow (scene-files.md says so). The demo has models/sign.glb, a warning sign on
the table: one 80 mm square whose 64 × 64 RGBA PNG's surround is cut out (`png()` in
model-test-files.js writes RGBA with `alpha: true`); check-editor requires a MASK material's
alphaTest to be the file's cutoff, read from the GLB's own JSON. A mesh without a material is
grey: `parseModel` marks a mesh whose material isn't one of the file's (no `materials` entry in
GLTFLoader's `parser.associations`) with `userData[WITHOUT_FILE_MATERIAL]` (object-types.ts), and
`fitModel` gives it the grey preset, made only then; check-editor requires grey exactly there.
The author also approved scripts/browser.mjs's `--use-angle=swiftshader` on Windows (Gotchas,
below), and asked for a switch that lifts the size limits for other kinds of presentations or
testing: first a proposal, then decided the same day and built (decision 11, `limits: off`,
below). Checked:
vitest (539, from 528), tsc, the extension's build and tsc, check-editor in Chromium and Firefox
(the sign's material with alphaTest 0.5, its texture an `<img>` from a `data:` address),
check-extension with this editor and v2.12.0's (extension 0.4.0's panel shows the sign's
texture), build:demo and check:demo (0 requests, GPU memory back to 0 geometries and 1 texture),
Baneplanlegging, and the PDF (the objects page shows the sign cut out to a triangle on the white
page). On scratch lectures in Chromium and Firefox, a 0.6 m cut-out sign casts a triangular
shadow, next to the same sign opaque casting a square one; and a demo copy whose tray has a mesh
without a material shows it grey and passes check-editor. With Blender 5.2: a crate whose
sticker's Alpha goes through a Math node set to Round exports as MASK (cutoff left out, so 0.5)
and shows the sticker cut out to a disc, its shadow round; of the hands-on test's exports,
crate-nomat.glb (a cylinder without a material) now builds and shows grey, crate-decal.glb
(BLEND) gets the new message, and the review's 290-texture file is refused by the total
(1,216,348,160 pixels).

The answers then had a review (2026-11-26), and three more local commits fix what it found,
still not pushed. The total counted each image once, but three uploads an image again for each filter
and wrap its textures read it with (GLTFLoader keeps a texture per image and sampler index and
sets its filters and wraps from the sampler; WebGLTextures uploads once per filter, wrap and
colour space), and again without sRGB where data such as a normal map reads it through a texture
of its own. A 228 kB GLB reading one flat 2048-pixel PNG through 108 samplers passed and would
hold about 2.4 GB; in Chromium a 1024-pixel one read through 40 samplers held 40 WebGL textures
of one image. `ownLookProblem` now counts a copy for each image, sampler settings as GLTFLoader
reads them (`samplerSettings`: a value it doesn't know as glTF's default, a name from Object's
prototype as itself) and colour space; data counts as sRGB only where it reads, uncopied, the
very texture a colour (`COLOUR_TEXTURES`) sets sRGB on. On crafted files in Chromium and Firefox
the count matched three's WebGL textures in eight cases and was one over in the ninth (a normal
map through a turned copy of the base colour's texture, which three happens to copy after
setting sRGB); never under. The message adds "held as 5 copies" and why, naming Blender's
Interpolation and Extension. This changes how the author's limit is counted, not the limit:
decision 10 says so, and the author confirmed it on 2026-11-27. check-editor's "grey exactly where the file
gives a mesh no material" never saw such a mesh (no demo model has one): it now makes a GLB of
a red box with a box without a material on it, serves it as if it were in the lecture folder
(`host.made`), shows it with `material: file` beside the marker's grey copy, and requires the
bare box grey and the other red; with `parseModel`'s marker taken out, it fails. The 9b
paragraph above now states the current checks (it listed MASK and a mesh without a material
among the refusals). Checked: vitest (543, from 539), tsc, the extension's build and tsc,
check-editor in Chromium and Firefox, check-extension with this editor and v2.12.0's,
build:demo and check:demo, Baneplanlegging, and the PDF.

**`limits: off` (decision 11), built 2026-11-26** in four more local commits, not pushed (engine
still 2.14.0, unreleased; no extension change). The author asked for a switch that lifts the size
limits ("its not useful for lectures, but could be used for other types of presentations or
just testing") and chose `limits: off`. A scene file may say it at its top. The compiler
(`readLimits` in scene-files.ts) takes exactly the word off as written, also in a `%YAML 1.1`
file, where a bare off reads as false, and refuses anything else at its line, naming the one
value; the unknown-key message lists 'limits', and 'limit' gets the did-you-mean. Each `ModelRef`
carries `limits: 'on' | 'off'` (a string rather than a boolean: it reads as the scene file writes
it, and as the checks' last argument `'off'` says what it does where `true` wouldn't).
`modelSizeProblem`, `modelBytesProblem` (`ownLookProblem`) and `checkModel` take it last, `'on'`
when not given, and with `'off'` skip only the 5 MB, the 2048 px side and the texture total;
every correctness check stays. The build (`readModels`) and the panel (`contentProblems`) check a
file once per `modelReadWay` (unit, look, limits), so a file shared with a scene file that keeps
the limits is refused at that file's line and still shown for the other (`leftOut`). Found while
building it: text that changes only the `limits:` line changes no object, so the panel would have
put it into the running deck in place without checking the models again; `updateInPlace` now
loads afresh when `limitsChanged` (panel-models.ts) says so, and check-editor fails without it.
For a file over the 32 MB VS Code's editor reads (extension 0.4.0 answers only "larger than 32
MB"), the banner says `the model '…' is larger than 32 MB: VS Code's editor reads at most 32 MB
per file, so the preview can't show it.`, then `The lecture still builds, because its scene file
says limits: off` (since the review, below, `Its size doesn't stop the build, …`), or without the
line `The lecture doesn't build with it either:` and the build's size advice. The messages for the three limits don't mention the line (lectures keep the
limits; scene-files.md documents it). The editor's saves keep the line (a test per save path).
check-editor adds a 5,000,134-byte STL it makes (`overLimitStl` in model-test-files.js) and a
model its stand-in host answers as too large, without and with the line (about 3 s more).
Checked: vitest (570, from 543), tsc, the extension's build and tsc (extension/src unchanged),
check-editor in Chromium and Firefox, check-extension with this editor and v2.12.0's,
build:demo and check:demo (0 requests, GPU memory back to 0 geometries and 1 texture),
Baneplanlegging (build and check, 0 and 0), and the PDF (12 pages, as before). Hands-on, on
scratch lectures: a 40,145,808-byte GLB (557,568 triangles)
under `limits: off` builds (a 54.7 MB student file), passes `lysark check` (0 requests, GPU memory
back to 0 geometries and 1 texture) and shows from `file://` in Chromium and Firefox; without the
line the build stops at its line ("the model is 40.1 MB"); in VS Code for the web with extension
0.4.0 (check-extension's pinned build, a one-off run), the panel shows a 6 MB STL of the same
lecture and names the 40 MB GLB with the new words. Next: once the author has seen how the total
is counted (decision 10), push, let engine CI pass, tag v2.14.0, and move the course with Update
engine (the course has no `model:` lines, so the new stop for a textured GLB without `material:`
breaks nothing); the author can then try a textured GLB from Blender in github.dev, and
`limits: off` on a presentation that isn't a lecture.

**The `limits: off` review (2026-11-26)** found no way past the limits and no blocking bug, and
seven more local commits fix what it did find, not pushed. The panel's 32 MB line with the line
said "The lecture still builds", which the panel can't know: it never reads the file (the build
may still refuse it, a see-through material say), and another scene file showing the same file
may keep the limits, where the build stops. It now says `Its size doesn't stop the build,
because its scene file says limits: off`, and names such a file once, as for the host's other
reasons: at the first object whose scene file keeps the limits, or else at the first. A
`limits: off` in a scene file without models (only views, say) while another file with the same
base has the objects, with models that keep the limits, lifted nothing without a word;
`readSceneFiles` now refuses it there and names that file. `limits:` written under an object
says it is a line of the scene file. Past about 400 MB of models in all the build died with
Node's `ERR_STRING_TOO_LONG` and no line; `readModels` now adds up the sizes on disk and stops at
the model's line before base64 would pass Node's `MAX_STRING_LENGTH`, where it could only fail
(`MAX_MODELS_BYTES`). A new test file, `vite-plugin-slides.sizes.test.ts`, tells the plugin
larger sizes for small files (`statSync`) and notes what it reads, so it needs no large file; it
also pins that a file over 5 MB is never read when an object with the limits off comes first
(a mutation of that survived before). A scene file's YAML error no longer ends "at line 7,
column 1:" (from before step 9). Comments and scene-files.md say "unit, look or limits", and
scene-files.md's example gives the right line. scene-files-proposal.md lists the first three
under decision 11 for the author; the rule itself is unchanged. `limitsChanged` in runtime.ts is
still checked only by check-editor, which fails without it (runtime.ts needs the browser).
Checked: vitest (576, from 570), tsc, the extension's build and tsc (`extension/` unchanged),
check-editor in Chromium (49 s) and Firefox (44 s), check-extension with this editor and
v2.12.0's, build:demo (4,276.47 kB) and check:demo (12 slides, 0 errors, 0 requests, GPU memory
back to 0 geometries and 1 texture), Baneplanlegging (15 slides, 0 and 0), and the PDF (12
pages at 3200 × 1800, as before). Hands-on with `lysark build`: a 410 MB file under `limits: off`
stops in 140 ms at its line, and a misplaced line and one under an object give their messages.

**Step 9 released (2026-11-27).** All of it was pushed, engine CI passed, the author confirmed
counting copies (decision 10) and saw the review's additions to `limits: off` (decision 11), and
it is tagged `v2.14.0`. Next: the author moves the course with Update engine (the course has no
`model:` lines, so nothing in it changes) and tries a textured GLB from Blender in github.dev.

**Extension 0.4.1 and engine v2.14.1, built 2026-11-27** in five local commits (d921a00, d750a20,
89ec7be, 71e908a and the version commit) and four after their review (6cbb7e6, 1afd23e, 593e629
and the one with this sentence), not pushed or tagged. The author asked for both
changes the same day ("yes, build extension 0.4.1"). The preview opens on the slide the cursor is
in ([slide-navigation.md](slide-navigation.md), "The preview opens on the cursor's slide"):
`startingSlide` and `editorShowing` (extension/src/logic.ts) find the cursor's slide with the
compiler's `slideRanges` and `slideAtLine`, in the editor showing the document (the active one,
else a visible one); no such editor, a cursor above the first slide or a text that doesn't split
gives slide 1, as before. The Preview starts with that slide and the first `lysark:source` names
it, which every engine from v2.3.0 puts into the page's address before the deck starts, so slide 1
is never shown first and no engine change is needed. ▷ on a preview already open keeps the slide
the panel shows: it shows another where the author went in the panel, which a reload shouldn't
undo, or, as in 0.4.0 and also after Ctrl+S, when the cursor is in a slide the panel didn't have
yet (just typed), until the cursor moves again; slide-navigation.md's "Not built" has a proposal
for that case, from the review. A model over the 32 MB VS Code's editor
reads: the extension answers `{ error: 'larger than 32 MB', bytes }` (`stat.size`, for text and
bytes reads; the error unchanged, so the released v2.14.0 panel reads it as before), and the
v2.14.1 panel (panel-models.ts) says `the model 'models/part.glb' is 41.2 MB, more than the 32 MB
VS Code's editor reads per file, so the preview can't show it.`, in the build's MB format
(`megabytes` in model-types.ts, now exported with the limit to show the size is over: 32,000,001
bytes is 32.000001 MB), then `Its size doesn't stop the build, because its scene file says limits:
off` or `The lecture doesn't build with it either:` and the advice. Without `bytes` (extension
0.4.0), or with anything but a whole number over the limit, the v2.14.0 words stay. `bytes` is
optional, so the messages stay version 3 ([editor-host.md](editor-host.md) says why) and the two
can be released in either order. lysark-v2.md's step 9 entry no longer says "not yet released".
The review found no correctness bug. Its fixes: the panel says a size only for a whole number
of bytes (32,000,000.4 read "32.000000 MB, more than the 32 MB"); the reason for ▷ again, which
first said the panel differs from the cursor only where the author went in the panel; and
scene-files-proposal.md no longer calls step 9 "not yet released". Checked after the fixes:
vitest (585, from 576), tsc, the extension's build (131.3 kB) and tsc (it has no `npm test`; its
unit tests run in vitest), check-editor in Chromium (53 s) and Firefox (49 s), whose stand-in
host answers one model over 32 MB without its size and one with it, check-extension (543 s for
three editors) with this editor (the preview opens on slide 7 where the cursor is, with one
navigation, and a 32,000,001-byte model made in the course is named as 32.000001 MB), v2.12.0's
(it opens on slide 7 too; that editor has no models) and v2.14.0's, built from its tag, the
release the course runs until it updates (slide 7 too, and the model in v2.14.0's words),
build:demo (4,276.47 kB) and check:demo (12 slides, 0 errors, 0 requests, GPU memory back to 0
geometries and 1 texture), Baneplanlegging (4,258.44 kB; 15 slides, 0 and 0; the course repo
unchanged), and `npm run package` in extension/ as CI runs it (vsce 3.9.2: lysark-0.4.1.vsix, 6
files, 47.66 KB, written outside the repo). Next: with the author's
yes, push; engine CI must pass, and its extension job builds the `.vsix`; the author uploads that
`lysark-0.4.1.vsix` to the Marketplace, and after their yes tags `v2.14.1` and moves the course
with Update engine. To try by hand: close the preview, put the cursor in slide 4 of
Baneplanlegging's `slides.md`, and press ▷.

**0.4.1 and v2.14.1 released (2026-11-27).** Pushed, engine CI passed (run 46028298914, whose
extension job built `lysark-0.4.1.vsix`), and tagged `v2.14.1` on the author's yes ("tag it").
On 2026-11-28 the author uploaded it (the Marketplace lists 0.4.1) and moved the course with
Update engine (course commit b8197ec, published green). They tried 0.4.1 by hand. The preview
opens on the cursor's slide, and on slide 1 from slide 1. A panel on slide 6 stays there when
focus goes to the editor without the cursor moving, and goes to slide 4 when they click into
slide 4.
The course's PDF publish had failed on 2026-11-25 and 11-27 (the HTML went out, the PDFs
didn't). In the PDF job, deploy-pages couldn't find the artifact uploaded a second earlier: "No
artifacts named "pages-full-1" were found". This is a GitHub bug, [actions/deploy-pages#451](https://github.com/actions/deploy-pages/issues/451),
which has got much worse since about 2026-11-22; the upload is listed only after a delay of up to
seconds. A separate deploy job wasn't enough on its own for others, and checking the REST listing
first didn't help either, because deploy-pages uses another listing. With the author's
yes ("fix the publish too"), the course's `build.yml` now tries each publish again after 10 s
and after 60 s, in both jobs (course commit 91fd68f, with a line in its README). A try that
can't find the artifact publishes nothing. Its first run (46060881505) passed: the PDF job's
first try failed the same way and the second published, so the site's PDF now matches its
HTML. The v2.14.1 publish (46120458896) needed the second try too. The retries can go once the upstream fix (actions/deploy-pages#455) is in a release the
course uses.

**Extension 0.4.2, built 2026-11-29** in three local commits (6cd6254, 6ea21f2, 0733912) and six
after their review (3d9c4e9, b4c39be, 48a0e4a, 3294a49, 6fe43b5 and the one with this sentence),
not pushed. The author asked for it on 2026-11-28 ("yes, build 0.4.2"), from the review
of 0.4.1. With the cursor in a slide the panel doesn't have yet, Ctrl+S and ▷ start the panel on
that slide instead of the one it showed, unless a slide was chosen in the panel since
([slide-navigation.md](slide-navigation.md), "Following the cursor into a slide just typed"). The
decisions are `CursorNote` in extension/src/logic.ts. A cursor move the panel can't follow
(`cursorMove`: a slide its text lacks, or a text that doesn't split) is noted with its editor,
line and the document's version; a move it follows, or one above the first slide, forgets it.
Ctrl+S on slides.md and ▷, also when they retry a stalled preview, find the cursor's slide in the
very text they send (the aim): the noted editor's primary cursor while it shows the document,
else the noted line if the version is unchanged; above the first slide or in a text that doesn't
split there is none, never slide 1. Every set of files sent names the aim, found by `matchSlide`
in its text (so typing on while the page reloads, or a refused text in between, doesn't lose it),
and otherwise the panel's slide as before. A running page ignores the slide: it answers
`accepted`, is loaded afresh, and starts on the slide the files its `ready` gets name; a page
that took the files in place gets a goto on its `shown`, so both end on the slide. The first
`shown` of a text with the slide ends the aim, and the note, unless a newer one was noted. The
page sends `lysark:slide` on every change of its address, the extension's own gotos included, so
the extension keeps the gotos it posted until their echo (16 at most, none kept across a new page
or a page's start); a `lysark:slide` that is neither an echo nor the slide it believes the page on
is a choice in the panel and forgets the note, as does an edit the panel asks for (V, P, a drag).
Files with slides.md as last sent never look at the cursor; undo or redo of a panel edit doesn't
either (an undo isn't Ctrl+S; the note stays); a text refused for an error keeps the note. One
thing the description to the author didn't say: matchSlide knows a slide by its `id:` and its
text, so typing in any slide's text counts, with or without an `id:`; slide-navigation.md says
so. No engine change: every engine from v2.3.0 starts a page on the slide its first files name,
and check-extension shows it with v2.12.0's editor. Checked: npx tsc --noEmit; vitest (607, from
585: 22 new in logic.test.ts; each of 10 mutations of CursorNote fails them); the extension's
build (133.0 kB) and tsc; editor-build, check-editor in Chromium (61 s) and Firefox (56 s);
build:demo (4,276.47 kB) and check:demo (12 slides, 0 errors, 0 requests, GPU memory back to 0
geometries and 1 texture); Baneplanlegging (4,258.44 kB; 15 slides, 0 and 0; the course repo
unchanged); check-extension (447 s for two editors) with this editor (35 checks: a slide typed
after slide 1 and Ctrl+S start the reloaded deck on it, `{"slide":2,"navigations":1}`; a slide
chosen in the panel after typing a second is kept by Ctrl+S, `control-loop` as slide 5 of the new
text; a slide typed and ▷ start on it, slide 6; the typed slides deleted, 13 slides again) and
v2.12.0's (32 checks, the same three); with 0.4.1's extension.ts the same check fails the first
and third (`{"slide":1,"navigations":1}`, and slide 5). `npm run package` in extension/ as CI
runs it (vsce 3.9.2: lysark-0.4.2.vsix, 6 files, 48.18 KB, written outside the repo).

Two reviews of 0.4.2 (behaviour and races; checks, tests and docs) found one bug that mattered,
and each finding was checked; none of the fixes changes what the author approved. A second
Ctrl+S with nothing new while the panel loads afresh (Ctrl+S twice out of habit; ▷ twice with an
engine before v2.4.0) dropped the aim, so the page started on the old slide as in 0.4.1: now the
aim stays while the files last sent are on their way to the page, and a page that already shows
them goes to the cursor's slide at once (3d9c4e9). In the same commit, a second Ctrl+S after more
typing in the new slide no longer has the page start on the old slide with the text it accepted
(which lacks the slide as typed since) before it loads afresh for the newer one: `CursorNote`
keeps an aim per text sent and not yet shown (newest first, at most 4, one per text), and the
`shown` of a text ends its aim and the older ones. A cursor move made while the panel loads
counts against the old page's text, so it stayed noted after the new page started even when that
page had its slide: at each `shown`, `recheck` tries the noted move again against the text shown
and follows it if it can (b4c39be). The `newPage` comment was wrong about a goto echoed just
after a page starts (it counts as a choice in the panel, which errs on the panel's side; keeping
the gotos would take a later choice of that slide for an echo): fixed, no change in behaviour,
with tests for three rules no test held and a test renamed for what it checks (48a0e4a).
check-extension's step (1) now presses Ctrl+S again once the first save's files have reached the
page and before it has loaded afresh: a fixed 150 ms wait let VS Code join the second Ctrl+S to
the first save still on its way, and the editor never looks unsaved there (the browser versions'
auto-save); its typed slides are deleted also when a page never settles (3294a49). Engines
v2.3.x and v2.4.x report a slide reached by a link in the panel with the slide it left, so a link
there isn't a choice in the panel: said in the docs (no course runs them), with the wording fixes
(6fe43b5). Checked after the fixes: npx tsc --noEmit; vitest (615, from 607: 8 more in
logic.test.ts, 53 there; each of 17 mutations of CursorNote fails them); the extension's build
(133.6 kB) and tsc; editor-build, check-editor in Chromium (46 s) and Firefox (45 s); build:demo
(4,276.47 kB) and check:demo (12 slides, 0 errors, 0 requests, GPU memory back to 0 geometries
and 1 texture); Baneplanlegging (4,258.44 kB; 15 slides, 0 and 0; the course repo unchanged, at
91fd68f locally); check-extension with this editor (202 s, 35 checks: Ctrl+S, and again once its
files reached the page, `{"slide":2,"navigations":1,"id":"typed-one"}`; `control-loop` kept as
slide 5; ▷ on slide 6; 13 slides again) and v2.12.0's (203 s, 32 checks, the same three); with
0733912's extension the new step (1) fails (`{"slide":1,"navigations":1,"id":"title"}`);
`npm run package` as CI runs it (lysark-0.4.2.vsix, 6 files, 48.37 KB, written outside the repo).
A second Ctrl+S with more typing during the reload is in the unit tests only: whether the first
page shows the old slide can't be told from the page that replaces it. Next: the main session
pushes; engine CI must pass, and its extension job builds `lysark-0.4.2.vsix`; the author uploads
it to the Marketplace. No engine tag: the engine stays 2.14.1. To try by hand:
slide-navigation.md, "How to check it".

**0.4.2 released (2026-11-29).** Pushed (25481e3..78f75c8), engine CI passed (run 46271821092,
its `vsix` artifact 49,444 bytes), and the author uploaded it: the Marketplace lists 0.4.2 from
18:36 UTC. The course needs nothing; it stays on v2.14.1.

**Extension 0.4.3, built 2026-11-29:** the older bug that was a proposal here, fixed after the
author's yes ("yes, fix the send() bug too"). The Preview's `slide` counts in the text the page
shows, or, from a page's `ready` until its `shown`, in the text that page starts with. A second
Ctrl+S with new text while that page starts has it answer `accepted` before its `shown`, and
`render()` cleared `booting`, so the next page's files read `slide` as counted in the text shown
before, a slide off when the first save had added or removed a slide above it. The one-line fix
proposed to the author (`send()` reading `booting ?? shown`) would not have been enough: a page
that has its first files ignores the slide in later ones, so the slide that matters is the one
the next page's `ready` gets, after `render()` has cleared `booting`. Built: `booting` stays
across `render()` until the next page's `ready` (or a `shown`), and `send()` reads `slide` from
`textOf(booting ?? shown)`, the text `followCursor` already used. `slide` always counts in that
text, so no field of its own is needed (the proposal's design). The bug is there from 0.2.0
(4d729f3), not 0.3.0 as the proposal said; a slide 0.4.2 aims at carries its own text and was
never affected. check-extension step (4) shows it: the preview on `control-loop`, a slide typed
above it and saved, and while the page loaded afresh for that is starting, another typed after
it and saved; the next page must start on `control-loop` with the newest text's slides. The page
is held there by its editor server, which keeps back `assets/main-*.js`: a page fetches it only
once it has its files (`serveEditor`'s new `wait` option, scripts/editor-server.mjs; the hold
is released in `checkExtension`'s `finally`, so a step that throws can't hold the next editor's
first page). With 78f75c8's extension.ts the step fails, `{"slide":7,"navigations":1,
"id":"typed-three"}`, the slide after it, and the other 35 checks pass. A review (the state
machine; the check and docs; each finding verified by a second agent) found no bug in the fix,
and four things now fixed: the docs said 0.3.0; step (4) could pass with the bug if VS Code
joined the second Ctrl+S into an auto-save, since the held page then starts on the right slide
after its hold (the step now requires the newest text's slides); the hold could stay armed into
the next editor's run; and the `slide` field's comment. The version is 0.4.3 because the
Marketplace already has 0.4.2.

**0.4.3 released (2026-11-29).** Pushed (78f75c8..4bc817e), engine CI passed (run 46299374480,
its `vsix` artifact 49,447 bytes), and the author uploaded it: the Marketplace lists 0.4.3 from
20:23 UTC. The course needs nothing; it stays on v2.14.1.

**The pendulum's shadow warnings, fixed 2026-11-29** (the author's yes, from the proposal
here). The pendulum scene set `castShadow` on everything under its root, the stage included, so
on its hemisphere light, which has no shadow; three.js warned `THREE.WebGLShadowMap: … has no
shadow` every frame it drew the shadow map, about 60 a second while the slide was open (the
proposal's "about 45" was one short visit). src/scenes/pendulum.ts now sets it on the pendulum's
own parts only, as arm.ts and agilus.ts do for their robots; the grid and the shadow-catching
ground no longer go into the shadow map either. Checked on the demo, built before and after:
about 240 warnings in 4 s on each pendulum slide before, none after, and no other console
messages; `pendulum-cut` (the pendulum at rest) screenshots the same to the pixel, ground
shadows and grid included, in 4 runs (the old build is pixel-stable too); a fifth differed only
on the swinging parts, left moving by the script's quick pass through the slides. Not released: no
course lecture uses the pendulum (the demo does), so it goes out with the next engine release.

Answered, to build (the author, 2026-12-04: "yes to all six, and yes to the pdf stop, lysark pdf
and 2048 px limit"; lysark-v2.md section 8). The order, mine: the smaller ones first, each landed
on its own, then course scripts, whose answer 5 leans on the PDF's clock. Built (above): `lysark
pdf` stopping on a widget's error, the 2048-a-side limit read only for the images three draws, and
the PDF's own clock, and course scripts in both their parts: a slide running a script, and `lysark
check` naming what one leaves behind.
- From step 18: course scripts, step 18's other half, with each question answered as I'd
  pick it. How I'd build them: a script is `lysark/scripts/<name>.ts`, whose default export is a feature
  on the hook the camera, the labels, `idle:` and robotics' trajectories use (it starts as its
  slide is entered, works in each frame, and stops as the slide is left: features.md), with
  `<name>.yaml` beside it describing its settings as a widget's description does. The questions,
  each with what I'd pick, which the author took:
  1. How a slide runs one. I'd pick a slide key, `script: wave` or
     `script: { name: wave, amplitude: 0.3 }`, its settings checked against the `.yaml` as a
     widget's are, and one script on a slide. The other way is a script that runs all lecture
     long, named once for the lecture; nothing asks for it yet.
  2. Lecture scripts. A lecture's own `scripts/` folder puts code in a lecture folder, which today
     holds none, and a lecture written in github.dev could then fail to build in a way its author
     can't check. I'd pick course scripts only, for now: a lecture uses a course's script by
     name, and lecture scripts wait for a course that wants code tied to one lecture.
  3. Reveal steps. I'd give a script the slide's reveal step as it changes, so a slide can start
     a motion on a step, as a trajectory's play could.
  4. What a script moves, and the panel. A script that sets a joint's setpoint fights the slide's
     `joints:`, the panel's joint sliders (J) and P, which saves the pose. I'd have the `.yaml`
     name the joints the script drives: the build refuses a slide that also sets them in
     `joints:`, the panel's sliders for them are off with a note saying so, and `moving()` says
     the script moves them, so the camera keeps following an anchor (features.md).
  5. The PDF. I'd give a script `printing`, as a feature has it, and hold it to one still state
     there, as the trajectory does; the PDF's clock (above) makes that state the same
     in every export.
  6. A script that throws. I'd treat it as a widget now is: the slide is shown, the script stops,
     and the error names it and its slide (course-widgets.md, "A widget that fails").

Proposals (not built):
- The licences in what the engine builds (2026-12-14, found in step 19's first change, for the
  author). Every lecture file with `agilus` or `agilus-duo`, and every course's editor runtime
  (it holds every scene), carries KUKA's model, which is under the Apache License 2.0
  (`src/robotics/assets/agilus/README.md`). Its section 4(a) asks that a copy of the licence go
  with it; the files carry only the URDF's comment, which names KUKA's copyright, the licence
  and its address. urdf-loader, built into the same files, is Apache 2.0 too and leaves no
  notice in them. Proposal: the agilus scene imports the folder's `LICENSE` with `?raw` and keeps
  it on the robot's `userData`, so the bundler can't drop it (about 11 kB a file); likewise one
  notice for the packages the lecture file is built from. A patch tag. Waits for the author.
- `lysark site`, `site-pdf` and `site-status` refuse options they don't know (2026-12-14, from
  the review of step 19's third change). Today `bin/lysark.mjs` takes any `--key` and `site`
  reads only `--out` and `--live`. A major tag that renamed `--live` would let a course's old
  line run without a word: no live site read, every lecture taken for a first publish, a lecture
  failing on the new engine dropped from the site. Refusing an unknown option makes that run fail
  before it publishes anything, which the versioning rule's release note can then say. A minor
  tag (a course's workflow passes only known options). Waits for the author.
- A failed unit test step readable without signing in (2026-12-14). Engine CI's unit tests failed
  once on c632ae9 with no annotation but "exit code 1" (they passed on the next push, and on
  Linux here at that commit three times, once on 4 CPUs as CI has): vitest's own GitHub reporter
  leaves out an error with no line in the repo, such as a worker that stops or a test that times
  out, and the log needs a sign-in. A small reporter of the engine's, added to the step, would
  annotate every failed test and every error with its message, as `scripts/ci-note.mjs` does for
  the other checks. Waits for the author.
- Engine CI's time limit (2026-12-14): 30 minutes was about three times the checks' 8 to 10
  (the author's yes, 2026-12-04); since 2026-12-05 they take 11 to 19, and the template check
  adds about 1 (72 s on its first run). Proposal: 45 minutes, to keep three times. Waits for
  the author.
- What `slides.md` lets through (2026-12-14, found writing docs/slides.md, step 19's fourth
  change). The doc's "What the build doesn't check yet" lists those a lecturer meets, and
  `slides-doc.test.ts` fails when the build starts refusing one, so the doc changes with the fix.
  Each is a small change of its own; I'd take them in this order:
  1. `scene: ""` is refused, as a `scene:` with nothing after it is. Today it builds, the build's
     unknown-scene check skips it, and the slide fails as it is shown.
  2. A scene's description says whether it solves for its joints (`ik: true`, arm and agilus),
     and the build refuses `space: task` or `trace:` on a scene without it. Today the robot moves
     in its joints with a console warning, and no line is drawn; `lysark check` passes.
  3. The build refuses a `path` widget on a slide whose trajectory isn't `control: slider`, a
     `transport` whose isn't `control: time`, and a `jointgraph` without a trajectory (which
     today is left out without a word, though a builder that gives no widget is to say why in
     the console). A `toggle` on a scene without a second robot needs a description key too.
  4. `idle:`, `script:` and `trajectory:` on the same joint fight over it; the build could refuse
     it, as it refuses a joint a script drives in `joints:`.
  5. A YAML mistake (a key twice) names the `slides.md` line and the slide, as the compiler's
     own messages about names do. Today it is the YAML reader's message, whose line 1 is the
     slide's first settings line. A value's message could name its line too: the compiler knows
     each key's line (`lineOf`), but only its messages about names, a script's, and a few of a
     trajectory's use it.
  6. A heading inside an HTML comment isn't taken as the slide's title, or the lecture's.
  7. HTML that names a file in other ways (`<link href>`, an SVG `<use href>`, `@import` or
     `url()` in a `<style>`, a relative `<a href>` to a file) stops the build, as a CSS `url()`
     in a tag does. That check (`OTHER_IMAGE` in compile-slides.ts) reads a tag only up to its
     first `>`, so a `url()` after a `>` inside quotes gets through; finding each whole tag as
     `IMG_TAG` does, and looking for `url(` in its attributes, would see it. It also refuses
     `url(` in any attribute (a `title=`, an `alt=`, a link's address) and in an HTML block's
     text after a lone `<`, which it could leave alone.
  8. Code blocks and headings as CommonMark has them, where the compiler finds slides, titles,
     steps and math (slide-ranges.ts, `extractTitle`, `splitFragments`, `splitColumns` and
     `renderChunk` in compile-slides.ts, `lectureTitle` in vite-plugin-lecture.ts, and the
     extension's copy of slide-ranges.ts' rule in extension/src/slide-blocks.ts, `FENCE`,
     `halfTyped` and `strayFences`, which could import one fence reader from slide-ranges.ts;
     scripts/check-editor.mjs and check-extension.mjs toggle on fences too): a fence
     closed only by one like it, at least as long, so a code block can show a ```` ``` ```` line
     without what it shows becoming a title, a step or a slide, or the slides after it being run
     into it; a fence line indented four spaces or more being text; a code block's `$` kept
     whatever its fences (an indented one, one in a list, one left open); and a title read as
     CommonMark reads a heading, by one function for the slide's and the lecture's, which gives
     the level too (the lecture's title is a level 1 heading): `/^ {0,3}(#{1,6})(?:[ \t]+(.*))?$/`,
     then `(m[2] ?? '')` with the closing run and the spaces after taken off,
     `.replace(/(?:^|[ \t]+)#+[ \t]*$/, '').replace(/[ \t]+$/, '')`, so `## C#` is titled C#,
     `## x ##` x, and `## #` and `#` nothing (today the slide's title drops a closing `#` run,
     but keeps a heading that is only `#`s: `## #` is titled #; the lecture's keeps it).
  9. Smaller: `id: ""` refused (the extension takes an empty id for none); a slider's `label`
     must be text, as the other widgets' are; a pose outside its limits says "(radians)" for a
     joint in metres, and the slider's readout says "rad" for one; an unknown key in a slider's
     `pid:` says it "must be a non-negative number"; `$…$` in a link's address spoils the link
     without a word; an empty `slides.md` builds a lecture with no slides.
  Waits for the author.
- From step 2: course CI installs Chromium (~27 s) even when no lecture changed. The
  HTML job could skip the install, and the offline check, when `lysark site` has
  nothing to build.
- Slide editing in the panel (2026-11-09): what of PowerPoint fits, in
  slide-editing-proposal.md. Future proposals fit "slide text stays text"; visual editing
  of slides is at minimum priority.
- From step 3: in the panel, change slides with history.replaceState instead of a new
  `#n` entry, so browser Back in github.dev doesn't step through preview slides.
- From step 13: a task-space comparison would copy the first robot into the ghost (one IK
  solution for both tracks); unreachable today, as agilus-duo has no IK.
- From step 17: scene hooks, a scene's own code on each frame, through the engine's loop
  (lysark-v2.md section 7, "Scene hooks"), when a lecture needs a scene that moves by itself.
- From step 17: what `lysark check` can't see a scene leave, in lysark-v2.md section 7 with the
  way I'd take. (Versioning the type check, and the tools around it, the author answered on
  2026-12-04: lysark-v2.md section 8.)
- From step 17: `lysark/api` could hand out what a course now writes itself: the bytes of a file
  brought with `?inline` (each scene decodes the `data:` URL, course-scenes.md, "Other formats"),
  and urdf-loader, which robotics has and a course adds to its own `package.json` to read a URDF.
  Each is a minor tag. Waits for a course scene that needs it.
- From the 2048 side limit's review (2026-12-04): with `limits: off`, an image of any size passes
  the build, though a browser can't open one of 2^29 pixels or more, so the lecture then fails to
  load the model ("couldn't be read"). As before this change: limits off lifts the ceiling of
  16384 a side for an image the model loads (scene-files.md, "Models"; "limits: off") with the
  side limit. The ceiling could apply with limits off too, as it keeps what a browser can open,
  not a resource; it would refuse what limits off passes today, so it waits for a yes.
- From step 17: GPU instancing in a model a course's scene brings. It is refused as in a scene
  file, though the sweep frees an instanced mesh's buffers now, the first reason; what stays is
  that the outline look leaves it out (looks/outline.ts). Waits for a model that needs it.

The **framework** (M1–M7 + theme + Agilus mesh) is complete. On top of it, the
**first real lecture** — *Baneplanlegging* (trajectory planning, AIS2105, Norwegian)
— has 15 slides, and drove a set of framework additions (kinematic trajectory
playback, numeric IK, several plot/transport widgets, a two-robot comparison scene).
The lecture now lives in the course repo at `lectures/baneplanlegging/slides.md`.

Milestones M1–M7: motion (PID torque joints, spring-damper camera, settle) ·
markdown+frontmatter slide engine · scene lifecycle (multi-scene, suspend/restore,
snapshot crossfade, scene-less) · anchored overlays + uPlot plots + declarative
idle · three build targets (classroom / single-file offline / Playwright PDF) ·
presenter polish. Theme: red/green/cheese CSS tokens. Agilus: real KUKA KR 6 R900-2
URDF + Collada meshes, runs from the offline file with no fetch.

Each milestone ended with an adversarial multi-agent review (`git log`); worth
continuing for substantial changes.

## The Baneplanlegging lecture — 15 slides, Norwegian (course repo: `lectures/baneplanlegging/slides.md`)

Built out to full parity with the source pptx (`AIS2105/.../Baneplanlegging.pptx`):
equation-rich, and **presenter-facing** — the lecturer drives the live scenes, so
every student-directed "drag/click here" instruction was removed. To work on the
engine against it, clone the course next to the engine and run
`npm run dev -- ../ais2105-lectures/lectures/baneplanlegging`. Scene runs: `agilus` (1–5), scene-less theory (6–10),
`agilus` again (11–14, resumed after the gap — see the contiguity gotcha), then
`agilus-duo` (15).

1. **tittel** — title, idle sweep.
2. **konfigurasjon** — joint sliders + live anchored `q`-vector; adds the config
   equation q∈𝒞⊂ℝⁿ and forward kinematics x=f(q).
3. **bane** — path q(s):[0,1]→𝒞 (formal def), `s` slider scrubs the robot. No time.
4. **ptp** (PTP/MoveJ) — joint-linear q(s)=s·q_f+(1−s)·q₀; gold tool curve,
   `jointgraph` = **straight lines**.
5. **lin** (Lin/MoveL) — task-linear x(s) via IK; `jointgraph` = **curved**; bridges
   to the SE(3) theory (orientation must also interpolate).
6. **translasjon-rotasjon** *(scene-less)* — SE(3): t(s) linear, R(s)=R_A·exp(log(R_AᵀR_B)s).
7. **matriseeksponent** *(scene-less)* — eᴬ=Σ Aⁿ/n!, tie to ẋ=Ax.
8. **rotasjonsmatrise** *(scene-less)* — angle-axis exp, skew matrix, Rodrigues.
9. **rute** *(scene-less)* — bane+tid=rute; time scaling s(t) + chain rule for q̇,q̈.
10. **kubisk-utledning** *(scene-less)* — cubic general form → boundary conditions
    (a₂=3/T², a₃=−2/T³) → 3(t/T)²−2(t/T)³. (Fixes the pptx's s̈=2a₂+6a₃ → +6a₃t.)
11. **kubisk** — robot runs cubic; `curve` shows s̈≠0 at ends (geometrisk, ikke fysisk glatt).
12. **trapes** — trapezoidal profile (piecewise-constant s̈); `curve` widget.
13. **s-kurve** — S-curve (7-phase bounded-jerk); `curve` widget. New engine profile.
14. **femteordens** — quintic; general form + closed form; s̈=0 at ends (fysisk glatt).
15. **sammenligning** — TWO overlaid robots (white cubic + green ghost quintic);
    `transport`, `compare` graph, `toggle`.

Note: cubic vs quintic only diverge ~5 % along the path — the overlay reads best in
motion. PTP↔Lin verified numerically: PTP tool bulges 0.52 m off the chord, Lin
tool stays within 0.7 mm of the line. The pptx's rendered-equation slides 6–8 and
14–16 became the scene-less theory slides + the profile demos here.

## Framework capabilities the lecture added (all reusable, unit-tested, file://-safe)

- **Lecture folders** (since v2 step 1): a lecture is a folder with a `slides.md`.
  `vite-plugin-lecture.ts` generates its deck module (`virtual:lysark-deck`) from
  the `scene:` names, importing only those scenes, each found beside its description
  (docs/scene-catalogue.md).
- **Time-scaling** ([src/robotics/time-scaling.ts](../src/robotics/time-scaling.ts)):
  `cubic`/`quintic`/`trapezoidal`/`scurve` as pure `s(t)→{s,ṡ,s̈,⃛s}`, plus a
  `PROFILES` map. `scurve` = 7-phase bounded-jerk (accel is a trapezoid, a(0)=a(T)=0,
  finite jerk everywhere); parameterized by jerk/accel fractions, unit-jerk shape
  integrated analytically and scaled to land s(1)=1. `ProfileName` is the one source
  of truth (robotics' types.ts, compile.ts, trajectory/feature.ts and the curve and compare
  widgets import it; compile.ts derives PROFILE_NAMES from `Object.keys(PROFILES)`).
- **Kinematic playback**: `PidChannel.playback = {x,v}` replays an exact pose,
  bypassing PID (no lag). Cleared to resume PID control.
- **`trajectory:` frontmatter** (src/robotics/trajectory/feature.ts drives it): multi-joint `from`/`to` poses;
  `control: auto` (ping-pong loop) / `slider` (manual `path` widget) / `time`
  (transport run+scrub); `space: joint` (PTP) / `task` (Lin, IK to a point on the
  straight line each frame); `profile`; `compare` (2nd profile on `ghost_*` channels
  for agilus-duo); `trace: [joint,task]` (draws reference tool paths as THREE.Line in
  a `trace-layer`). Eases to q₀ under PID first (`trajArmed`), then engages playback.
- **IK** ([src/robotics/ik.ts](../src/robotics/ik.ts)): numeric position-only damped-least-
  squares over a geometric Jacobian, warm-started. Exposed as `ik` (fk/solve/get/set)
  on the agilus and (from v2.10.0) arm SceneInstances: MoveL, task-space trajectories and
  traces, and the editor's tool drag, which steps it with src/robotics/editor.ts
  `stepToward`: aims of at most 3 cm, the elbow held bent the way it is as a bound of the
  solve (each scene names its elbow, shoulder and wrist; ik.ts finds the straight angle), joints
  at a stop set aside (`stopsAside`), and the spare joints leaning back in the null space to
  the pose before dragging (`rest`). MoveL uses none of these options. Robust for
  slowly-moving targets (the Lin scenario).
- **Widgets** (robotics' own, registered in `src/robotics/trajectory/widgets.ts`, which builds
  `path` itself; the other five are in `src/robotics/widgets/`): `curve` (analytic profile plot + phase
  marker), `path` (s slider), `toggle` (solid/ghost swap), `transport` (Run/Pause +
  normalized-time scrub), `compare` (one selectable quantity for two profiles), and
  `jointgraph` (q(s) per driven joint). `curve`, `compare` and `jointgraph` are uPlot,
  marker = a DOM line in `.u-over`.
- **Scenes**: `agilus` refactored to export `parseAgilusRobot()`; `agilus-duo`
  (two overlaid robots, `setSolid(i)` swaps solid vs. green translucent ghost —
  the ghost is scaled 0.99 + `polygonOffset` so coincident poses read white, not
  green). agilus default gains critically damped (kd 7 → no wobble at rest).
- **Live config-vector** anchored variant (`anchored: … vector: {joints,…}`).

## The demo lecture — regression showcase ([lectures/demo/slides.md](../lectures/demo/slides.md))

14 slides, 3 scenes (arm/pendulum/agilus): title idle wave · PID control + loop
SVG · overshoot slider+plot · anchored `$x_e$` · damping regimes · objects from the
scene file (four of them models from `models/`, written by `scripts/make-demo-models.mjs`) ·
split layout · pendulum · agilus intro + joint · two columns, scene-less · scene-less outro.
Every milestone's review leaned on it — keep it green.

## Layout

- `src/engine/` — motion-system (PID/spring + `playback`), slide-engine (with `reshow`), scene-
  manager (lifecycle), channel-binding (and `channelNamed`, the lookup by an authored name),
  camera-merge, frame-loop, features (the hook, docs/features.md), modules (a module's page
  half), layouts (docs/registries.md), deck.
- `src/features/` — the engine's features: camera, anchored labels, idle.
- `src/compiler/` — compile-slides, and the registries it asks (docs/registries.md):
  slide-keys, widget-checkers, widget-descriptions (a described widget's check, from its
  `.yaml`), modules (a module's compile half); checks (the value checks modules share).
- `src/stage.ts` — the stage the deck draws in (docs/stage.md).
- `src/api.ts` — `lysark/api`, the public door robotics and course code import the engine
  through, versioned by the engine's tags (docs/api.md).
- `src/api-internal.ts` — the internal door: what robotics' compile and editor halves use
  besides `lysark/api`; outside the versioning promise.
- `src/course/` — reads and checks a course's own files in `lysark/` (docs/course-files.md):
  `course-settings` (course.yaml), `theme-file` (theme.yaml), `yaml-file` (opens either for
  checking), and `language.js` (the language of the engine's own words).
- `src/scene/` — scene-layer (the one persistent renderer; sizes from the stage, `setViewShift`
  for the split layout), camera-controller, dispose, **objects** (builds a scene file's objects into a scene;
  their data type is `src/engine/object-types.ts`), **models** (parses STL and GLB files
  for model objects; holds three's loaders, so only decks with models import it),
  model-check (the model file check the build and the panel share; the checks that need no
  parse are `src/compiler/model-types.ts`), model-test-files.js (model files as bytes, PNGs and
  JPEGs too, for tests and the demo's files).
- `src/scenes/` — `pendulum` (with `pendulum.yaml`, its description), `stage` (lights, grid,
  ground), `catalogue.ts` (the scenes' descriptions, which the compiler and the editor ask;
  docs/scene-catalogue.md). One scene's GPU alive at a time. `vite-plugin-scenes.ts` reads the
  descriptions and gives the editor every scene's code.
- `src/robotics/` (docs/robotics.md, from 2026-11-30) — `scenes/` (`arm`, exposes `ik`;
  `agilus` + `parseAgilusRobot`, exposes `ik`; `agilus-duo`, two robots), `ik` (DLS solver,
  + `ik-test-chain` for tests), `time-scaling`, `robot-scene.ts` (the type of a robot scene:
  its IK, its ghost), `words.ts` (its widgets' words in the course's language), `trajectory/`
  (feature, playback, samples, traces, and its widgets' builders), `widgets/` (curve, compare-curve,
  joints-graph, transport, toggle), `compile.ts`, `runtime.ts` and `editor.ts` (its halves as a
  module; the editor half is the IK step of J's tool ring), `types.ts`, `assets/` (the URDFs
  and meshes). `boundary.test.ts` lists where general code may import it: nowhere.
- `src/overlay/` — overlay (columns, links), anchor-layer (labels + live vector), presenter,
  busy-mark (the loading indicator), `widgets/` (slider, plot with its description plot.yaml;
  docs/widgets.md), project.
- `src/assets/brand/` — the author's logo SVGs (docs/logo.md).
- `src/main.ts` — wiring: the features (camera, anchored labels, idle), the widget builders
  (the slider's, the deck's described widgets', the modules'), the deck's modules, debug
  panel, the frame (run by src/engine/frame-loop.ts).
- `src/editor/` — the editor runtime (step 3): `runtime.ts` (bridge to the VS Code
  panel), `deck-from-source.ts` (stands in for `virtual:lysark-deck`, compiles the
  text in the browser), `camera-edit.ts` (writes a view into a slide, byte for byte),
  `panel-page.js` (the panel's page and the runtime's file list, shared with the
  extension and the CI check), `joint-panel.ts` (J), `tool-handle.ts` (its ring at the robot's
  tool; the editor modules give the drag, `modules.ts`), `slide-motion.ts` (what the slide keys
  say about moving the robot),
  `panel-aids.ts` (H and C, docs/stage.md), `pose-edit.ts` (P),
  `object-handles.ts` and `object-edit.ts` (M, moving objects), `panel-images.ts` and
  `panel-models.ts` (the images and models, read through the host). `editor.html` is its build
  entry.
  `src/compiler/slide-ranges.ts` — where each slide sits, shared by the compiler
  and the extension.
- `extension/` — the VS Code extension: own `package.json`, esbuild bundle, `.vsix`
  via `npm run package`. Not part of the engine package (`.npmignore`).
- `lectures/demo/` — the engine's test lecture.
- `template/` — the files a new course starts from, held to the engine by `template.test.ts`
  (docs/template.md); its pin moves with every release.
- `test/` — `course/`, the engine's test course, which CI builds as a course is built (its
  README.md), and `failing-course/`, the course that `scripts/check-failed-*.mjs`,
  `check-left-behind.mjs` and `check-lost-context.mjs` copy.
- `types/` — `lysark/api`'s declarations, for type-checking course code; made by
  `scripts/api-types.mjs` from src/, never edited by hand (docs/api.md).
- `bin/lysark.mjs` — the `lysark` command (plain JS). `scripts/` — lectures.mjs
  (find/build lectures, dev server), check-offline.mjs, export-pdf.mjs, site.mjs
  (course CI publishing), browser.mjs (playwright-core launch), make-demo-models.mjs (writes
  the demo's model files; they are committed, so run it only to change them).
- `src/styles.css` — theme tokens in `:root`.
- `vite.config.ts` — reads the lecture from `LYSARK_*` env vars set by the command;
  singlefile build, KaTeX woff2-only. `vite-plugin-lecture.ts` — generated deck
  module + dev lecture picker. `vite-plugin-slides.ts` — `.md` compile.
  `vite-plugin-scenes.ts` — the engine's scene folders and modules (`ENGINE_SCENE_FOLDERS`,
  `ENGINE_MODULES`, `modulesUsedBy`), and the virtual modules the editor and the tests import
  (scenes, widget descriptions and builders, the modules' three halves).
  `vite-plugin-course.ts` — a course's own files (`virtual:lysark-course`, the theme's CSS).
  `vite-plugin-api.ts` — points `lysark/api` at this engine's src/api.ts, so a course's code and
  the engine share one copy of each engine module.

## Commands

See [step-1-split.md](step-1-split.md) for the full `lysark` command.

- `npm run dev` — preview the demo · `npm test` — vitest (**824**) · `npm run typecheck`
  (src/ for the page, then `tsconfig.node.json`: the root plugins, `vite.config.ts` and the root
  tests, with Node's types) (a worktree under `.claude/worktrees/` adds its own copy of the tests to the count; leave it
  out with `npx vitest run --exclude ".claude/**"`)
- `npm run build:demo` → `dist/demo.html` · `npm run check:demo` — Playwright
  file:// acceptance (0 fetch / 0 errors / KaTeX fonts intact). Needs Chromium:
  `npx playwright-core install chromium`.
- `node bin/lysark.mjs pdf dist/demo.html` → `dist/demo.pdf`.
- Against a course lecture: `npm run dev -- ../ais2105-lectures/lectures/baneplanlegging`.
- `node bin/lysark.mjs editor-build` → `dist/editor/` (the editor runtime);
  `node scripts/check-editor.mjs dist/editor lectures/demo/slides.md [--browser firefox]` boots it
  as the panel in github.dev does; `node scripts/editor-server.mjs dist/editor 4173` serves it
  like Pages.
- In `extension/`: `npm run build`, `npm run typecheck`, `npm run package` (→ `.vsix`),
  `npm run test-web -- <course folder>` (VS Code for the web on port 3000).
- `node scripts/check-extension.mjs <editor dir> [<editor dir> …]` — the real extension in VS Code
  for the web against each editor build (by its message version); run before an extension
  release, with this engine's editor and the last release's (`git worktree add <dir> v2.3.1`,
  link `node_modules` with `mklink /J`, `node bin/lysark.mjs editor-build --out-dir <out>` there).
  Remove that link (`rmdir <dir>\node_modules`) before `git worktree remove`: on Windows the
  removal follows it and empties the real `node_modules`.

## Gotchas worth remembering

- **Testing the extension in the browser pane**: clicks and keys from the pane's
  tools don't reach inside VS Code's webview frames (the panel and the runtime get
  no events), so V can't be exercised there; the camera button in the panel's
  title bar can, since it is workbench DOM. Extension-host `console.log` shows up in
  the page console; the panel's frames don't. The panel goes black whenever the
  pane stops painting (same cause as the rAF pause below). Run test-web with `--coi`
  (the `test-web` script does), or isolation problems like the 0.1.0 one stay hidden.
  Playwright's own Chromium does reach the panel (scripts/check-extension.mjs).
- **Changing the panel's `INCLUDE` patterns** (src/editor/runtime.ts) in a later engine: the
  extension re-gathers the latest set of files when a new page names other patterns, but if the
  latest text was refused, the page first boots with the last accepted set, gathered under the
  old patterns, until the next accepted text. Harmless while the patterns stay
  `scenes/*.yaml|yml`; if they change, re-gather the accepted set in `onReady` too.
- **test-web keeps saves in the browser tab** (its file system runs in the tab), not on
  disk: read the document from the editor, not the file. A reload or a new tab reads the disk
  again. Its Quick Open doesn't find files created after it started (open them from the
  Explorer).
- **Firefox in engine CI** has no GPU: headless it finds no OpenGL, and its blocklist
  refuses software WebGL 2. The editor check therefore runs Firefox headed under
  `xvfb-run` (Mesa software OpenGL) with `webgl.force-enabled` (scripts/browser.mjs,
  build.yml). CI logs need a GitHub sign-in to read; the editor check also writes its
  failure as a public annotation (readable with the API, no token).
- **Headless Chromium on Windows and Linux** (seen 2026-11-25, Playwright's Chromium 1228, an AMD Radeon
  890M laptop): with no flags it renders WebGL with ANGLE's SwiftShader but loses every page's
  context once in its first seconds, and three.js logs `Shader Error … VALIDATE_STATUS false` for
  each program linked meanwhile, so a check fails or not by timing. scripts/browser.mjs passes
  `--use-angle=swiftshader` on Windows, the same renderer without the loss (approved by the
  author on 2026-11-26). To see it, load a student file with `chromium.launch()` alone and listen
  for `webglcontextlost`. On engine CI's Linux, without the flag, it came once in sixty runs
  (2026-12-07), and `lysark check` failed a lecture for what three.js made as it restored the
  context: "4 textures, 3 framebuffers" ([context-loss-proposal.md](context-loss-proposal.md)).
  The flag is passed on Linux too since 2026-12-09 (the author's yes; on 2026-12-08 it was
  taken out again for its cost): there it names a slower renderer than Chromium's own, so engine
  CI's PDF export takes twice as long, and two robots moving draw at about two frames a second.
  An engine check that reads what a frame changes waits for the deck's frames, not for time alone
  (check-trajectories' `sampled`). `lysark check` also checks a lecture again after a loss.

- **Preview tab rAF pause**: the Claude preview tab is backgrounded → `rAF` paused,
  render loop looks frozen, `preview_screenshot` times out. NOT a bug. Verify via
  **Playwright against a built `dist/<lecture>.html`** (rAF runs there) — this is how every visual
  check in the lecture work was done. `window.__lysark` exposes engine, motion,
  sceneManager, cameraCtl, overlay, anchorLayer, presenter, …. The active
  scene's `ik` is reachable at `__lysark.sceneManager.active.ik`.
- **Scene contiguity** (compiler-enforced, relaxed): a scene may now span more than
  one run as long as the runs are separated ONLY by scene-less slides — the runtime
  suspends the scene and restores its serialized state on re-entry (§4.1), which the
  Baneplanlegging deck relies on (`agilus` 1–5 → scene-less theory 6–10 → `agilus`
  11–14). Still forbidden: interleaving two *different* scenes — once another scene
  runs, the previous one is "sealed" and may not reappear (this is why `agilus` still
  can't return after `agilus-duo`). See `sealedScenes`/`lastRealScene` in the compiler.
- **Probe slider selector**: the debug panel's sliders are also `.widget-slider`;
  target a slide widget with `.slide-widgets input[type=range]`, not `.widget-slider`.
- **IK**: position-only DLS, warm-started — accurate for the small per-frame target
  steps of Lin (sub-mm); big single jumps need more iterations. Joint-curve sampling
  for the `jointgraph` runs the IK sweep at slide setup via `ik.getJoints/setJoints`.
- **Mesh pipeline (Collada)**: `.dae` XML → `import …?raw` + `ColladaLoader.parse`
  in a custom `URDFLoader.loadMeshCb`. Traps: (1) real cb signature is
  `(path, manager, material, onComplete)` — the typings drop `material`; (2) hand
  the DAE back un-rotated or links separate at extended poses; faceting → `toCreasedNormals(…, 40°)`.
- **Models in the build** (from v2.13.0): vite-plugin-slides.ts imports
  src/scene/model-check.ts, so the Vite config process loads three and its STL and glTF loaders
  in every build; engine CI's course-style job is what proves they resolve from
  `node_modules/lysark`. To tell whether a built lecture carries the model code, look for
  `THREE.GLTFLoader`, not `STLLoader`: urdf-loader brings STLLoader into every arm or KUKA
  lecture anyway.
- **file:// build**: no runtime fetch / dynamic import / workers-from-URL. The
  `fetch(` left in the bundle (three/urdf-loader) are dead code — `lysark check`
  proves 0 requests fire. The raw 37 MB `assets/kuka_agilus/` is gitignored; only
  `src/robotics/assets/agilus/` (~2.9 MB) ships.

## Next steps

Steps 0 to 3 of [lysark-v2.md](lysark-v2.md) section 6 are done (step 3, 2026-11-29). Of steps
4 to 19 ([lysark-for-others-proposal.md](lysark-for-others-proposal.md)), 4 to 15 are built
(lysark-v2.md section 6 lists them): 4, 5, 6, 8 and 11 and step 9's links on 2026-11-30, step 7
on 2026-11-30 (tagged v2.16.0), the course logo on 2026-11-30, and video and audio
([media.md](media.md)) and step 10's renderer settings ([render-settings.md](render-settings.md))
on 2026-12-02; the logo, media and renderer settings are released as engine v2.17.0 (the
author's yes, 2026-12-02: "tag it and go for 12-14"), and step 12's scene catalogue
([scene-catalogue.md](scene-catalogue.md)), step 13's feature hook ([features.md](features.md))
and step 14's registries ([registries.md](registries.md)) on 2026-12-02, released as engine
v2.18.0 (the author's yes, 2026-12-02: "tag it and go for step 15"); robotics is now a module
and general code doesn't import it. The author's questions from 2026-11-30 are answered (YAML
theme, one course setting file, yes to the media `blob:`). Step 15's named looks
([looks.md](looks.md)) are built on 2026-12-02, the proposals steps 13 and 14 raised on
2026-12-03, and step 16's public API ([api.md](api.md)) on 2026-12-03, released together as
engine v2.19.0 (2026-12-03, on the author's "Tag and push as you feel"; the extension stays
0.4.4, and the course stays on v2.14.1 until the author moves it).
The author answered step 16's list on 2026-12-03 (above), and engine v2.20.0 has what came of it;
the author's answers to the proposals the same late morning are in v2.21.0.
Step 17, course scenes, is built (2026-12-03 and 2026-12-04), with the declarations for
type-checking course code ([api.md](api.md)) and the fix for a failed change of scene, and
released as engine v2.22.0, which the course pinned from 2026-12-04 (it pins v2.30.2 since
2026-12-26, moved by its Update engine workflow, and published with it, HTML and PDF). The author answered step
17's proposals the same day (lysark-v2.md section 8): what came of them is in v2.23.0. Step
18's first part, a course's widgets ([course-widgets.md](course-widgets.md)), is built and
released as engine v2.24.0 (2026-12-04); its second part, `lysark check` saying what a widget
left behind, as engine v2.25.0 the same day. The author answered the questions course scripts
waited for, and three smaller proposals, the same day (lysark-v2.md section 8): `lysark pdf`
stopping on a widget's error is built and released as engine v2.26.0, the 2048-a-side limit
read only for the images three draws as engine v2.27.0, the PDF's own clock as engine v2.28.0,
and course scripts' first part ([course-scripts.md](course-scripts.md)) as engine v2.29.0, their
second part, `lysark check` naming what a script leaves behind, as engine v2.30.0 the same day;
`lysark check` checking a lecture again after a lost WebGL context as engine v2.30.1, and the
flag on Linux again as engine v2.30.2.
Step 18 is done. Step 19, a template repo and API docs, started on 2026-12-14 without a second
course, on the author's word; its plan in five changes is at the end of lysark-v2.md section 6,
and its decisions (the repo `adamleon/lysark-course-template`, MIT-0, the course workflows under
the versioning rule, the colour rule) at the end of section 8. Change 1, the engine's README and
the corrected docs, is built (c632ae9); change 2, the `template/` folder, is built too
(docs/template.md); change 3, engine CI making a course from it and publishing it twice
(scripts/check-template.mjs), with the course workflows' part of the versioning rule in api.md
and a tag's message as its release note (step-1-split.md), is built too; so is change 4, the
`slides.md` reference ([slides.md](slides.md), held to the code by `slides-doc.test.ts`).
Change 5 is built in two parts: the test course's scenes on tokens of their own (`--cart-*` and
`--parts-*` in its custom.css, the colours they had) with `theme-tokens.test.ts` holding the
course and the template to the colour rule, and the `lysark/api` reference
([api-reference.md](api-reference.md), held to the declarations by `api-reference.test.ts`).
Step 19's five changes are built and released as engine v2.31.0; what is left of it is the author's: make
`adamleon/lysark-course-template` from `template/`, turn on its Pages, run its Update engine, and
make one course from it. Until the template repo exists, a new course copies `template/`
(README.md, "Starting a course"). v2.31.0 is the first tag with the folder: the template repo is
best made from that tag's copy, which never runs ahead of the engine it pins (step-1-split.md).
A media limit above 100 MB waits
for an 8 GB laptop and Safari. The rest of section 7 waits for a lecture that needs it, and the
proposals above wait for the author's call. The author chose to wait (2026-12-14) on two:
naming what a script or widget leaves in its scene (course-scripts.md, "Not yet"), until a
script or widget that adds an object to a scene comes, likely the author's own; and a line in
course-widgets.md that a widget's `scene()` inside `dispose()` is already the next slide's
scene, or null (the overlay disposes a slide's widgets 160 ms after the next slide is entered),
so a widget that takes an object out of its scene keeps the scene from its build or uses
`removeFromParent()`. When a second computer is available, run step 1's deferred `SETUP.md` check, now
for both ways (github.dev, and desktop VS Code with a clone). Section 7 is the backlog of
postponed features; the proposals above are smaller fixes from reviews, not yet in it. The old
`ideas.md` is archived in
[docs/archive/](archive/), and its unbuilt items, plus the mesh polish and GLB ideas
that used to be listed here, are in that section.
