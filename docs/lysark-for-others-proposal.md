# Lysark for others: proposal

The author wants Lysark to become software other lecturers can use (2026-11-29): someone makes
their own course repo, writes lectures, and writes the scenes and scripts that work for them,
without sending the author a pull request. The engine stays the author's project and the place
general features are built, and it runs most of the code. The author's answers to the questions
this raised are recorded below (decided 2026-11-29 and 2026-11-30); the work order was proposed
for the author's review, and is now worked from (lysark-v2.md section 6).

It comes from a map of the code (six readers, one area each, then a synthesis and a critique
that checked the synthesis against the code, 2026-11-29) and a check of browser and GitHub limits
against their sources, with tests in Chromium 149 and Firefox 151 (2026-11-29 and 2026-11-30).

## In short

- Almost everything asked for fits the engine as it is. The one real rewrite is letting a course
  write its own scenes and scripts. Robotics as a separate module is the same rewrite: every
  extension point is a fixed list the engine has built in (scene names, joints, anchors, widget
  types, layouts, slide keys).
- Of the visible features, only the 16:9 stage is a foundation: layouts and logo placement need a
  fixed frame, and today everything sizes from the browser window.
- Proposed order: the visible features first (stage, layouts, theme, logo, media, render
  settings), then the seam between the general engine and robotics, then course code. The author
  hasn't chosen between this and doing the structure (steps 11 to 16) first. Each step is small
  enough to run and understand before the next, as in lysark-v2.md section 6.

## The author's decisions

1. **Custom renders** (2026-11-29). (a) Renderer settings (tone mapping, exposure, shadows) and
   (b) named looks the engine offers (such as toon shading or outlines) are needed. (c) Render
   code or content blocks a course writes itself are wanted too, but may be skipped if they are
   hard to build, hard to use or slow to make; if (c) comes later, the code is made ready for it,
   where that is worth it. Course widgets (step 18) are the content-block part of (c). Looks are
   built as registry entries, as scenes and widgets will be, so the rest of (c) later is one more
   registration point, not a rewrite.
2. **The robotics line** (2026-11-29), as below in "Robotics as a module".
3. **Video and audio** (2026-11-29; the plan accepted 2026-11-30): embedded in the lecture
   file, with the size limit a setting that can be raised or removed; the author wants room for
   500 MB. A thumbnail if it is easy, else a generic image such as the logo. With the facts
   below, the author accepted (2026-11-30) video stored in pieces from the start, a default of
   100 MB per lecture, and the GitHub side (LFS, large files as release files) left for when a
   lecture needs it.
4. **Themes** (2026-11-29): two levels. An easy swap of colours and fonts, and an advanced option
   where the user edits CSS, at their own risk.
5. **Course code** (2026-11-29): course scenes and widgets come before lecture scripts. On
   changing the rules, the author said "no-ish": the engine stays where the author develops
   general features, and it opens an API so others don't need to send a pull request each time
   they want their own scene. Confirmed on 2026-12-03 (lysark-v2.md section 8): a course repo
   *may* hold scene, widget and script code; nobody has to. The author's own code stays in the
   engine repo, using `lysark/api` as if a course had written it ("exposing api needed as if
   users could have made it for their course"). That lifts lysark-v2.md section 3's "Until
   lecture scripts exist ..., all code lives in the engine" at step 17. The order of the visible
   features before course code is proposed (see "Work order"), not decided.
6. **Private course repos** (2026-11-29): not decided; assume public for now, and keep the door
   to private open (three rules under "Private repos later").

## What each ask costs

Effort: *hours* (a few lines), *a day*, *several days*, *large* (restructures many modules or the
course/engine boundary).

- **Hours:** H (one class on the page and one CSS rule); an unknown `layout:` becomes a build
  error (today it silently becomes `panel`, src/compiler/compile-slides.ts:943-946); clickable
  links on slides (`#overlay-layer` has `pointer-events: none` and only the widget box turns it
  back on, so a link in slide text can't be clicked today; `a` also joins the tap-navigation
  ignore list in src/main.ts); the course plumbing (CI rebuilds when course files change, one copy
  of three.js).
- **A day:** two columns as text; the course theme's easy level; the logo and loading screens;
  renderer settings; the robotics folder with its import test; the public API entry.
- **Several days:** the 16:9 stage; the 3D view placed in a region of the slide; video and audio;
  named looks; the scene catalogue; the shared feature hook; the registries; course scenes;
  course widgets; course scripts.
- **Large:** all of robotics as a module together (about 1,780 lines in 12 files are robotics
  only, and about 815 more sit in general files), and all of course code together. Done as the
  small steps below, never as one refactor.
- **Not now:** course-defined layout regions; render passes and Markdown blocks a course writes
  (large in the code map, so skipped for now under decision 1c; course widgets are step 18); live
  course TypeScript in the editor panel; video as a texture in a 3D scene;
  video playback in the panel.

## Robotics as a module

One engine repo, as decided ("One engine repo, not one repo per engine module", lysark-v2.md
section 8). Robotics moves to `src/robotics/`, and a test fails when general code imports from
it. It starts with a list of today's crossings, and each step removes entries until the list is
empty. A separate package or a workspaces setup would make every course install build the engine
(lysark-v2.md section 3) and gains nothing yet.

The line (decision 2):

- **General** keeps the motion code (MotionSystem, PID, spring-damper): the camera itself is six
  spring channels (src/scene/camera-controller.ts:3, :31), and a mechatronics course needs PID
  more than anyone. It also keeps the camera, labels anchored in the scene, `idle:` (generic
  channel oscillation), `joints:` and `poses:` as generic channels, J and P, the pendulum, and
  the slider and plot widgets.
- **Robotics** gets URDF loading, IK, the robot scenes (`arm`, `agilus`, `agilus-duo`),
  trajectories with their time scaling and the six trajectory widgets, and the IK half of
  dragging the tool in the editor (src/editor/tool-handle.ts splits at `stepToward`).

The author's "general engine scripts (camera, etc.)" become general *features* on one shared hook
(start, every frame, stop): the camera, anchored labels and `idle:`. Trajectories move onto the
same hook inside robotics, out of src/main.ts:460-657. Lecture and course scripts later use that
hook too, so its shape is proven on the engine's own code first.

## Course code

A course keeps its own code and look in one folder, `<course>/lysark/`:

- the easy theme file (named colours and fonts; its format is settled in the theme step) and
  `custom.css` for the advanced level, loaded last;
- `logo.svg`;
- `scenes/<name>.ts` with `<name>.yaml`, `widgets/<name>.ts` with `<name>.yaml`, and
  `scripts/<name>.ts`.

How it works under the hard rules:

- **The student file.** The build imports only what a lecture uses, statically, from the engine
  or the course (the generated deck module already imports scenes by path,
  vite-plugin-lecture.ts:93-110, and Vite already allows the course folder,
  vite.config.ts:100). No fetch and no dynamic import, so the file still opens from `file://`.
- **The compiler never reads files.** What the compiler checks (a scene's joints with their
  limits and units, its anchors; a widget's parameters) comes from the small `.yaml` beside each
  `.ts`, passed to the compiler as text by its caller. Course TypeScript never runs in Node: Vite
  only bundles it. Whether a scene's `.yaml` matches what its code builds is checked by
  `lysark check` in the browser, for engine and course scenes alike (Node can't run the URDF and
  Collada loaders: they need DOMParser).
- **The editor panel.** The course's editor build includes the course's code (it has the
  course's files from step 7, docs/course-files.md, and its scenes, widgets and scripts from
  steps 17 and 18). Course CI publishes it as now, so a change to course code reaches the
  panel after a push, in about a minute plus about 20 s per lecture, or at once
  from a local editor build through `lysark.editorUrl`. The panel's security policy
  (src/editor/panel-page.js:102-110) is never loosened: no live TypeScript in the panel.
- **Names.** A course's scene, widget or script may share a name with the engine's; the course's
  wins, with a build warning, so an engine update never breaks a course. Two course entries with
  one name are an error.
- **The API.** `lysark/api` (an `exports` entry in package.json) is what courses import. It is
  whatever robotics turns out to need when it moves, not designed up front. Engine tags version
  it: a break means a major tag. It hands out the engine's own three.js, so a three.js update in
  the engine can't silently break a course. The engine's own modules use a second, internal door
  for compile and editor hooks, outside that promise.
- **Who needs what.** Writing lectures still needs nothing installed. Writing course code needs a
  clone with Node. Type-checking course code needs TypeScript and three.js's types, which a
  course installs itself if it wants the check (docs/api.md, "How course code is type-checked").
- **Safety.** Course code adds no new kind of trust: slide HTML can already run script in the
  student file (compile-slides.ts:44, src/overlay/overlay.ts:93), and the panel already runs the
  course site's code once the user allows that site (extension/src/extension.ts:173-191).

## Themes

The colours already come from CSS tokens that scripts read when they draw (src/styles.css,
src/theme.ts), so most of the work is a public contract:

- **Easy level:** a course file listing colours and fonts by name. The build checks it, so a
  misspelled name is an error, and the names are kept stable across engine versions. Before
  anyone else uses them, the token names are reviewed: some are named after lecture content, and
  a font token, a colour-scheme token and a hex surface token are added. The plot widgets read
  the font when they draw (until step 7 they hardcoded `11px system-ui`). The print theme gets its own
  block, or falls back to the engine's print colours.
- **Advanced level:** `custom.css`, loaded after the engine's styles, can change anything. The
  engine's class names may change between versions, so this is at the user's own risk, and the
  docs say so.
- **The 3D side:** the colours of scene materials and lights stay as they are until the named
  looks (render step); that is the postponed part of the theme work CLAUDE.md mentions.
- **Language:** the engine has a few Norwegian labels (`Kjør` on the transport button,
  src/overlay/widgets/transport.ts:51; default labels at src/main.ts:286 and :353). A course
  setting for the engine's own words (English or Norwegian), with AIS2105 on Norwegian so nothing
  changes there, comes with the course plumbing.

## Video and audio

What limits it (checked 2026-11-30):

- **Browsers.** Chrome and current Firefox hold about 384 MiB in one embedded string; above that,
  Chrome crashes the tab with no error, and an oversized inline script silently doesn't run.
  Today's build puts every embedded file in one script, so 384 MiB is the ceiling for a whole
  lecture, and it is slow before that: a 384 MB lecture took 28 s to open in Chrome, 150 MB about
  5 s. Safari refuses an embedded (`data:`) video over about 48 MiB (read from WebKit's source,
  not tested), and Firefox ESR 115 (still used on Windows 7/8.1) over about 24 MiB.
- **Video stored in pieces.** Splitting a video into pieces in the file and joining them into a
  playable `blob:` in the page avoids all three ceilings. A 512 MB video worked: the 683 MB file
  opened in about 6 s in Chrome and Firefox, seeking worked, and each tab used 2.3 to 3.5 GB of
  memory. Not yet tried on an 8 GB laptop, in Safari or on an iPad.
- **GitHub.** A push refuses any file over 100 MiB, so a larger source video needs Git LFS (free:
  10 GiB of storage and 10 GiB of downloads a month, and CI checkouts count unless cached). Pages
  caps a published site at 1 GB (the deploy action's check measures the zipped upload, where
  embedded video counts at about its own size; whether GitHub counts the unzipped site, about 4/3
  of the video, is not documented) and deployments at 10 minutes; release files may be up to
  2 GiB each, with no total limit. Course CI also downloads every unchanged lecture from the live
  site on each run (scripts/site.mjs:204-221), so large lectures spend Pages bandwidth on every
  push.
- **Codecs in CI.** Playwright 1.57 and later bundles Chrome for Testing, built with H.264 and
  AAC (canPlayType says "probably" on Windows; decoding on GitHub's Linux runner is untested, so
  step 9 adds a CI probe that waits for the video to load). Playwright's Firefox decodes WebM by
  itself and needs the system libraries `--with-deps` installs only for H.264 and AAC. ffmpeg is
  not on GitHub's Ubuntu runner.

The design (decision 3):

- Video and audio embedded in the lecture file, each stored in pieces and joined when its slide
  is reached. The size limit is a setting: 100 MB per lecture by default, raised or switched off
  by the course. Whatever the setting, the build never writes one string near the browsers'
  ceiling, and fails with a message rather than writing a file that crashes.
- Formats: WebM (VP9 or VP8, Opus; not AV1, which Safari plays only on Apple hardware with an AV1
  decoder) and MP4 (H.264, AAC), for video and for audio alone (`.webm`
  with Opus, `.m4a` with AAC). MP3 waits until the media step has checked its duration in
  Firefox ESR.
- A thumbnail where it is easy: the PDF export grabs a frame in CI's browser; the student file
  shows the video itself. An audio clip has no frame, so the PDF and the panel show the logo in
  its place. The editor panel can't play media without an extension release (its policy has no
  `media-src`), so it shows the thumbnail or the logo. *Built as a placeholder naming the file
  (docs/media.md).*
- The offline check learns to allow the `blob:` addresses the page makes from its own video
  pieces: today it fails on any `blob:` request (scripts/check-offline.mjs:68-73). That is a
  deliberate exception to the "no `blob:`" rule settled for textures in scene-file step 9, so it
  needs the author's yes.
- Later, when a lecture needs it: LFS with cached checkouts in course CI, large lecture files as
  release files linked from the index page, CI keeping unchanged lectures without downloading
  them (the Actions cache, or release files), and a warning when the site nears 1 GB.

**YouTube** (the author's question, 2026-11-30). A YouTube player placed in the downloaded file
does not play, even with internet: YouTube requires the page's address in the HTTP Referer, and a
page opened from a file sends none, so the player shows "Error 153". Tested 2026-11-30 in
Chromium 149 and Firefox 151, with youtube.com and youtube-nocookie.com, with and without the
`origin` parameter; the same page served over http plays. The author's answer (2026-11-30): "A
link to youtube with a thumbnail is good enough." Built (2026-11-30, docs/links.md) as a plain
Markdown linked image, `[![…](images/x.jpg)](https://youtu.be/…)`, that gets a play mark from
the theme and opens the video in a new tab; no "Watch on YouTube" label and no logo fallback
(open, if the author wants them). The thumbnail is an image from the lecture folder, embedded like
any other, never YouTube's own thumbnail address, which would be a request the offline check
fails and which shows nothing offline.

## Private repos later

On GitHub's free plan, Pages needs a public repo. Pro, and Team (free for verified teachers
through GitHub Education), can publish from a private repo, but the site is still public; only an
Enterprise Cloud organization can put the site behind a login. A private repo with a public site
should work with no change to Lysark (untested; private repos also spend Actions minutes and
storage). A private site would need the panel to get the editor from elsewhere and the lectures to
reach students another way; that is several days of work, not a rewrite, as long as these rules
hold from now on:

- Anything specific to GitHub Pages lives in course CI, never in the engine.
- Where the panel loads the editor from stays one setting, as it is today.
- Course code stays a separable part of the editor build.

## Work order (proposed)

**Status (2026-11-30, overnight, as the author asked: "Start at point 4 and work your way down
the list"):** steps 4, 5, 6, 8 and 11 are built, and step 9's links; each
has its note (docs/stage.md, layouts.md, logo.md, links.md, robotics.md). Step 7 and with it 10
wait for the author's choices; step 9's video and audio wait for the `blob:` exception and step
7's course setting file. lysark-v2.md section 6 has the list.

**Status (2026-11-30, morning):** the author answered the questions (YAML for the easy theme, one
course setting file, yes to the `blob:` exception) and asked for step 7 next. Its first part is
built (docs/course-files.md): the course setting file with the language, the editor build with
the course's files, CI rebuilding on a change there, and the test course; "one copy of three.js"
moves to step 17, where course code exists to check it with. Its second part, the theme
(`theme.yaml` and `custom.css`, the token review), is built too, which finishes step 7.

**Status (2026-12-14):** steps 4 to 18 are built and released (lysark-v2.md section 6), apart
from what a step's note below leaves open; step 19 started on 2026-12-14.

Continuing lysark-v2.md section 6 (steps 0 to 3 are done). Every step that touches the student
file is gated on the demo's and Baneplanlegging's PDF screenshots and compiled slides staying the
same, `lysark check`, and the editor checks in Chromium and Firefox.

4. **The 16:9 stage, engine half** (several days). A stage element that the 3D view, the anchored
   labels and the window-relative sizes follow (today they follow the window:
   src/scene/scene-layer.ts:18, :28, :41-43; src/main.ts:915). The fixed elements stay fixed: the
   stage gets `contain: layout`, which makes it their frame (`container-type: size` alone does
   not). Students keep the full window; nothing changes for them.
5. **The panel's 16:9 toggle (C) and H** (a day). The panel shows a 1600×900 stage, scaled to
   fit, with bars, and re-shows the slide when the toggle changes so plots take the new size. H
   hides the slide text in the panel.
6. **Layouts** (a day, then several days). An unknown `layout:` becomes an error; two columns
   with a `<!-- column -->` marker, reveal steps in reading order; then a layout that puts the 3D
   view in its own region. *Built 2026-11-30 as `split`, a shift of the whole view that centres the
   scene in the right half (still drawn behind the text); a region with the left half clear of the
   scene is open, for the author.*
7. **Course plumbing and the theme** (several days). The course's editor build includes the
   course; CI rebuilds when course files change; one copy of three.js; the course setting file
   with the language setting; the token review; the easy theme file and `custom.css`; a small
   test course in engine CI.
8. **Logo and loading** (a day). A start-up screen, a browser-tab icon, an indicator while a
   scene builds, and the logo's place on slides (set in the course setting file from step 7),
   from the author's SVGs; respects reduced motion; the PDF waits for it. The
   panel's own loading page waits for the next extension release. *Built 2026-11-30; the
   course's logo is a file, `lysark/logo.svg`, in the lower right corner of every slide (the
   author's choice), with no setting needed.*
9. **Links, YouTube, video and audio** (hours, then several days). *Built 2026-11-30 (links,
   YouTube) and 2026-12-02 (video and audio, docs/media.md); a limit above 100 MB still waits for
   the 8 GB laptop and Safari.* Clickable links; the YouTube
   element; embedded media as above, with the offline check's `blob:` exception (the author's yes
   first) and a CI probe that the videos decode. Tried on an 8 GB laptop and in Safari before a
   limit above 100 MB is promised.
10. **Renderer settings** (a day): tone mapping, exposure, shadows and the pixel-ratio cap
    (hardcoded at 2 today, scene-layer.ts:17, :40) from the theme or per scene (decision 1a).
    *Built 2026-12-02 (docs/render-settings.md): `render:` in theme.yaml and in a scene file.*
11. **The robotics folder** (a day): the move and the import test.
12. **The scene catalogue** (several days): a `.yaml` beside each engine scene in place of the
    fixed tables (src/scenes/registry.ts, joints.ts, anchors.ts), passed to the compiler;
    `lysark check` compares each scene a lecture runs with its `.yaml`, and engine CI adds a check
    lecture that runs every engine scene (`agilus-duo` is in no engine lecture today).
    *Built 2026-12-02 (docs/scene-catalogue.md): a description beside each scene, the
    `every-scene` lecture in the test course.*
13. **The feature hook** (several days): the camera, anchored labels and `idle:` as general
    features, trajectories in robotics.
    *Built 2026-12-02 (docs/features.md).*
14. **Registries** (several days): widgets (a checker and a builder per type), slide keys,
    layouts and looks; one engine widget moves onto the declarative `.yaml` form courses will
    use, so that path is proven on engine code first. The import test's list becomes empty.
    *Built 2026-12-02 (docs/registries.md, docs/widgets.md): layouts, slide keys and widget
    types; plot on the `.yaml` form; robotics as a module in three halves; the list is empty.
    Looks get their registry with the first look, in step 15.* *(Done: `LOOKS`, docs/looks.md.)*
15. **Named looks** (several days, decision 1b): toon shading, outlines and the like, as
    registry entries behind one render entry point, whose GPU resources belong to the scene; the
    scene materials' and lights' colours move to tokens with it (the rest of section 7's theme
    file).
    *Built 2026-12-02 (docs/looks.md): `look:` as a render setting; toon, outline and the two
    together; the look slot every frame draws through; lysark check counting shader programs;
    the stage's lights and the pendulum's parts on tokens; a check lecture in engine CI.*
16. **The public API** (a day or more): `lysark/api`, the versioning rule, and how course code is
    type-checked.
    *Built 2026-12-03 (docs/api.md): `lysark/api` and the internal door, robotics through them,
    the names pinned, the versioning rule. How course code is type-checked is proposed there
    (declarations for the API, `typescript` and `@types/three` in the course), for the author.*
    *(Decided 2026-12-03 and built with step 17: docs/api.md, "How course code is
    type-checked".)*
17. **Course scenes** (several days), with `lysark check` freeing and counting everything a
    course scene can create, and the model size limits for course scene assets.
    *Built 2026-12-03 in five parts (docs/course-scenes.md), released as engine v2.22.0.*
18. **Course widgets, then course and lecture scripts** (several days each).
    *Built 2026-12-04 (docs/course-widgets.md) and 2026-12-07 (docs/course-scripts.md). Lecture
    scripts are not built: they wait for a course that wants code tied to one lecture (the
    author's answer 2 of 2026-12-04, lysark-v2.md section 8).*
19. **A template repo and API docs** (a day), once a second course exists.
    *Started 2026-12-14 without a second course, on the author's word (lysark-v2.md section 8).
    The template repo is to be `adamleon/lysark-course-template`, made from a `template/` folder
    in the engine that engine CI tests. The folder and its CI check are built
    ([template.md](template.md)), and the reference for `slides.md` ([slides.md](slides.md));
    the template repo isn't made yet.*

H and the panel's 16:9 toggle were on hold (2026-11-29) while this was discussed; in this order
the stage comes in step 4, and the toggle and H in step 5.
