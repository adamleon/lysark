# Lysark

Lysark makes lecture slides with live 3D in them. A lecture is a `slides.md` file: Markdown text,
with a settings block on each slide that can name a 3D scene, a camera view, robot joints to move,
sliders, live plots and labels. The 3D scenes are three.js, and their motion runs through PID and
spring-damper loops, which are part of what the slides teach.

From one `slides.md` you get:

- **The lecture file:** one HTML file. You present it from the course's web page, and students
  download it. It opens with a double-click, from disk, with no server and no network.
- **The PDF:** one page per slide, in a light print theme.
- **A preview in VS Code:** the Lysark extension shows the slides beside `slides.md`, and saves a
  3D view, a robot pose or an object's place into `slides.md` or the lecture's scene files. This
  works in github.dev too, so you can fix a lecture from any browser with nothing installed.

Text is never drawn inside the 3D view. Slide text, plots and labels are page elements over it.

## Two kinds of repo

This repo is the **engine**: the runtime, the engine's scenes and widgets, the slide compiler, the
editor, the VS Code extension and the `lysark` command.

A **course repo** holds one course, for example
[adamleon/ais2105-lectures](https://github.com/adamleon/ais2105-lectures):

```
package.json        the engine's version: "lysark": "github:adamleon/lysark#v2.31.0"
package-lock.json   the commit that tag points to; CI installs exactly that
lectures/<name>/    one folder per lecture, with its slides.md, images, models and scene files
assets/             files several lectures share
lysark/             the course's settings, theme and logo, and its own scenes, widgets and scripts
.github/workflows/  Publish lectures (build.yml) and Update engine (update-engine.yml)
```

A course gets engine changes only when its version changes. To change it, run the course's
"Update engine" workflow from its Actions tab and type a tag. Editing the tag in `package.json`
alone does nothing, because npm follows `package-lock.json`. Each push to `main` runs "Publish
lectures": it builds and checks the lectures that changed, publishes them to the course's GitHub
Pages site, and then adds their PDFs. A lecture that fails keeps its previous version on the site.
[docs/step-1-split.md](docs/step-1-split.md) explains both repos and the publishing.

`lysark/api`, what a course's own code uses, follows a versioning rule
([docs/api.md](docs/api.md#the-versioning-rule)): only a major tag may break code that uses it.
The same rule covers the `lysark` commands a course's workflows run; a major tag's message on the
[tags page](https://github.com/adamleon/lysark/tags) says what a course changes.

## Starting a course

A course starts from the files in this repo's [`template/`](template/) folder
([docs/template.md](docs/template.md)). A template repo made from it,
`adamleon/lysark-course-template`, is to come (step 19 of the
[work order](docs/lysark-v2.md#6-work-order)), with "Use this template" on its GitHub page. Until
then, make a new public repo and copy everything in `template/` into it, the hidden entries
whose names start with a dot too: `.github/`, `.vscode/`, `.gitignore` and `.gitattributes`. The push that adds them runs Publish lectures, which fails: Pages isn't on
yet, and a copy of the folder has no `package-lock.json`. Then:

1. Follow the setup list at the top of the copied `README.md`: Pages on, and the course's title,
   address and language set.
2. Run Update engine with the newest of the engine's
   [tags](https://github.com/adamleon/lysark/tags). It writes `package-lock.json` and starts
   Publish lectures, the course's first publish.

The VS Code panel works once a publish has succeeded, as it loads its preview from the course's
site.

## For lecturers: what to read

Writing slides needs no programming. Start here:

- [lectures/demo/slides.md](lectures/demo/slides.md), the engine's demo lecture, as an example.
  Each slide is a settings block between `---` lines, then its Markdown. In class, → and space
  step forward and ← back, as do PageDown and PageUp, so a clicker works.
- [docs/slides.md](docs/slides.md): everything a `slides.md` can hold, in one place: the text,
  every setting a slide can give, the widget types, and the engine's scenes with their joints and
  anchors.
- [docs/step-1-split.md](docs/step-1-split.md): the course repo, the `lysark` command, publishing.
- [docs/lysark-v2.md, section 4](docs/lysark-v2.md#4-ways-of-working): presenting, fixing a
  lecture in github.dev, and building one on your computer.
- [docs/layouts.md](docs/layouts.md): pauses, columns and the four slide layouts.
- [docs/step-2-images-print.md](docs/step-2-images-print.md): images, and the print PDF.
- [docs/media.md](docs/media.md): video and audio. [docs/links.md](docs/links.md): links to
  web pages and to other slides.
- [docs/scene-files.md](docs/scene-files.md): a lecture's own scene files (named views, poses,
  objects, models from STL and GLB).
- [docs/features.md](docs/features.md#a-feature): what the camera, anchored labels and `idle:`
  do on a slide. [docs/widgets.md](docs/widgets.md): the widget types.
- [docs/course-files.md](docs/course-files.md): the course's `lysark/` folder: language, logo,
  theme and `custom.css`.
- [docs/looks.md](docs/looks.md) and [docs/render-settings.md](docs/render-settings.md): how a
  scene is drawn.
- The VS Code panel: saving views, posing the robot and moving objects in
  [docs/scene-files.md](docs/scene-files.md#saving-views-in-the-editor) (V, P, J and M),
  [docs/stage.md](docs/stage.md) (H and C), [docs/slide-navigation.md](docs/slide-navigation.md),
  and its [known limits](docs/lysark-v2.md#known-limits). A course's own `SETUP.md`, such as
  AIS2105's, says how to set up a computer for it.

A course can also have its own code: 3D scenes, widgets and scripts in TypeScript, written against
`lysark/api`. For that:

- [docs/api.md](docs/api.md): what `lysark/api` holds, how its versions work, how course code is
  type-checked, and what a course can't do yet.
- [docs/api-reference.md](docs/api-reference.md): every name in `lysark/api`, with its signature
  or its members, and what a course's code does with it.
- [docs/course-scenes.md](docs/course-scenes.md), with
  [docs/scene-catalogue.md](docs/scene-catalogue.md) for a scene's description.
- [docs/course-widgets.md](docs/course-widgets.md), with [docs/widgets.md](docs/widgets.md) for
  a widget's description.
- [docs/course-scripts.md](docs/course-scripts.md), with
  [docs/features.md](docs/features.md#the-order) for when a script runs in a frame.
- [docs/pdf-clock.md](docs/pdf-clock.md): how the PDF holds a scene still.

The rest of `docs/` is the engine's own notes: one per step of the work, the proposals, and the
handover.

## The `lysark` command

In a course folder, run it as `npx lysark <command>`. A lecture is a name in `./lectures` or a path
to a lecture folder.

| Command | What it does |
| --- | --- |
| `dev [lecture]` | A live preview in your browser that updates on every save. Without a lecture, it opens the only one or lets you pick. |
| `build [lecture...]` | Builds lecture files into `dist/`, all lectures if none is named. `--out-dir <dir>` writes elsewhere. |
| `check <file.html...>` | Opens each lecture file from disk in Chromium, steps through every slide, and fails on any error, any network request, and what a scene, widget or script leaves on the GPU, running or in the page (what it can't see: [docs/course-scenes.md](docs/course-scenes.md)). |
| `pdf <file.html>` | Makes the PDF next to the file. `--out <file.pdf>` names it. |
| `editor-build` | Builds the editor runtime the VS Code panel shows, with the course's `lysark/` files, into `dist/editor/`. Publish lectures builds it too; this is for testing a local one. |
| `typecheck` | Checks the course's own code in `lysark/` with TypeScript, and says how to install TypeScript if it isn't there. A course with no code and no `tsconfig.json` passes with nothing installed. |
| `site --out <dir> [--live <url>]` | For course CI: copies unchanged lectures from the live site, builds and checks the rest, and builds the editor runtime. |
| `site-pdf` | For course CI: makes the PDFs `site` left to do. |
| `site-status` | For course CI: fails if any lecture, PDF or the editor runtime failed in the run. |

## What it needs

Writing and fixing lectures needs nothing installed: github.dev with the Lysark extension
(`simply-wyvern.lysark`) is enough. To run `lysark` on your own computer you need Git and Node.js
24 with npm; in a course folder, `npm ci` installs the engine the course pins. `check`, `pdf`,
`site` and `site-pdf` drive Chromium, which installing Lysark doesn't download. Course CI installs
it itself; on your computer, `npx playwright-core install chromium` does.

The lecture file must open from disk, so nothing in it loads anything as it runs: no `fetch`, no
`import()`, no worker from an address, nothing from a CDN. Images and models are built into the
file. The one exception is video and audio, which the page joins from pieces it holds
([docs/media.md](docs/media.md)). The rule covers a course's own code too: `lysark build` stops if
the build would make a file beside the lecture file, and `lysark check` fails on any request.

## Working on the engine

```
npm ci
npm run dev                                         the demo lecture (lectures/demo)
npm run dev -- ../ais2105-lectures/lectures/<name>  a course's lecture, with this engine
npm test                                            unit tests (vitest)
npm run typecheck                                   the engine's own TypeScript
npm run build:demo && npm run check:demo            the demo's lecture file, checked offline
```

Engine CI (`.github/workflows/build.yml`) runs the type check, the unit tests, the demo's build
and offline check, the browser checks in `scripts/` and the test courses in `test/`, on every push
to `main` and every pull request. A course gets a change when the change is tagged and the course
updates.

The work is planned in [docs/lysark-v2.md](docs/lysark-v2.md) (direction, work order, decisions).
[docs/lysark-design.md](docs/lysark-design.md) is the runtime reference that code comments cite as
`spec §N`. [docs/handover.md](docs/handover.md) is the current state, with the layout of the code
and the commands. [CLAUDE.md](CLAUDE.md) holds the working agreement and the rules every change
keeps.

The repo's folders:

- At the top: `vite.config.ts` and the build's Vite plugins (`vite-plugin-*.ts`), which make a
  lecture's page from its `slides.md`, and the pages' entries, `index.html` (a lecture) and
  `editor.html` (the editor runtime).
- `bin/`: the `lysark` command.
- `src/`: the engine: runtime, slide compiler, scenes, robotics (`src/robotics/`), editor runtime,
  `lysark/api` (`src/api.ts`) and the theme's colour tokens (`src/styles.css`).
- `scripts/`: what the command runs (build, dev server, offline check, PDF, site, type check) and
  the engine's own checks.
- `types/`: the declarations of `lysark/api` a course's type check reads, made by
  `scripts/api-types.mjs`.
- `lectures/demo/`: the engine's demo lecture.
- `template/`: the files a new course starts from ([docs/template.md](docs/template.md)), held to
  the engine by `template.test.ts`.
- `test/`: a test course and a course whose lectures fail on purpose, both used by engine CI.
- `extension/`: the VS Code extension, published on its own.
- `docs/`: how each part works, and why.

## Licence

Lysark is under the MIT licence ([LICENSE](LICENSE)). The KUKA KR 6 R900-2 model in
`src/robotics/assets/agilus/` is KUKA's, under the Apache License 2.0; its
[README](src/robotics/assets/agilus/README.md) says where it comes from and what was changed. The
packages Lysark uses keep their own licences.
