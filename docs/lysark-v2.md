# Lysark v2

Written 2026-10-13. Replaces the review notes from 2026-10-10, which are archived unchanged in
[archive/lysark-v2-review-2026-10-10.md](archive/lysark-v2-review-2026-10-10.md). Those notes
described `main` and missed the work on the `baneplanlegging-lecture` branch; they remain the
reference for most of the postponed ideas in section 7.

This document sets the direction. [lysark-design.md](lysark-design.md) stays the reference for how
the runtime works (scene lifecycle, motion, the `file://` rules), and this document supersedes it
where the two conflict.

## 1. The problem

The runtime works. The problem is ownership: the code grows faster than the author can follow.
The first real lecture (Baneplanlegging, July 2026) added a `trajectory:` frontmatter block, six
widget types, a two-robot scene, and about 400 lines to `src/main.ts`, all in one day. The commits
were labelled "Framework" and "Baneplanlegging", and the handover called every addition reusable,
but the engine had no place for lecture-specific code. So everything the lecture needed beyond
its Markdown became engine code by default.

v2 fixes this with a boundary (section 3) and a working agreement (section 6), not with more
features.

## 2. Goals and constraints

Goals:

1. Lectures live outside the engine, so one engine serves several courses.
2. Each lecture produces one self-contained HTML file that students download and open offline
   from `file://` on Windows, macOS, and Linux, plus a PDF for reading on a phone and for printing
   to take notes on.
3. A lecture is a folder of plain files: Markdown, scene files, images.
4. Hot fixes during a lecture or a break, from the classroom PC or a phone.
5. A visual scene editor for setting up scenes while building a lecture, usable from any computer
   through github.dev, including the classroom PC.
6. Other lecturers can use Lysark for their own courses: change the look, and write their own
   scenes and scripts in their own repos against an API, without changing the engine (the author,
   2026-11-29; [lysark-for-others-proposal.md](lysark-for-others-proposal.md)).

Constraints:

- Presenting needs no login and no token.
- The classroom PC has a personal login, so the author can sign in to GitHub there to edit. It is
  always online except during a power or network failure.
- Course repos are public.
- Firefox is the author's default browser.
- npm is acceptable but unfamiliar. Setting up a new computer must be easy.
- Students care about interaction: sliders, buttons, orbiting the camera. Slide transitions and
  step-wise reveals don't matter to them.

## 3. The boundary: the lecture folder

The lecture folder format is the contract. The author writes lectures from the format
documentation alone, without reading engine source. Everything behind the format is the engine's
job, and engine changes never require editing existing lectures.

```
course-repo/                  one public repo per course
  package.json                pins the engine by git tag
  package-lock.json           records the engine commit that tag resolved to
  SETUP.md                    how to start writing on a new computer
  .vscode/extensions.json     recommends the Lysark extension (from step 3)
  assets/                     shared across lectures: robots, common images
  lysark/                     the course's settings, theme and own code
  lectures/
    03-pid-control/
      slides.md
      images/
      scenes/arm-cell.yaml    from step 3
  .github/workflows/build.yml
```

A lecture folder holds no code: a course's own code is in its `lysark/` folder
([course-files.md](course-files.md)). A lecture picks its scenes, widgets and scripts by name
(`scene: agilus`), and the build fails if a name is unknown. `lysark build` imports only the
scenes, widgets and scripts a lecture's `slides.md` names, so a lecture's file contains only what
it uses. A lecture without the Agilus doesn't carry its 2.9 MB of meshes.

The engine repo (`adamleon/lysark`) holds the runtime, the scenes, the widgets, the compiler, the
build tooling, the visual editor, and the Lysark VS Code extension. It also keeps the demo deck as
a test lecture, which engine CI builds and checks, so every engine change is tested against a real
lecture before any course pins it.

### Pinning the engine

```json
"lysark": "github:adamleon/lysark#v2.0.0"
```

`package-lock.json` records the commit that tag resolved to, and CI installs exactly that with
`npm ci`. A course gets engine changes only when its pin is updated. Editing the tag in
`package.json` alone, for example in github.dev, has no effect and gives no error, because npm keeps
the commit in the lockfile.

To update or roll back, run the course repo's "Update engine" workflow from the Actions tab and
type the tag. It runs `npm install github:adamleon/lysark#<tag>` in CI and commits both files, so
no computer needs npm for this. A push made with a workflow's built-in token (`GITHUB_TOKEN`) does
not start other workflows, so this workflow then starts the course build as a manual
(`workflow_dispatch`) run, the one kind of start that token may make. That is an ordinary build
run: it waits for any other run and rebuilds every lecture, since `package-lock.json` changed. The
workflow needs permission to write the repo and to start workflows, and it fails if `main` only
accepts changes through pull requests. On a computer with npm, running the same command and
committing both files does the same, and that push starts the build as usual.

### The engine as a package

The engine ships a small command-line tool: `lysark dev [lecture]` and `lysark build [lecture...]`,
and commands for the offline check, the PDF, the editor runtime, the type check and course CI
([step-1-split.md](step-1-split.md), "The `lysark` command"). `lysark dev` without a lecture name
serves a list of the course's lectures. The course repo's `package.json` is then just the pin and
two scripts.

Three npm details decide how this is set up:

- A `package.json` lists two kinds of packages: `dependencies`, needed to use the package, and
  `devDependencies`, needed only to develop it. A course that installs the engine from git gets
  only the first kind, so Vite and the compiler's libraries go under `dependencies`.
- If the engine's `package.json` has a `build`, `prepare`, `prepack`, `preinstall`, `install`, or
  `postinstall` script, or a `workspaces` field, npm builds the engine during every course
  install: it clones it a second time, installs all its `devDependencies` there, and runs those
  scripts. That is slow and one more thing that can fail. So the engine has none of these, and it
  runs without a build step: the `lysark` command is plain JavaScript, because Node refuses to run
  TypeScript from inside `node_modules`, and Vite compiles the engine's TypeScript as it loads it.
- The PDF export and the offline check use `playwright-core`, which downloads no browser, so
  `npm install` never downloads one. Engine and course CI install Chromium themselves; a computer
  that runs `lysark check` or `lysark pdf` installs it once with `npx playwright-core install
  chromium`.

### Where code goes

| Useful in | Goes in |
|---|---|
| Any course | Engine repo |
| Several lectures of one course | The course repo's `lysark/` folder |
| One lecture | The course repo's `lysark/` folder too: a lecture folder holds no code |

A course may hold its own scene, widget and script code in `lysark/`, written against
`lysark/api` (steps 17 and 18 of section 6); it doesn't have to. The author's own code stays in the
engine repo, written against the API a course has (section 8, 2026-12-03). A feature a lecture
needs that a course can't write yet ([api.md](api.md), "What a course can't do yet") is added to
the engine as its own deliberate change, never as a side effect of writing that lecture.

## 4. Ways of working

### Presenting: no login

Open the lecture from the course's GitHub Pages index. What is projected is the student file
itself, the same bytes students download. If the network is down, open a copy saved earlier with
the index page's Download link; it works offline.

### Hot fixes: GitHub's own editors

On a computer, open the course repo in github.dev (press `.` on the repo page), which is VS Code in
the browser. On a phone, use the github.com file editor. Make the fix and commit. CI rebuilds the
lecture you changed and republishes the site; then press F5 in the presenting tab. The URL keeps
the slide number (`#12`), so you return to the same slide. From step 3, the Lysark extension also
shows the fix in a preview in github.dev before you commit.

Press F5 rather than reopening the link. Pages tells browsers to cache files for 10 minutes, and
only a reload checks for a newer version.

GitHub's editors sign in with your GitHub account (github.dev may ask you to authorize it once per
browser), so Lysark never handles logins or tokens.

How fast a fix goes live: course CI rebuilds only the lectures that changed, and publishes the
HTML before it makes the PDF (step 1), so a fix waits neither for the other lectures nor for its
PDF. In step 1 (2026-10-14) a fix made in github.dev was live 64 seconds after the commit, and its
PDF followed at 199 s. A run that starts while an earlier one is still going waits for it.

If a commit breaks a lecture, CI marks the run failed and that lecture keeps its previous version.
The other lectures still publish, so a half-finished draft of next week's lecture never blocks a
fix to today's.

### Building a lecture

From step 3, lectures are written with the Lysark extension (section 5), and writing a lecture
needs no npm:

- **Any computer, nothing installed:** open the course repo in github.dev. The first time in each
  browser profile (every session, if the PC wipes profiles), accept the prompt to install the
  recommended Lysark extension, confirm that you trust its publisher, and authorize GitHub. Open a
  lecture's `slides.md` and open the Lysark preview beside it. Edit the text or use the visual
  editor, save all files (File > Save All), then commit from Source Control.
- **Desktop VS Code with a clone:** the same extension in the desktop app. Cloning needs Git; Node
  is not needed.

On a shared PC, commit before you leave. github.dev keeps uncommitted work in that browser's
storage.

Step 3 delivered the extension, and the course's `SETUP.md` describes the two ways above
(rewritten 2026-11-29). The panel loads the course's editor from the site, so it needs the
internet; `npm run dev` from a clone stays as the preview without it, in `SETUP.md`'s optional
last section:

1. Once per computer: install Node.js 24 (the version course CI runs) and Git (npm needs Git to fetch the engine from its
   tag), clone the course repo (in VS Code: Clone Repository), and run `npm install`.
2. Each time: pull first (in VS Code: Source Control, Sync), because fixes made in github.dev or on
   another computer are not in the clone until you do, then run `npm install`, which installs the
   engine the pull may have moved the course to. Run `npm run dev` and pick the lecture from the
   list; the preview updates on every save. Commit and push when done.

### A lecture that needs a new widget or new scene code

A course can write its own: a scene in `lysark/scenes/`, a widget in `lysark/widgets/`, a script
in `lysark/scripts/`, each against `lysark/api` ([course-scenes.md](course-scenes.md),
[course-widgets.md](course-widgets.md), [course-scripts.md](course-scripts.md)). The course's
`npm run dev` from a clone shows it while you write it, and the panel has it once course CI has
published the push. A scene that only arranges existing robots and objects is a scene file in the
lecture folder, not code. What a course can't write yet ([api.md](api.md), "What a course can't
do yet") is engine work, done as its own change under the working agreement (section 6), not
while writing the lecture.

Neither the course repo's `npm run dev` nor the extension's preview shows engine changes in
progress; both use the released engine the course pins. Instead, clone the engine next to the
course repo and run the engine's dev server on the lecture folder
(`npm run dev -- ../ais2105-lectures/lectures/04-x`),
which step 1 makes possible. When it works, tag the engine and update the course's pin.

## 5. The visual scene editor: a VS Code extension

The visual editor is a VS Code extension built to also run in the browser version of VS Code (a
"web extension"). It runs in github.dev and in desktop VS Code, which runs web extensions too;
step 3's test checks both. A panel beside the text shows the live lecture, and every action in the
panel becomes an ordinary text edit in a lecture file. Text stays the only source of truth: the
edit appears as an unsaved change and undo works. After you save, Source Control shows exactly
what changed, and you commit with the Source Control button using your GitHub login.

The engine is close to ready for this. A prototype bundled today's engine and slide compiler for
the browser without changing any engine code: it compiled the Baneplanlegging lecture in 40–70 ms
and showed the live Agilus scene about half a second after the page started loading (0.34–0.51 s
in headless Chromium). The `file://` rules (no
fetching, everything parsed from strings) are what make this possible.

### The extension is a thin host

The extension itself rarely changes. It opens the panel, reads lecture files, applies edits, and
tells the panel where the cursor is. The engine, the compiler, and the editor that run inside the
panel are loaded from the course's own Pages site, where course CI publishes them, built from the
course's pinned engine. Two things follow:

- The preview always uses the engine version the course pins, so it matches the student file.
- Engine changes reach the editor through course CI, not through a new extension release.

Step 3's test checks whether the panel may load scripts from Pages. The first try showed it may
not frame a Pages page: github.dev makes its panels cross-origin isolated, and a framed page must
then send headers Pages can't send. Files loaded with CORS are allowed, and Pages allows CORS for
every file, so the second version's panel page loads the runtime's files from the site
(step-3-editor-test.md). The author confirmed it in github.dev and vscode.dev on 2026-10-16, so
the fallback (the engine bundled into the extension, a new extension version for each engine
release) is not needed.

### Publishing the extension

Apart from a test copy served from the same computer (`localhost`), github.dev installs extensions
only from the public VS Code Marketplace. There is no private listing, it can't install an
extension file, and its security policy blocks installing from any other URL, such as a GitHub
Pages site. That policy covers installing; whether the panel may load scripts from Pages is a
separate question, which step 3 tests. So the extension is published publicly, which costs nothing
here: it is only useful together with a Lysark course.

- **Publisher:** a Microsoft account and a Marketplace publisher (its ID can't be changed later).
- **Uploading:** by hand on the publisher's web page; this needs no token. Publishing from CI is
  awkward for now: the usual Azure DevOps tokens are retired on 1 December 2026, and the
  replacements need an Azure subscription or a Marketplace feature that isn't switched on yet. With
  the thin host, uploads are rare, so a manual upload is fine.
- **Updates:** a new version appears a few minutes after upload, once the Marketplace's automatic
  scan passes. Desktop VS Code then updates installed copies on its own after a two-hour hold
  (only publishers such as Microsoft and GitHub skip it); pressing Update skips the wait. Whether
  github.dev applies the hold, and how often it checks, is not documented.
- **Installing:** the course repo's `.vscode/extensions.json` recommends the extension, so
  github.dev offers it a few seconds after the repo opens: click Install, then confirm that you
  trust the publisher. The install belongs to that browser profile. Settings Sync
  can carry it to other browsers. A classroom PC that wipes browser profiles asks again each
  session.

### Preview and editing

- **Live preview.** The panel follows the cursor to the slide being edited, and takes the
  lecture's text when you save with Ctrl+S or press ▷ (auto-save doesn't count, so typing doesn't
  reload it); the panel's own edits show at once. While the text is invalid it keeps showing the
  last valid version, with the error. *Planned as recompiling as you type, with a click in the
  panel moving the cursor to the text; those two wait in section 7, "Slide editing in the panel"
  (2026-11-09).*
- **Writing edits.** Scene files are YAML (section 8), like each slide's frontmatter.
  Writing "into the current slide" means into that slide's frontmatter block, found by its `---`
  fences as the compiler finds it. Values are changed through the `yaml` library's low-level API
  (the CST API, for concrete syntax tree), which works on the file's exact text and returns it
  byte for byte except for the edited value. Comments, alignment, and hand-written styles such as
  `{ omega: 5, zeta: 1.0 }` survive. A new entry, such as a new named view, is inserted as new
  lines. The library's higher-level document API is not used for write-back: it keeps comments
  but reformats lines nobody touched (indentation, spacing, `[0, 1]` written as `[ 0, 1 ]`).

Build order, each item useful on its own:

1. **Live preview** with cursor following, as above.
2. **Save a camera view.** Orbit to a view, press a key, and the view is written into the scene
   file as a named view, or into the current slide.
3. **Pose the robot.** Set joints with sliders, or drag the tool and let IK solve the joints. Save
   as a named pose.
4. **Move and rotate objects** with drag handles.
5. **Add assets** from `assets/` to the scene. *Parked (the author, 2026-11-29) in section 7:
   a model is added by hand in the scene file (scene files step 8), and M places it.*

The scene file format is designed in work-order step 3 (section 6), right after the test and
before item 2, since saving a view already writes to a scene file. Its starting point is v1's model: slides
describe what the scene looks like (state, not commands), and state carries forward from slide to
slide within a scene.

### Design rules

These keep the editor buildable in the browser. The first one already matters in step 2:

- **The compiler never reads files.** It returns what it needs, such as image paths tagged with
  their slide, and the caller reads the files: the Vite build for the student file, the extension
  for the preview. This applies to image embedding in step 2. If the compiler read files itself, it
  could no longer run in the browser.
- **The panel compiles from text.** It receives the text of `slides.md` and the scene files and
  compiles them itself. The student build still compiles at build time, so the compiler stays out
  of the student file.
- **The editor talks to its host through one small interface:** read a file, apply an edit, hear
  about changes. The extension is one host. A plain browser page can be another, for developing
  the editor in the engine repo.
- **Slides are replaced without reloading.** Today every save to `slides.md` reloads the whole page
  in `npm run dev`. The slide number survives in the URL, but the camera and the current reveal
  step are lost. The editor writes to the files it is
  showing, so the player must accept new slides in place.

### Known limits

- **Firefox.** In a private window the panel works only in Firefox 140 or later (ESR 140
  included, ESR 128 not), because it needs a browser feature called service workers. A school
  policy that blocks cookies or site data breaks it in any window. Use F1 for the Command Palette,
  since Firefox reserves Ctrl+Shift+P.
- **github.dev is changing.** In October 2026, github.dev links forwarded to vscode.dev/github
  when signed out (signed-in behaviour was not checked). It is the same editor. Expect it to ask
  you to authorize GitHub once in each browser.
- **Keyboard.** VS Code intercepts some shortcuts inside the panel, among them Ctrl+Z, Ctrl+S,
  Ctrl+F, and Ctrl+P. Ctrl+Z pressed in the panel does not undo the panel's edit; click in that
  file's text and press Ctrl+Z there. The panel's own keys (V, J, P, M) reach it only after a
  click in it: the panel follows the cursor in `slides.md`, but keys typed while the cursor is
  there go into the text.
- **Unsaved edits.** An edit the panel writes into a file that isn't open becomes an unsaved change
  you can't see. Save all files before committing.

## 6. Work order

Working agreement: each step lands on `main` small enough that the author can run it and
understand it before the next step starts. Each step comes with a short plain-language note in
`docs/` on how it works. Until step 2 is done, no engine features outside the current step;
anything else that comes up is written down as a proposal instead. After that, an engine feature a
lecture needs is its own small change, landed and understood before the lecture uses it.

### Step 0: Documents and branches

- Confirm or change the proposed decisions in section 8. Steps 1 and 3 build on them, and the
  rest of this document assumes them.
- Commit this document and the archived review notes. Both are untracked today, so they exist
  only on this computer.
- Pull the four commits on `origin/baneplanlegging-lecture` that this computer is missing, and
  sort out the uncommitted `package-lock.json` change.
- Merge `baneplanlegging-lecture` into `main`.
- Point `CLAUDE.md` at this document for direction. Keep `lysark-design.md` as the runtime
  reference: the hard constraints in `CLAUDE.md` cite its §4.1, §4.2, and §9, and about 50
  `spec §N` references in the code (comments, test names, and two compiler error messages) cite
  its sections. Mark its outdated parts in place: §9b and §10 describe a GLB pipeline and files
  that were never written (the Agilus meshes are Collada files built into the page as text), and
  the offline file is now `<deck>-offline.html`.
- Correct `handover.md`, which Claude Code reads after a context clear. It says the branch is not
  pushed, the lecture has 8 slides, and there are 84 tests; the branch is pushed, the lecture has
  15 slides, and there are 94 tests. Point it here; its next-step ideas are now in section 7.
- Make section 7 the only backlog. The unbuilt items from `ideas.md` are already listed there;
  archive `ideas.md`. Its other entries are built (the Collada Agilus; the `curve` widget, as
  profile plots) or covered by lecture scripts (`onEnter`/`onLeave`).
- Freeze new engine features until step 2 is done.

### Step 1: The split

- `lysark build` and `lysark dev` work on a lecture folder outside the engine repo, and `lysark
  build` generates each lecture's `deck.ts` (section 3).
- The engine follows section 3's package rules: build tooling under `dependencies`, none of the
  scripts listed in section 3, and `playwright-core`.
- Tag the engine `v2.0.0` (the repo has no tags yet).
- Create the course repo with Baneplanlegging as its first lecture folder, pinned to `v2.0.0`. Its
  scenes and widgets stay in the engine for now.
- Keep the demo deck in the engine repo as the test lecture. Engine CI builds it with `lysark build`
  and runs the offline check on it.
- Write `SETUP.md` in the course repo for the `npm run dev` route (section 4).
- Add the "Update engine" workflow to the course repo (section 3).
- Course CI, on every push and when the Update engine workflow starts it:
  - Rebuild only lectures that changed: a lecture is rebuilt when its folder changed, and every
    lecture is rebuilt when `package-lock.json` or `assets/` changed. The site records which
    version of each lecture it holds, and unchanged lectures are copied from the live site.
  - For each rebuilt lecture: build the student file, run the offline check, and publish. Then
    build its PDF and publish again, so a run's PDFs never delay its own fix.
  - A lecture that fails keeps its previous version, and the others still publish.
  - Runs wait for each other instead of overlapping, so a push made while an earlier run is still
    going waits for it.
- The Pages index lists each lecture three ways: Open, for presenting; Download, an
  `<a download>` link to the same file, so students save the exact bytes the offline check tested;
  and the PDF. A plain link only opens the page, and Save Page As in Firefox or Chrome (in its
  default "complete" mode) saves the page as the deck's script has rebuilt it, not the original
  file.
- Turn Pages on once in the course repo's settings (Pages, Source: GitHub Actions). The July
  attempt in the engine repo failed at `actions/configure-pages`, the step that fails when this
  setting is off.

Done when a typo fixed in github.dev appears on the Pages link after a reload within about two
minutes of the commit, measured, and a second computer has been set up from `SETUP.md` alone.

**Status: done on 2026-10-14.** The author's github.dev fix was live 64 seconds after the commit
(build and offline check 18 s); the PDF followed at 199 s. The second-computer check is deferred:
the author has only one PC for now, and judged it not critical. Run it when a second computer is
available, and fix `SETUP.md` wherever it falls short.

### Step 2: Images and the print PDF

- Embed images at build time. A missing file or a web URL fails the build with a message that
  names the slide. The compiler only reports the image paths; the build reads the files (section
  5, design rules).
- A light print variant, used only by the PDF build: white page and 3D background, dark text, and
  plot colors that show on white. Today's PDF is screenshots of the dark theme, so every page
  prints near-black. This needs the 3D background and plot colors read from one place instead of
  being hardcoded in several source files. It is the one piece of the postponed theme work that
  goal 2 needs.

How it works: [step-2-images-print.md](step-2-images-print.md).

**Status: done on 2026-10-15**, released as engine `v2.1.0`. The author moved the course to it
with the Update engine workflow, its first real use, and the published PDF is light. Images were
tested in a copy of the course: a PNG, a JPEG, and an SVG in `assets/`, one of them used on two
slides, went through the real publishing logic against the live site. Each was stored once, the
file passed the offline check, and all three rendered.

### Step 3: The extension and the visual editor

- **Test first.** Build a minimal extension that shows the Agilus in a panel, saves one camera
  view as a text edit, and tries loading its code from a Pages URL. Try it in vscode.dev in Firefox
  on your own computer (installed with "Developer: Install Extension From Location..." from a small
  HTTPS server on `localhost`, as VS Code's web-extension guide describes; this needs Node) and in
  desktop VS Code. Then create the Marketplace publisher (settle its ID first, section 9), upload
  the test extension, and try it in github.dev on the classroom PC, including the install prompt
  from `.vscode/extensions.json`. The result decides between the thin host and the bundled
  fallback (section 5).
- Design the scene file format (section 5): [scene-files-proposal.md](scene-files-proposal.md),
  decided 2026-10-16 (section 8). Built in the proposal's nine steps; the author-facing format
  reference (`docs/scene-files.md`) is written with the step that adds named views.
- Course CI publishes the panel's code (engine, compiler, editor) to Pages with the lectures,
  built from the pinned engine. This is only needed for the thin host.
- Build the editor in the order of section 5.
- Before each editor feature, move out of `src/main.ts` only the functions that feature needs to
  control the running deck. The first piece replaces the slides in place without reloading
  (section 5, design rules). Then come reading and setting the camera for saved views. This set
  of functions (the player API) grows one editor feature at a time, instead of as one large
  refactor up front.
- Rewrite `SETUP.md` for the extension: github.dev with nothing installed, or desktop VS Code with
  a clone and no Node.

How the test version works: [step-3-editor-test.md](step-3-editor-test.md).

**Status: done on 2026-11-29** (the last entry below). The test was done on 2026-10-16, and the
thin host works. The extension (publisher `simply-wyvern`) shows
the live lecture in a panel whose code comes from the course's Pages site, follows the cursor,
updates on save, and saves a camera view into the slide as a text edit. Course CI publishes the
panel's code at `_lysark/editor/`. One change to the plan: the test goes straight to the
Marketplace, since the publisher exists, instead of first installing in vscode.dev from a local
HTTPS server.

- First result (extension 0.1.0, engine v2.2.0): in github.dev in Firefox the panel stayed empty
  (`NS_ERROR_DOM_COEP_FAILED`). The panel framed the site's editor page, which github.dev's
  cross-origin isolation forbids for a site that can't send the matching headers, as Pages can't.
- Second version (extension 0.2.0, engine v2.3.0): the panel's own page loads the runtime's files
  from the site with CORS, which isolation allows. Engine CI now checks this in Chromium and
  Firefox under the same isolation, and it was checked end to end in VS Code for the web with
  isolation on (`@vscode/test-web --coi`).
- Result (extension 0.2.1, engine v2.3.1): the author confirmed the preview and saving a camera
  view in github.dev and vscode.dev on 2026-10-16. (0.2.0 only passed a saved view to the panel
  on Ctrl+S, which github.dev's auto-save never triggers; 0.2.1 sends it at once.) The author
  also confirmed desktop VS Code the same day. Next in step 3: the scene file format (section 5).
- Scene files, step 1 (built 2026-10-19, released 2026-11-03): extension 0.3.0 is a plain host
  (read, list, edit, ask; messages version 3) and the editing runs in the panel, which also
  shows real images and saves views over unsaved typing; engine v2.4.0. Checked in engine CI and
  with the real extension in VS Code for the web against v2.4.0 and v2.3.1. How it works:
  [editor-host.md](editor-host.md). Release order: the extension first, then the engine tag.
- Scene files, step 2 (released 2026-11-04 as engine v2.5.0): named camera views in
  `scenes/<name>.yaml`, used as `camera: <name>`; V on such a slide updates the view in the scene
  file. Unknown slide keys are now build errors (decision 8). Engine v2.5.0, no extension change.
  How to write them: [scene-files.md](scene-files.md).
- Scene files, step 3 (built 2026-11-05, released 2026-11-09): Shift+V, "Save view as…", in the
  panel's own dialog and in Scene Actions…: only this slide, an existing view, or a new view,
  creating `scenes/<scene>.yaml` when the lecture has no scene file for that slide's scene. One edit across slides.md and the scene
  file; one Ctrl+Z undoes both (checked with the real extension in VS Code for the web). Engine
  v2.6.0, no extension change. [scene-files.md](scene-files.md).
- Scene files, step 4 (built 2026-11-06, released 2026-11-09): named poses in the scene file
  (`poses:`, a q list in joint order or a mapping of some joints), used as `joints: <name>` and
  as a trajectory's `from:`/`to:`. The build checks a list's length and the robot's joint limits
  (a table of each scene's joints, src/scenes/joints.ts, checked against the URDF files and the
  pendulum scene's constants). Engine
  v2.7.0, no extension change. [scene-files.md](scene-files.md).
- Scene files, step 5a (built 2026-11-06, released 2026-11-09): joint sliders in the panel (J),
  which move the robot at once, and P, which saves the joints moved where the slide's joints come
  from: the pose it names in the scene file, or its own `joints:` block. Saved poses go into the
  running deck in place. One engine change with it: a slide's own slider follows its joint when
  something else moves it (the joint sliders, the debug panel), so grabbing it never jumps.
  Shift+P (step 5b) and dragging the tool with IK (step 5c) follow. Engine v2.8.0, no extension
  change. [scene-files.md](scene-files.md).
- Scene files, step 5b (built 2026-11-07, released 2026-11-09): Shift+P, "Save pose as…", in the
  panel's dialog (shared with Shift+V) and in Scene Actions…: only this slide, an existing pose,
  or a new pose (a list of every joint), creating `scenes/<scene>.yaml` when the lecture has none.
  The slide keeps the pose it shows. Engine v2.9.0, no extension change.
  [scene-files.md](scene-files.md).
- Scene files, step 5c (built 2026-11-07, released 2026-11-09): with the joint sliders open, a ring
  at the robot's tool (arm, KUKA) drags the tool; inverse kinematics moves the joints, which P and
  Shift+P save. The arm's scene gains the position IK the KUKA's has (a small engine change).
  Engine v2.10.0, no extension change. [scene-files.md](scene-files.md).
- Scene files, step 6 (built 2026-11-09, released 2026-11-09): `objects:` in a scene file, written
  by hand: boxes, cylinders, spheres, coordinate frames and invisible points, placed with `at`
  and `rotate`, coloured with a `material` preset (a theme token each), and hung on another
  object or a robot anchor with `parent`. Each object is an anchor slides look at and label. The
  editor panel loads afresh when an object changes. Engine v2.11.0, no extension change.
  [scene-files.md](scene-files.md#objects).
- Scene files, step 7 (built 2026-11-09, released 2026-11-09): M in the panel shows a ring on each
  object; dragging it moves the object along the floor (with Shift, up and down), and a dot beside
  it turns the object about the vertical. Letting go writes only the numbers of `at` or `rotate`
  that changed into the scene file, and a new place for an object of the scene on screen,
  dragged or typed, goes into the running scene in place. Engine v2.12.0, no extension change.
  [scene-files.md](scene-files.md#moving-objects-in-the-editor).
- Scene-file steps 3 to 7 released (2026-11-09): engine v2.6.0 to v2.12.0 tagged, the course
  moved to v2.12.0, and the author tried them in github.dev on Baneplanlegging the same day: they
  work. A preview opened before Publish lectures had finished kept the old engine until the page
  was reloaded. Next: step 8, models from `assets/`.
- Scene files, step 8 (built 2026-11-09, released 2026-11-12): `model: <path>` makes an object a
  part from an STL file (binary or text) or a GLB without textures, with `unit: mm|cm|m` and
  `up: y|z` for what the file can't say. The path is from the lecture folder, as for images, and
  the file is in the lecture folder or the course's `assets/`, at most 5 MB (decision 9, section
  8). The model stands on `at` (the middle of its bounding box's underside) and takes its
  object's `material` preset. The build checks each file and builds it in once; only a lecture
  with models carries the code that reads them. The panel reads the same files through the host
  after the images, with the same checks, and names a model it can't show under "Models not
  shown:". The demo shows a bracket (STL, millimetres, z up) and a tray (GLB) on the table.
  Engine v2.13.0, no extension change. [scene-files.md](scene-files.md#models).
- Scene files, step 9 (built 2026-11-25, and the author's answers 2026-11-26; released
  2026-11-27; decision 10, decided 2026-11-25, confirmed 2026-11-26):
  `material: file` shows a GLB model in its own colours and textures. A GLB with textures and no
  `material:` line stops the build at its line, asking for `material: file` or a colour; on an
  STL it is an error; a colour leaves the file's look out, as before. Textures are PNG or JPEG
  inside the `.glb`, at most 2048 pixels on a side and 16,777,216 pixels per file in all (5 MB
  per file still); KTX2, WebP and AVIF, a blended or transmission material, and one more metallic
  than the `metal` preset without a metallic texture are refused with a message. A cut-out
  material (alpha clip) is shown, its shadow cut out too, and a mesh without a material is grey.
  The images load from the file itself
  into `<img>`s through `data:` addresses, with no request and no `blob:` address, so the
  released extension 0.4.0 shows them, and `dispose.ts` frees textures; `lysark check` now
  checks that every scene's GPU memory is freed (step 9a). The demo shows a textured marker box,
  a warning sign cut out to a triangle, and the tray in its own colours. Engine v2.14.0, no
  extension change.
  [scene-files.md](scene-files.md#a-glbs-own-materials-material-file). With it, decision 11 (the
  author, 2026-11-26): `limits: off` at the top of a scene file lifts the three size limits on
  its models (5 MB per file, 2048 pixels on a texture's side, the texture total), for
  presentations that aren't lectures, in the build, the panel and `lysark check` alike; every
  correctness check stays. The panel names a model over VS Code's own 32 MB per file read, and
  says whether its size stops the build.
  [scene-files.md](scene-files.md#limits-off-for-presentations-that-arent-lectures).
- Engine v2.5.1 (2026-11-04): the panel's hint says Ctrl+S updates the preview, and the errors
  for a duplicate slide id and for a scene returning after another scene name the slides, the
  line and what to change (what tripped the author up trying step 2).
- Engine v2.13.1 (2026-11-12): an anchor name that every JavaScript object already has
  (`constructor`, `toString`, `valueOf`, …) in a slide's `camera: lookAt`, in `anchored:`, or in a
  named view's `lookAt` threw an error in the running deck, and stopped V in the panel, instead of
  warning "unknown anchor". The runtime now looks only at the scene's own anchors, so such a name
  warns like any other misspelled one. (Written on 2026-11-09 as v2.11.1; released after step 8.)
- Engine v2.13.2 (2026-11-23): three small fixes, the proposals v2.13.1 left. A channel name that
  every JavaScript object has, in a slide's `joints:`, a widget's `bind:`, `idle:`, a trajectory
  or an anchored vector's `joints:`, threw or wrote onto JavaScript's own `Object` instead of
  warning "unknown channel"; the runtime now looks only at the scene's own channels and joints.
  An error in one frame no longer freezes the deck until the page is reloaded: the frame loop
  reports it once in the console and goes on. And while a view or pose is being saved, a second
  V, P, Shift+V, Shift+P or Scene Actions save says "A save is still on its way; try again in a
  moment." instead of nothing. No format change, no extension change.
- Extension 0.4.1 and engine v2.14.1 (built 2026-11-27, the engine tagged `v2.14.1` the same
  day and the extension on the Marketplace 2026-11-28; the author asked for both changes the
  same day). The preview opens on the slide the cursor is in, directly, instead
  of slide 1; ▷ on a preview already open keeps the slide it shows. Works with every engine from
  v2.3.0. A model over the 32 MB VS Code's editor reads is answered with its size, which the
  v2.14.1 panel says ("is 41.2 MB, more than the 32 MB VS Code's editor reads per file");
  without it (extension 0.4.0), the v2.14.0 words. The message version stays 3, so the two can
  be released in either order. [slide-navigation.md](slide-navigation.md),
  [editor-host.md](editor-host.md).
- Extension 0.4.2 (on the Marketplace 2026-11-29; the author asked for it on 2026-11-28,
  from the review of 0.4.1). The preview follows the cursor into a slide just typed: with the
  cursor in a slide the panel doesn't have yet (new, or changed and not saved), Ctrl+S and ▷
  start the panel on that slide instead of the one it showed, unless a slide was chosen in the
  panel since. ▷ on an open preview still keeps the slide you went to in the panel. Its review
  found that a second Ctrl+S while the panel loads lost the slide: fixed, and a cursor move made
  meanwhile is followed once the new page has started. No engine change: it works with every
  engine from v2.3.0, the course's v2.14.1 included. [slide-navigation.md](slide-navigation.md).
- Extension 0.4.3 (on the Marketplace 2026-11-29; the author said yes on 2026-11-29). It
  fixes an older bug, there since 0.2.0: a second Ctrl+S while the panel loaded afresh could
  start the deck a slide off, if the first save had added or removed a slide above the one shown.
  No engine change. [slide-navigation.md](slide-navigation.md), "The panel's slide across a
  reload".
- `SETUP.md` rewritten for the extension (2026-11-29, course repo): github.dev with nothing
  installed, or desktop VS Code with a clone and Git but no Node, then the preview's gotchas
  (click in the panel before its keys, Ctrl+Z in the file's text, Save All before committing),
  and `npm run dev` as an optional preview without the internet. Editor item 5, adding assets in
  the panel, is parked in section 7 (the author, 2026-11-29). Section 5's live preview is built
  as the panel following the cursor and updating on Ctrl+S; preview as you type and a click in
  the panel moving the cursor wait in section 7 with slide editing (2026-11-09). **Step 3 is
  done (2026-11-29)**, and with it the work order's steps. Next were section 7's editor panel
  aids (H, C), which the author asked for once the scene-file steps were done; from 2026-11-30
  they are steps 4 and 5 of the proposed steps below, and the suggested A and the engine version
  in the hint stay in section 7, with the rest that waits for a lecture that needs it. Step 1's
  deferred check, a second computer set up from `SETUP.md` alone, now covers both ways and still
  waits for a second computer.

### Steps 4 to 19: Lysark for others (proposed 2026-11-30)

The author's goal 6 (section 2). The steps, the decisions behind them and the facts they rest on
are in [lysark-for-others-proposal.md](lysark-for-others-proposal.md); the author asked on
2026-11-30 for the list to be worked from step 4, and what is built is listed below.
In short: 4, the 16:9 stage (engine half); 5, the panel's 16:9 toggle and H; 6, layouts (two
columns, then the 3D view in a region); 7, course plumbing and the theme (an easy level and
`custom.css`); 8, logo and loading; 9, links, YouTube, video and audio; 10, renderer settings;
11, the robotics folder; 12, the scene catalogue; 13, the feature hook (camera, anchored labels,
`idle:`; trajectories in robotics); 14, registries; 15, named looks; 16, the public API; 17,
course scenes; 18, course widgets and scripts; 19, a template repo. The editor panel aids in
section 7 (H, C) are steps 4 and 5.

Built on the night of 2026-11-30, as the author asked before going to bed ("Start at point 4 and
work your way down the list"), each step with its own note; the engine is not tagged, so the
course stays on v2.14.1 until the author tries it and says yes:

- 4, the stage, and 5, H and C in the panel: [stage.md](stage.md).
- 6, layouts: a misspelled `layout:` is an error, columns, and `layout: split`:
  [layouts.md](layouts.md).
- 8, the logo: the tab icon, a start-up screen and a loading indicator: [logo.md](logo.md). The
  logo's place on slides waits for step 7's course setting file.
- 9, its first part: links, and a YouTube video as a linked thumbnail: [links.md](links.md).
  Video and audio wait for the author's yes to the offline check's `blob:` exception, and for
  step 7's course setting file (the size limit).
- 11, the robotics folder and its import test: [robotics.md](robotics.md).

Released as engine v2.15.0 with extension 0.4.4 (its panel loading pages show the logo) on the
author's yes, 2026-11-30. Their answers the same morning: the easy theme is a YAML file, one
course setting file `lysark/course.yaml`, and yes to the offline check's `blob:` exception for
video; step 7 is next.

- 7, its first part (2026-11-30): a course's own folder `lysark/`, and in it the course setting
  file `course.yaml` with the language of the engine's words; the editor runtime built with the
  course's files; course CI rebuilding on a change there; the engine's test course in engine
  CI: [course-files.md](course-files.md).
- 7, its second part (2026-11-30): the theme, `lysark/theme.yaml` (colours and fonts by name,
  checked by the build, and the PDF's colours) and `lysark/custom.css`; the token names reviewed
  (each theme name is its CSS token), and the plots' labels in the theme's font. Step 7 is done:
  [course-files.md](course-files.md). Released as engine v2.16.0 on the author's yes
  (2026-11-30), with the fix for `lysark dev` and the start-up screen ([logo.md](logo.md)); the
  extension stays 0.4.4.
- 8, its last part (2026-11-30): a course's logo, `lysark/logo.svg`, in the lower right corner of
  every slide, the author's choice: [course-files.md](course-files.md).
- 9, its second part (2026-12-02): video and audio built into the lecture file, in pieces the page
  joins into a `blob:` when a slide shows them, within the course's `media-limit` (100 MB by
  default): [media.md](media.md). Step 9 is done.
- 10 (2026-12-02): the renderer's settings, tone mapping, exposure, shadows and the pixel-ratio
  cap, for a course in theme.yaml and for a scene in its scene file:
  [render-settings.md](render-settings.md).
- 12 (2026-12-02): the scene catalogue, a description beside each engine scene (its joints with
  their limits and its anchors) in place of the compiler's fixed tables; `lysark check`
  compares each running scene with it, and engine CI checks a lecture that runs every engine
  scene: [scene-catalogue.md](scene-catalogue.md).
- 13 (2026-12-02): the feature hook. The camera, anchored labels and `idle:` are general
  features that start and stop with each slide; a slide's widgets are built by type; trajectories
  and their six widgets are robotics' own, a module that comes with the lecture's deck. The
  robotics boundary list goes from 11 to 4, and a check lecture for trajectories runs in engine
  CI: [features.md](features.md).
- 14 (2026-12-02): the registries. Layouts, slide keys and widget types are lists the engine and
  its modules fill; robotics is a module with a compile, a page and an editor half; plot is
  described in yaml, as course widgets will be; a lecture's file carries only the modules and
  widget builders its slides use. The robotics boundary list is empty:
  [registries.md](registries.md), [widgets.md](widgets.md).

Released as engine v2.17.0 on the author's yes (2026-12-02): the course logo, video and audio,
and the renderer's settings; the extension stays 0.4.4. Released as engine v2.18.0 on the
author's yes (2026-12-02): steps 12 to 14, robotics as a module; the extension stays 0.4.4.

- 15 (2026-12-02): named looks. `look:` is a render setting, for a course in theme.yaml or a
  scene in its scene file; `toon` (flat bands of light) and `outline` (a dark line around each
  solid thing), alone or together as `toon outline`. A look draws in one place, changes the
  scene only while a frame draws, and frees what it made with the scene; `lysark check` now
  counts the shader programs a scene leaves. The 3D view reads its colours so three.js can, and
  the scenes' lights and the pendulum's parts take theirs from tokens. A check lecture for the
  looks runs in engine CI: [looks.md](looks.md). Released as engine v2.19.0.
- 16 (2026-12-03): the public API. `lysark/api` (`src/api.ts`, an `exports` entry) is the door
  for code outside the engine core, with the engine's own three.js; robotics reaches the engine
  only through it and an internal door for its compile and editor halves, and a test holds it
  to that. The exported names are pinned by a test, and the versioning rule is written down.
  How course code is type-checked was a proposal for the author, decided on 2026-12-03 and built
  with step 17: [api.md](api.md). Released
  as engine v2.19.0 (2026-12-03), with step 15 and the fixes of the step 13 and 14 proposals,
  on the author's "Tag and push as you feel"; the extension stays 0.4.4.

Released as engine v2.20.0 (2026-12-03), after the author's answers to step 16's list (section
8): the dependency updates, katex 0.19.1, a playing trajectory holding the end of its leg in the
PDF (`EngineHost.printing`, a minor tag), and the course-code rule held by a test; the extension
stays 0.4.4.

Released as engine v2.21.0 (2026-12-03), after the author's answers to the proposals (section
8): every channel has a default, so a slide looks the same however it is reached; idle holds
still in the PDF; and the channel names slides use are checked when they are built, with
agilus-duo's ghost joints in its description (`channels:`). A minor tag: the engine now fills a
scene's `defaults`, which the type has always declared writable ([api.md](api.md)); the
extension stays 0.4.4.

- 17, its first part (2026-12-03): a course's own scenes, `lysark/scenes/<name>.ts` with its
  description beside it, written against `lysark/api`; a course's scene with an engine scene's
  name takes its place with a build warning; one three.js, the engine's, for course code too,
  which `lysark check` now holds a lecture file to; the test course's own scene, `cart`, in
  engine CI: [course-scenes.md](course-scenes.md).
- 17, its second part (2026-12-03): a scene that fails (its build throws, rejects or waits more
  than 20 s; its restore or serialize throws) leaves its slide shown without it, with a note
  saying why, rather than the scene before's picture over an empty view; one that couldn't be
  built or restored isn't tried again until the page loads again, one that couldn't be put away
  is; `lysark check` and the PDF export stop on it; engine CI checks it
  on a course of its own, `test/failing-course`: [course-scenes.md](course-scenes.md), "A scene
  that fails".
- 17, its third part, first half (2026-12-03): the sweep frees what every kind of three.js object
  holds on the GPU, and `lysark check` counts every WebGL object left on a slide without a scene,
  which found a three.js 0.185 leak (a point light's shadow depth) the engine now frees; the test
  course's `parts` scene has one of every kind: [course-scenes.md](course-scenes.md), "Freed and
  counted".
- 17, its third part, second half (2026-12-03): `lysark check` fails a scene that leaves
  something running or added when the deck leaves it (a frame loop, interval or timeout of its
  own, a window or document listener, an element in the page, an object in the 3D world), and
  text drawn into a texture. A scene stops and starts what it runs in `serialize()` and
  `restore()`, which the engine now calls whatever `serialize()` returned. Engine CI checks a
  lecture for each on the failing test course, and a scene that puts away what it starts:
  [course-scenes.md](course-scenes.md), "What else a scene leaves".
- 17, its fourth part (2026-12-03): the files a course's scene brings, with `?inline` (bytes) or
  `?raw` (text), at most 5 MB each, never as an address; a model (.glb, .stl) checked as a scene
  file's and read with `loadModel`, which the API now hands out, rather than three.js's loaders:
  [course-scenes.md](course-scenes.md), "Files a scene brings". After its review, the check
  follows the course's own code a scene imports, through links too, and refuses what the code asks
  for with no import (`import.meta.url`, a worker, `import()`); a model a scene brings isn't
  checked for its look on the stage, which its code owns.
- 17, its fifth part (2026-12-03): a course's scene code type-checked, if the course wants: the
  engine commits declarations for `lysark/api` (`types/`, made by `scripts/api-types.mjs`, held
  to `src/` by a test) and gives `tsconfig.course.json` to extend; a course installs `typescript`
  and `@types/three` itself and runs `npx tsc`. Engine CI does it on the test course, installed
  as a course is: [api.md](api.md), "How course code is type-checked".

Released as engine v2.22.0 (2026-12-04), step 17 in its five parts with what the reviews of each
found, on the author's "Tag and push as you feel". A minor tag: `lysark/api` adds `loadModel`
and `Features`' `moving()`, and the package's exports give TypeScript the API's declarations (`types/`) and add
`tsconfig.course.json`; the extension stays 0.4.4.

- 18, its first part (2026-12-04): a course's own widgets, `lysark/widgets/<name>.ts` with a
  `.yaml` beside it that describes it as plot's does. One with the type of an engine widget
  (plot, the slider or one of robotics' six) takes its place, with a warning in the build. A
  widget whose builder, `onFrame` or `dispose()` throws no longer takes its slide or the other
  widgets with it, and the error names it; the files its code brings are held to a scene's
  rules. The test course's `gauge` shows the cart's place, which engine CI checks:
  [course-widgets.md](course-widgets.md). Its second part: `lysark check` says what a widget's
  code leaves behind on a line of the widget's, apart from the scenes' (course-widgets.md, "What
  a widget leaves"). Course and lecture scripts wait for the author's answers to the questions in
  handover.md, "Proposals (not built)" (answered later the same day, section 8: course scripts
  only).

Released as engine v2.24.0 (2026-12-04), step 18's first part with what its two reviews found, on
the author's "Tag and push as you feel". A minor tag: `lysark/api` adds `parseBinding` and
`readField` with their types, `WidgetBuilder` takes any spec with a `type`, and
`WidgetBuilders.add` takes `replace`; the extension stays 0.4.4. Its second part, with what its
two reviews found, is engine v2.25.0 (2026-12-04): a minor tag, as `lysark check` says more and
no lecture's file changes.

- After step 18's second part (2026-12-04), the first built of the author's answers given after
  engine v2.25.0 (section 8): `lysark pdf` stops on a widget's error, naming the widget's slide,
  as it stops on a scene's ([course-widgets.md](course-widgets.md), "A widget that fails").

Released as engine v2.26.0 (2026-12-04), with what its two reviews found, on the author's "Tag
and push as you feel". A minor tag: `lysark/api` doesn't change, and `lysark pdf` stops only on a
lecture `lysark check` already fails; the extension stays 0.4.4.

- The second (2026-12-04): the limit of 2048 pixels a side is read only for an image a texture
  three draws names, as the total already counted only those ([scene-files.md](scene-files.md),
  "Models"). From its review, mine: an image a loaded material names, drawn or not, may still be
  at most 16384 a side, as the browser opens it and Chromium can't open one of 2^29 pixels or
  more; it never refuses what the old limit passed, and `limits: off` lifts it with the side limit.

Released as engine v2.27.0 (2026-12-05), with what its three reviews found, on the author's "Tag
and push as you feel". A minor tag: `lysark/api` doesn't change, and the build passes every model
it passed before; the extension stays 0.4.4.

- The third (2026-12-05): the PDF export's own clock, so every export of a deck makes the same
  pages ([pdf-clock.md](pdf-clock.md)). Where it goes past the proposal, mine, each needed for the
  demo's pages to be the same: a slide's motion steps once its content is in place, until the
  next slide is entered, not `goTo`; the clock's time stands still in frames that don't step; a
  slide that never settles holds after 4 s; only the held state is drawn, so an export takes
  about as long as before; the PDF has no date in it; and the `?theme=print` preview runs on the
  clock too, so it shows what the PDF will. `scripts/check-pdf-same.mjs` checks it, on the demo in
  engine CI.

Released as engine v2.28.0 (2026-12-05), with what its review found, on the author's "Tag and push
as you feel". A minor tag: `lysark/api`'s types don't change, only what their comments say of the
print theme (api.md); every lecture's file changes in the print theme only, and the classroom
deck is as before; the extension stays 0.4.4.

- The fourth (2026-12-07): course scripts' first part, step 18's other half
  ([course-scripts.md](course-scripts.md)). A script is `lysark/scripts/<name>.ts`, a `Script`
  from `lysark/api`, with `<name>.yaml` beside it naming the joints it drives and its settings; a
  slide runs one with `script:`, checked against it. One engine feature runs it: started as its
  slide is entered, given each reveal step and frame, stopped as the slide is left, with the
  joints and gains the next slide set put back after its `stop()`; held as a widget is when it
  fails. Where it goes past the six answers, mine, is listed in handover.md. Its second part,
  `lysark check` naming what a script leaves behind, is next.

Released as engine v2.29.0 (2026-12-07), with what its review found, on the author's "Tag and push
as you feel". A minor tag: `lysark/api` adds `Script`, `ScriptEntry` and `ScriptSpec`, and
`CompiledSlide` has the slide's `script` (api.md); a lecture without a script makes the same PDF
as before, from the same exporter; the extension stays 0.4.4. With it, mine, a fix of the third:
the PDF export has Chromium draw the page itself on the CPU, where on the GPU the floor grid
behind a slide without a scene came out a colour level apart now and then, so two exports could
still differ ([pdf-clock.md](pdf-clock.md), "The page's own pixels").

- The fifth (2026-12-07): course scripts' second part, `lysark check` naming what a script's code
  leaves behind on a line of the script's own, apart from the scenes' and the widgets'
  ([course-scripts.md](course-scripts.md), "What a script leaves"). Where it goes past widgets'
  part, mine, each from its design's review: the check leaves a script's slide from its first step
  too, stepping it back after entering it backward (the lecture's last slide before it is left),
  as ← leaves it in class; and a failing GPU line, in a lecture with a widget or a script, ends
  saying one may have left it, as the scenes' lines do. Not built, a proposal: naming the objects
  a script leaves in its own scene.

Released as engine v2.30.0 (2026-12-07), with what its review found, on the author's "Tag and push
as you feel". A minor tag: `lysark/api` doesn't change, and no lecture's file does, only `lysark
check`. What a script leaves is said on a line of its own, and a script is left from its first
step too, so a lecture whose script fails, or leaves something, only there now fails the check, as
it would in class; one without a script passes or fails as before. The extension stays 0.4.4.
Step 18 is done.

Step 19, a template repo and API docs, started on 2026-12-14 without a second course, on the
author's "lets go to the next step" (the decisions it needed are in section 8). It goes in small
changes, each landed on its own:

1. The engine's first `README.md`: what Lysark is, the two kinds of repo, how a course starts,
   what a lecturer reads, the `lysark` command, what it needs, and the licences. With it, the
   docs a newcomer would trust were corrected where they said something false today (most in
   lysark-design.md sections 3 to 9, this document's sections 3, 4 and 7, step-1-split.md and
   the proposal's work order), and the KUKA model's source and licence are now written down
   (`src/robotics/assets/agilus/README.md`: KUKA's `kuka_robot_descriptions`, Apache License
   2.0; mine, found while writing the README's licence, as nothing in the repo said where those
   files came from). Built 2026-12-14.
2. A `template/` folder in the engine: a course's files with no names in them, and a first
   lecture, held to the engine by `template.test.ts` ([template.md](template.md)). Built
   2026-12-14; the release routine moves its pin with the version (step-1-split.md).
3. An engine CI check that makes a course from `template/`, as a course installs the engine, and
   builds, checks and publishes it, with the versioning rule's new part (section 8, 2026-12-14)
   written into api.md. Built 2026-12-14 (`scripts/check-template.mjs`, template.md).
4. A reference for `slides.md`: every slide key, the widget types and their keys, the engine's
   scenes with their joints and anchors, each held to the code by a test. Built 2026-12-14
   ([slides.md](slides.md), held by `slides-doc.test.ts`); the compiler's and robotics' lists of
   the keys a setting or a widget takes are exported for it, and what the build lets through
   that it might not is a proposal in the handover.
5. A reference for `lysark/api`, one entry per export, held to `src/api.ts` by a test, with the
   colour rule and the test course's cart scene moved to tokens of its own. Built 2026-12-26:
   the test course's two scenes read `--cart-*` and `--parts-*`, which its `custom.css` sets,
   with `theme-tokens.test.ts` holding the test course and the template to the colour rule; and
   [api-reference.md](api-reference.md), held by `api-reference.test.ts` to the declarations a
   course is type-checked against, with the colour rule in its `themeColor` and `sceneColor`.

The five are released as engine v2.31.0 (2026-12-26), a minor tag and the first with `template/`
in it: `lysark/api` doesn't change, and src/ only in comments and in the compiler's and robotics'
lists of keys, exported for the slides.md test.

Then the author makes `adamleon/lysark-course-template` from `template/`, turns on its Pages and
runs its Update engine, and makes one course from it to try it end to end.

## 7. Postponed

Each item waits until a real lecture needs it. Details are in the archived review notes, except
where noted. From 2026-11-30, the proposed steps 4 to 19 (section 6) schedule several of them
(the editor panel aids H and C, the theme file, video and audio, lecture scripts, and stylized
shading from rendering); adding assets in the panel stays parked. The panel aids, the theme file,
video and audio, stylized shading (step 15's looks) and course scripts (step 18) are built
(section 6).

- **Live mode:** present from source compiled in the browser, so fixes appear in seconds instead
  of about two minutes. Build it only if the CI delay hurts in practice. The extension's preview
  already compiles in the browser, so live mode would cost little more. It would project something
  other than the student file, so building it reverses the same-bytes decision in section 8. New in
  this document.
- **Lecture scripts:** TypeScript files with start, frame, and stop functions, which run when a
  step is entered, on every frame, and when it is left. They replace the planned
  `onEnter`/`onLeave` hooks, and with them lecture-specific code moves out of the engine. *Built
  as course scripts in step 18 (engine v2.29.0, [course-scripts.md](course-scripts.md)):
  `lysark/scripts/<name>.ts`, run by a slide's `script:`. A lecture's own scripts, in its folder,
  wait for a course that wants code tied to one lecture (the author's answer 2, section 8,
  2026-12-04).*
- **Authoring format additions:** `scene` blocks tied to reveal steps, labels as state, TikZ-style
  label placement, widgets placed in the text flow.
- **Theme file:** color roles shared by text, math, plots, and 3D, and removing the remaining
  hardcoded colors. The print variant is not postponed; it is part of step 2. *The engine
  scenes' remaining colours (the stage's lights and the pendulum's parts) moved to tokens in
  step 15 (2026-12-02); the robots' colours are in their model files and stay there.*
- **MP3 audio**: refused until it has been tried in Firefox ESR. Video and audio themselves are
  built into the lecture file (2026-12-02, [media.md](media.md)), within a limit of 100 MB per
  lecture; a higher limit waits until an 8 GB laptop and Safari have been tried.
- **PDF and browsers:** vector PDF; running the offline check in Firefox and WebKit as well as
  Chromium (cheap to add once the course CI exists).
- **Rendering:** stylized shading, adaptive quality, a lighter KUKA base against the dark ground,
  GLB meshes to shrink the offline file. *Stylized shading is built as step 15's named looks,
  toon and outline (2026-12-02, [looks.md](looks.md)).*
- **From the archived `ideas.md`:** plots with static data on scene-less slides; an overlay-only ticker so
  animated widgets keep running on scene-less slides; curves whose parameters sliders change.
- **Editor panel aids** (asked for by the author on 2026-11-09, after trying scene-file steps 3
  to 7 in github.dev). *H and C are built (2026-11-30, steps 4 and 5 of section 6,
  [stage.md](stage.md)); VS Code keeps them across the panel's reloads, checked in VS Code for
  the web. The suggested A and the engine version in the hint stay here.* They help while
  working in the panel, write no file, and never reach the student file. They wait until the
  scene-file steps are done, not for a lecture to need them, and each is its own small change.
  Like V, J and M, their keys work after a click in the panel, and each has a Scene Actions…
  entry too. The panel should remember them across its reloads (VS Code keeps a panel's state).
  - *Hide the slide text* (H): hides the slide's text, math, images, widgets and plots in the
    panel, so the whole 3D view shows. The labels in the scene, the slide counter and the
    editor's own panels stay. The text is made invisible rather than removed, so it keeps its
    place and the view can be turned over it. The hint says while the text is hidden, since a
    view saved then can put the robot where the text will be. Panel runtime only
    (`src/editor/runtime.ts`); hours of work.
  - *Classroom shape* (C): the deck on a fixed 16:9 stage, scaled to fit the panel with bars
    around it, so the text wraps and the view frames as on the projector. Off by default. It
    replaces the always-on 16:9 proposal in step-3-editor-test.md. The deck has no stage today
    (it fills the window), so a small engine change comes first: the 3D view and the anchored
    labels size from their container instead of the window, the sizes in `src/styles.css` given
    in `vw` follow the stage, and plots follow size changes. That ships to students, so the
    student file must look the same afterwards (check the PDF export and phone browsers). The
    panel then scales the deck with a CSS transform and corrects the orbit speed for the scale.
    The stage is 1600×900, the PDF export's size, until the classroom is measured: the docs
    assume the projector is 16:9, and its size in CSS pixels (`innerWidth × innerHeight` of the
    student file fullscreen on the classroom PC) is recorded nowhere. About one step.
  - Suggested with them, not asked for: *every reveal step at once* (A), since each save that
    reloads the panel starts the slide at its first step again (the engine's `showAllFragments`,
    which the PDF export uses); and the engine version in the panel's hint, so a preview still on
    an older engine (as on 2026-11-09) is easy to spot.
- **Slide editing in the panel** (2026-11-09, after the author asked how much of PowerPoint the
  panel could do): [slide-editing-proposal.md](slide-editing-proposal.md). Its future proposals
  fit the confirmed intent (slide text stays text): slide text updated in place, a click in the
  panel jumping to the text, preview as you type, undo from the panel. Visual editing of slides
  (a slide sorter, a layout picker, editing on the slide) goes against section 8's "No full visual
  slide editor" and is at minimum priority.
- **Adding assets in the panel** (section 5, editor item 5; parked by the author on 2026-11-29):
  pick a model from the lecture folder or `assets/` in the panel and have it written into the
  scene file as an object. Today a model is an object written by hand in the scene file: its
  name, a `model:` path and, as the file needs, `unit:`, `up:` and `material: file`
  ([scene-files.md](scene-files.md#models)). M then places it with the drag handles, so the panel
  would save little until a lecture uses many models.
- **Scene hooks** (step 17, 2026-12-03): a scene's own code on each frame, run by the engine's
  frame loop. A scene that moves by itself beyond its channels (a fan that turns) has a frame loop
  of its own today, which it stops in `serialize()` and starts in `restore()`
  ([course-scenes.md](course-scenes.md), "What else a scene leaves"). That works, but the engine
  doesn't know the scene moves: it gives the scene no time step, doesn't wait for it to settle
  before showing labels, and the PDF export shows it wherever it is. A hook would give it the
  engine's time step and a say in settling. The likely way is step 18, a course's widgets and
  scripts: a feature already has `frame` and `moving()`, and its type is in `lysark/api`, so
  letting a course add its own features (registries.md, "Not now") covers it, rather than a new
  `SceneInstance` method. Waits for a lecture that needs it. *Step 18 gave part of it, with
  scripts rather than course features: a course's script gets the engine's time step each frame
  and, if it drives joints, its slide counts as moving, but only on a slide that runs it
  ([course-scripts.md](course-scripts.md), "Writing one"). A scene's own code still has no hook,
  and a course can't add a feature ([registries.md](registries.md), "Not now").*
- **What `lysark check` can't see a scene leave** (step 17, 2026-12-03): the check watches
  frame callbacks, timers, listeners on the window and the document, and elements directly in the
  head, the body and the stage's layers ([course-scenes.md](course-scenes.md), "What the check
  can't see"). Two ways to see more, each measured on the demo and the lectures before it lands.
  First, timeouts by scene: the timer wrapper notes the scene whose code set a timeout, and a run
  after that scene was put away counts whenever it comes, so a one-shot timeout a scene leaves
  fails on every machine, not only when it runs out in the second the check watches. Which scene
  that is, the scene manager says: not its active scene, which it sets only once a scene's
  `build()` and `restore()` have run, but the scene it is building, bringing back or showing,
  an async build's continuation included (the check goes one slide at a time, so there is one).
  Second, a wider net: elements in `<html>` beside the head and the body, listeners on any event
  target (`matchMedia(…)`, `visualViewport`, `document.fonts`), and observers. Waits for a scene
  that leaves one of these, or the author's yes.
- ~~**Versioning the type check**~~ (step 17, 2026-12-03): the third way, the author's yes
  (2026-12-04, section 8; [api.md](api.md), "The versioning rule"). How the engine's tags cover what a
  course's type check uses besides `lysark/api`'s declarations: `tsconfig.course.json` and the
  TypeScript and `@types/three` versions the engine names ([api.md](api.md), "How course code is
  type-checked"). `@types/three` is released on its own: 0.185.1 to 0.185.4 came after three.js
  0.185.1, the engine's, with no three.js release between, so the three.js rule (section 8),
  which reads three.js's migration guide, doesn't judge it. An update of it that narrows a type
  the API hands out (an option of three's gone from its types, say) also reads as a change to
  `lysark/api`, a major tag by the API's rule, though the code runs as before; the way chosen
  here says which rule wins. Three ways: a change that can fail a course's check on code that
  passed (a stricter setting, a TypeScript whose release notes list a breaking change, a
  narrowed type) is a major tag; or the type check is outside the promise, as the build applies
  none of it, and the release note names each change; or the second, with `@types/three` moved
  only when three.js moves, to the newest `@types/three` for it, so its changes come in a tag
  the three.js rule already judges. I'd take the third: TypeScript lists breaking changes in
  nearly every release, so the first makes most TypeScript updates major for something that
  changes no lecture, and a course moves its own TypeScript only when it runs the install line
  again; and the types of what the API hands out then change only in a release that says
  three.js changed.

## 8. Decisions

Decided by the author:

- Godot is rejected: it needs a separate export per OS, has no built-in LaTeX, makes PDF export
  custom work, and requires installing the editor.
- Presenting needs no login and no token.
- Course repos are public.
- The projected file and the student file are the same bytes.
- The visual editor is a VS Code extension that works in github.dev, so visual edits can be made
  from any computer.
- The extension is published publicly on the VS Code Marketplace, since github.dev can install it
  no other way (section 5).
- The first course repo is `adamleon/ais2105-lectures`.

Proposed in this document and confirmed by the author on 2026-10-13, at the start of step 1:

- Lysark never handles GitHub logins or tokens; editing uses GitHub's own editors.
- The extension is a thin host that loads the engine from the course's Pages site, if step 3's
  test shows that works. It did (2026-10-16), by loading the files with CORS rather than framing
  a page.
- Writing lectures needs no npm once the extension exists.
- No full visual slide editor. Slide text stays text; only the 3D scene gets visual editing.
- One engine repo, not one repo per engine module.
- Scene files are YAML, and scene state carries forward from slide to slide.

Confirmed by the author on 2026-10-16, all as recommended in
[scene-files-proposal.md](scene-files-proposal.md):

- A slide writes a view or pose name where it writes values today (`camera: oversikt`,
  `joints: q0`, `from: q0`), never both on one slide.
- V on a slide that names a view updates that view in the scene file, with a banner listing every
  slide that changed; Shift+V offers "only this slide".
- The scene file's words: `base`, `views`, `poses`, `parent`, `at`, `rotate`, `material`.
- A pose is a q list in joint order, or a mapping for some joints only.
- No start state per scene run for now.
- The editing code lives in the panel; the extension becomes a plain host (read, list, edit,
  ask), so new editor features arrive with the engine.
- Objects: height is the middle number (y up, as in `camera:`), `at` is the middle of the
  underside, turns are in degrees, colours are named presets.
- A misspelled top-level slide key becomes a build error, from the step that adds named views.

Confirmed by the author on 2026-11-09, all as recommended in
[scene-files-proposal.md](scene-files-proposal.md) (decision 9, models, before step 8):

- An object's model is written `model: <path>`, with `unit: mm | cm | m` (default m) and
  `up: y | z` (default y), allowed only with `model`.
- A model's path is from the lecture folder, as for images, and the file is in the lecture folder
  or `<course>/assets/`.
- A model file is at most 5,000,000 bytes on disk; no total per lecture for now.
- The course repo gets a small commit of its own once it runs v2.13.0: `.gitattributes` (`*.stl`
  and `*.glb` binary) and a README paragraph on models.

Decided by the author on 2026-11-25 (decision 10 in
[scene-files-proposal.md](scene-files-proposal.md), textured models, before step 9):

- A model keeps its file's look (its materials: colours and textures) only with
  `material: file`. Without a `material:` line a model gets the preset, and a GLB with textures
  stops the build, saying to write `material: file` or a preset. `material: file` on an STL is an
  error; on an untextured GLB it keeps the file's colours. A preset leaves the file's look out.
- A texture larger than 2048 pixels on a side is refused, naming the image and its size; the
  5,000,000-byte limit per model file stays, textures included.
- Accepted with it: PNG and JPEG textures inside the `.glb` only (KTX2, WebP and anything else
  refused), loaded without a network request or a `blob:` fetch, so the released panel shows
  them with no extension release.

Confirmed by the author on 2026-11-26, with answers to step 9's questions (decision 10 in
[scene-files-proposal.md](scene-files-proposal.md)):

- "Refuse textures" meant textures over 2048 pixels on a side, as built, not every texture.
- A file's textures may have at most 16,777,216 pixels in all, four 2048 × 2048 textures' worth
  (about 90 MB of GPU memory), read from the same headers; the message names the file, the total
  and the limit. Built first counting each image its materials use once; after the answers'
  review, each copy the graphics card holds counts (an image read with other filters or wraps,
  or as data apart from a colour, is uploaded again): decision 10, confirmed by the author on
  2026-11-27. Released as engine `v2.14.0` (2026-11-27).
- Cut-out materials (alpha mode MASK, Blender's alpha clip) are allowed, their shadows cut out
  too; blended ones (BLEND) stay refused, with a message that names alpha clip.
- A mesh without a material is grey, the `grey` preset, as Blender shows it.
- `--use-angle=swiftshader` for headless Chromium on Windows (scripts/browser.mjs) is approved.

Decided by the author on 2026-11-26 (decision 11 in
[scene-files-proposal.md](scene-files-proposal.md), "a config which disables all size limits? its
not useful for lectures, but could be used for other types of presentations or just testing";
then "go for a, limits: off"):

- A scene file may say `limits: off` at its top. It turns off the three resource limits for the
  models of that file's objects (5,000,000 bytes per file, 2048 pixels on a texture's side,
  16,777,216 texture pixels per file) and nothing else: every correctness check stays, the
  model's size between 1 mm and 10 m included. `off` is the only value; anything else is an error
  at its line. The build, `lysark check`, the panel and course CI share the one rule. Lectures
  keep the limits.

Decided by the author on 2026-11-29, and the video plan and YouTube on 2026-11-30, for goal 6
(section 2; [lysark-for-others-proposal.md](lysark-for-others-proposal.md), "The author's
decisions"):

- Custom renders: renderer settings and named looks are needed; render code or content blocks a
  course writes itself are wanted too, but may be skipped if hard to build, hard to use or slow to
  make, with the code made ready for them where that is worth it.
- Robotics becomes a module inside the engine repo. The general engine keeps the motion code (PID
  and spring-damper), the camera, anchored labels, `idle:`, joints and poses as generic channels,
  and the pendulum; robotics gets URDF, IK, the robot scenes, trajectories and their widgets.
- Video and audio are embedded in the lecture file, stored in pieces; the size limit is a
  setting, 100 MB per lecture by default, that a course can raise or switch off.
- Themes have an easy level (named colours and fonts) and an advanced `custom.css` at the user's
  own risk.
- Course scenes and widgets come before lecture scripts. The engine stays where general features
  are developed, and it opens an API so others can write their own scenes without a pull request;
  on changing the rules beyond that, the author said "no-ish" (confirmed on 2026-12-03, below).
  The order of the visible features before course code is proposed, not decided.
- Other lecturers' course repos are assumed public for now (the author: "I don't know yet").
  Private stays possible without a rewrite as long as these rules hold from now on: anything
  specific to GitHub Pages lives in course CI, never in the engine; where the panel loads the
  editor from stays one setting, as it is today; course code stays a separable part of the editor
  build.
- A YouTube video is a link with a thumbnail (2026-11-30): a player in the downloaded file can't
  play, since YouTube needs the page's address.

Decided by the author on 2026-12-03, answering the list from step 16 (docs/handover.md):

- Course code: "I want users that develop a course to be able to make code for their own scenes,
  widgets and scripts. But when I develop, it should be placed in the lysark repo, exposing api
  needed as if users could have made it for their course." So a course repo may hold scene,
  widget and script code (steps 17 and 18); nobody has to. The author's own scenes, widgets and
  scripts stay in the engine repo, and use `lysark/api` as a course's code would; what they need
  is added to it, never reached around it. What robotics still takes from the internal door
  (its compile and editor halves) is the list of what a course can't do yet ([api.md](api.md)).
- How course code is type-checked: left to me ("Choose yourself"). The engine commits
  declarations for `lysark/api`; a course that wants its code checked adds `typescript` and
  `@types/three` itself; writing lectures still needs nothing installed. Built with step 17,
  against the test course's first scene code ([api.md](api.md)).
- An update of three.js is a major tag when its migration guide lists a removal or a change in
  what the engine's three.js hands out, otherwise a minor tag ([api.md](api.md)).
- Yes to the dependency updates: vite 6.4.6, markdown-it 14.3.3, vite's postcss, nanoid and
  source-map-js, and vitest 4.1.12 in one change; then katex 0.19.1 on its own, with a check of
  the maths in the PDF.
- In the PDF a trajectory that plays shows the end of its leg ([features.md](features.md),
  "In the PDF").

Decided by the author on 2026-12-03, late morning, answering the proposals in docs/handover.md
("B stands … do the recommended fix … Yes to idle"):

- Every channel of a scene has a default: once a scene is built, the engine fills in each
  channel's setpoint and gains as built, under what the scene says itself, so every slide sets
  every joint and looks the same however it is reached. A joint no slide names no longer stays
  where the last slide left it (lysark-design.md §4.3).
- In the PDF, `idle:` holds still where its sweep is centred ([features.md](features.md), "In the
  PDF").
- The channels a slide names are checked against its scene's description when it is built. How
  to treat agilus-duo's ghost joints was left to me: a description lists its scene's channels
  that aren't joints under `channels:`, and `lysark check` holds it to naming them all
  ([scene-files.md](scene-files.md), "Channel names are checked too").
- The fix for a failed change of scene is built with step 17.

Decided by the author on 2026-12-03, after engine v2.21.0 ("yes to 18, yes to the camera fix,
start step 17"):

- Robotics' six widgets want their `label` as text, as a plot does ([widgets.md](widgets.md)).
- A camera that follows an anchor a feature keeps moving (idle) comes to rest after 2 s and
  hands the view back ([features.md](features.md)).
- Step 17, course scenes, starts.

Decided by the author on 2026-12-04, answering step 17's proposals ("yes to 1, 3 and 5. I dont
quite understand 2, so do what you think is best"), and then "start on 18 when youre ready":

- Versioning the type check: the third way in section 7. The type check is outside the
  promise, as the build applies none of it, and a release note names each change to
  `tsconfig.course.json`, the TypeScript version the engine names or `@types/three`;
  `@types/three` moves only when three.js does, to the newest `@types/three` for that three.js
  ([api.md](api.md), "The versioning rule").
- The camera, coming to rest, takes its target exactly, so a PDF page whose camera settled is the
  same in every export. Built and measured, it didn't make the pages the same, so it was taken
  out again. The demo's pages still differed between four exports: pages 4 and 5 by 0.07 to
  0.35 %, pages 10 and 12 by 1.5 to 4.7 %. The camera isn't the cause. The export takes each
  photo at a moment set by the wall clock, while joints still ring within the settle tolerance
  and a camera following an anchor still moves with them. The snap also made such a view jump
  at the frame it settled. What does make the pages the same is a fixed clock in the PDF
  export, a proposal for the author (handover.md, "Proposals (not built)"; answered later the
  same day, below).
- Engine CI's jobs have a time limit, so a check that hangs fails within it, not after GitHub's
  six hours (`.github/workflows/build.yml`): 30 minutes for the checks, about three times their
  8 to 10, and 10 for the extension, which takes under one, so that a slow runner doesn't fail
  it.
- The tools around the type check were left to me. A `lysark typecheck` command checks a
  course's code in one step: it compares the course's `typescript` and `@types/three` with the
  versions the engine names and, when they are missing or differ, prints the install line to
  run, so the Update engine workflow needn't install them again. It needs no `tsconfig.json`:
  with none, it checks `lysark/` with `tsconfig.course.json`'s settings; with one, it checks
  what that names, as `tsc` does ([api.md](api.md), "How course code is type-checked").
  Engine CI runs it on the test course. A course's CI adds `npx lysark typecheck` as a step once
  the course has code of its own; AIS2105 has none yet, so its CI stays as it is.
- Reading the 2048-a-side limit for drawn images only wasn't answered, so it stays a proposal
  (handover.md; answered later the same day, below).
- Step 18, a course's widgets, then its scripts, starts once these have landed.

Decided by the author on 2026-12-04, after engine v2.25.0 ("yes to all six, and yes to the pdf
stop, lysark pdf and 2048 px limit"), answering the six questions course scripts waited for and
the three smaller proposals put to them with those (handover.md, "Answered, to build"). "The pdf
stop, lysark pdf" is a yes to both proposals about the PDF, the fixed clock and the stop on a
widget's error:

- Course scripts, each question as I'd pick it:
  1. A slide runs one with a slide key, `script: wave` or `script: { name: wave, amplitude: 0.3 }`,
     its settings checked against the script's `.yaml` as a widget's are; one script on a slide.
  2. Course scripts only, `lysark/scripts/<name>.ts` with `<name>.yaml` beside it; a lecture's
     own scripts wait for a course that wants code tied to one lecture.
  3. A script is given the slide's reveal step as it changes.
  4. The `.yaml` names the joints a script drives: the build refuses a slide that also sets them
     in `joints:`, the panel's sliders for them are off with a note saying so, and `moving()`
     says the script moves them.
  5. In the PDF, a script has `printing` and holds one still state, as the trajectory does.
  6. A script that throws is held as a widget is: the slide is shown, the script stops, and the
     error names it and its slide.
- `lysark pdf` stops on a widget's error, naming the slide (built the same day).
- The PDF export gets a fixed clock, so every export of a deck makes the same pages (built
  2026-12-05).
- The limit of 2048 pixels a side is read only for the images three.js draws (built the same day).
- The order is mine, not the author's: the three smaller ones first, each landed on its own,
  then course scripts, whose answer 5 leans on the fixed clock.

Decided by the author on 2026-12-08 ("yes to both"), the two parts of
[context-loss-proposal.md](context-loss-proposal.md), after engine CI failed v2.30.0's release
commit on a WebGL context the runner's browser lost and gave back at its start:

- `--use-angle=swiftshader` is passed to headless Chromium on Linux too, as on Windows
  (scripts/browser.mjs). Taken out again the same day, mine: on engine CI it named a slower
  renderer than Chromium's own there, the PDF export took twice as long and check-trajectories
  failed on slow frames (handover.md). Back on the author's word only, with that cost. The
  word came on 2026-12-09 ("yes to the linux flag"), and the flag is back, with that cost; the
  engine's checks that failed on slow frames wait for the deck's frames now (handover.md).
  Released as engine v2.30.2 (2026-12-09), a patch tag: `lysark/api` and src/ don't change.
  `lysark check` and `lysark pdf` start Chromium with the flag on Linux too, so a course's CI
  draws its 3D views with SwiftShader, its PDF export likely about twice as long as before.
- `lysark check` notices a loss of the engine's WebGL context, says when it came, checks no GPU
  line of that run, and checks the lecture once more in a new browser; lost again, it fails.
  Built the same day, differing from the proposal in five places, mine (its status line).

Released as engine v2.30.1 (2026-12-08), with what its two reviews found, on the author's "Tag and
push as you feel". A patch tag, as the proposal said: `lysark/api` doesn't change, and nothing
under src/ does, only `lysark check`. A lecture whose check lost the WebGL context once passes or
fails on a second run now, where it failed for what three.js made as it gave the context back;
one with no loss passes or fails as before. The extension stays 0.4.4.

Decided by the author on 2026-12-14, as step 19 (a template repo and API docs) starts without a
second course, on the author's "lets go to the next step":

- The template repo is `adamleon/lysark-course-template`, which the author makes from the
  engine's `template/` folder, which engine CI is to test on every push. Its own files (the
  workflows, the README) are under MIT-0, so a course made from it keeps no notice of them; a
  lecturer licenses the lectures as they like.
- The versioning rule ([api.md](api.md)) also covers what a course's workflows call, as a course
  made from the template never gets later fixes to them: `lysark site`, `site-pdf` and
  `site-status` and their options, `lysark-state.json`'s `pdfTodo`, `versions.json`,
  `_lysark/editor/`, playwright-core's Chromium install and Node 24. Breaking one is a major tag,
  whose release note gives the lines of YAML to change.
- A course's code may rely on the theme's named tokens and on tokens it sets itself in
  `custom.css`, not on the engine's scene tokens (`--part-*`, `--light-*`). The test course's
  cart scene and course-scenes.md's example, the ones to copy, move to tokens of their own, with
  the same colours.

## 9. Open questions

- ~~Marketplace publisher ID.~~ Answered in step 3: `simply-wyvern`, so the extension's ID is
  `simply-wyvern.lysark`.
- Whether the classroom PC wipes browser profiles between sessions; if it does, the extension has
  to be reinstalled each session. (Its Firefox is updated often and private windows aren't used
  for presenting, so the Firefox limit in section 5 doesn't apply there.)
- ~~Is about two minutes from commit to live acceptable for hot fixes?~~ Answered in step 1: a
  github.dev fix was live in 64 seconds, which the author confirmed works as intended. Live mode
  (section 7) stays postponed.
