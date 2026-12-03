# The engine's test course

A course with its own files in `lysark/` set away from the defaults, so engine CI sees them reach
what a course builds (docs/course-files.md): `course.yaml` (the language nb), `theme.yaml` (an
accent, a plot colour, a headings font, the PDF's accent and renderer settings, with the scene
files `bright` and `dim` setting their own: docs/render-settings.md) and `custom.css` (the plot colour
again, which must win, a rule, and two images over Vite's 4 kB inline limit, `lysark/mark.svg`
and `assets/stripe.svg`), and a logo, `logo.svg`. It has four lectures. `course-files` has video and audio
(docs/media.md): `videos/clip.mp4` (H.264), `videos/clip.webm` (VP8), `audio/tone.m4a` (AAC) and
`audio/tone.webm` (Opus), each two seconds and a few kilobytes, recorded in the browser. CI builds
it with `LYSARK_PIECE_BYTES=3072`, so each file is stored in several pieces. `every-scene` has a
slide for each engine scene, with a label on each of its anchors, which `lysark check` compares
with the scene's description (docs/scene-catalogue.md); `vite-plugin-scenes.test.ts` fails when
an engine scene has no slide there. `trajectories` has every way a trajectory runs (a slider in
joint space and in task space, a profile on its own with a dwell and without one, two profiles
compared on agilus-duo) with the six robotics widgets, a toggle on a slide without a
trajectory, and idle; `scripts/check-trajectories.mjs` checks what each slide does
as it runs. `looks` has the named looks on each kind of material a look meets (docs/looks.md);
`scripts/check-looks.mjs` checks what each slide's look does to its scene as it draws. CI copies this folder, installs the packed engine into it as a course installs it,
builds the four lectures and runs `lysark check` on them, builds the editor runtime, runs
`scripts/check-test-course.mjs` on `course-files` and the editor,
`scripts/check-trajectories.mjs` on `trajectories` and `scripts/check-looks.mjs` on `looks`.

To try it on this computer, from the engine's folder (in Git Bash; in PowerShell, set
`$env:LYSARK_PIECE_BYTES = 3072` first and leave it off the build line):

```
LYSARK_PIECE_BYTES=3072 node bin/lysark.mjs build test/course/lectures/course-files --out-dir dist
cd test/course && node ../../bin/lysark.mjs editor-build --out-dir ../../dist/test-editor && cd ../..
node scripts/check-test-course.mjs dist/course-files.html dist/test-editor
node bin/lysark.mjs build test/course/lectures/every-scene --out-dir dist
node bin/lysark.mjs check dist/every-scene.html
node bin/lysark.mjs build test/course/lectures/trajectories --out-dir dist
node bin/lysark.mjs check dist/trajectories.html
node scripts/check-trajectories.mjs dist/trajectories.html
node bin/lysark.mjs build test/course/lectures/looks --out-dir dist
node bin/lysark.mjs check dist/looks.html
node scripts/check-looks.mjs dist/looks.html
```
