# A lost WebGL context in `lysark check` (a proposal, 2026-12-07)

The author's yes to both on 2026-12-08 (lysark-v2.md section 8). The first, the flag on Linux,
was built and taken out again the same day: on engine CI it made the PDF export take twice as long
and failed a check on slow frames, so section 1's "the renderer is the one it already uses" was
wrong (handover.md). It is back since 2026-12-09, on the author's word, with that cost; the
engine's checks that failed on slow frames wait for the deck's frames now. The second is built (scripts/check-offline.mjs; how it works is in
course-scenes.md, "Freed and counted"), and differs from what follows in five places, mine:

- The warning annotation is made where the lecture is checked again, so every caller makes one,
  the engine's own checks too: engine CI's loss came in one of them, check-left-behind. The test
  that loses its context on purpose keeps what it would print.
- The two-canvas test is in check-lost-context.mjs, with the test lectures, and has three.
- A loss before the deck has started counts, whichever canvas lost it, as a loss as three.js
  makes the deck's renderer keeps the deck from starting; what that run's page threw counts as
  its start, which the second run's verdict stands for.
- What the first run found is said only of a kind the second run found none of: of a kind the
  second found too (a page error in each, say), the second's lines alone are said, as the two
  runs' strings aren't matched. The check fails either way.
- A scene's own three.js renderer is in "Freed and counted", not "What the check can't see" (the
  check fails it), and only one made as the scene is built or shown fails: one made as its
  module loads is counted in the start.

What follows is the proposal as it was put.

## What happened

Engine CI on v2.30.0 (run 47803639170) failed one lecture of the failing course, `left-nothing`,
for "WebGL objects left behind by the scenes, of every kind: 4 textures, 3 framebuffers". Here
the same lecture passes. Those are exactly what three.js 0.185 makes as it sets up a WebGL
context: the 3 framebuffers of WebGLRenderer's `initGLContext` (WebGLRenderer.js:445-447) and
WebGLState's 4 empty textures (WebGLState.js:439-442). three runs `initGLContext` again when a
lost context is restored, and only logs the loss (console.log, which the check doesn't read).
So the browser lost the page's context and gave it back as the check ran, and the check took
what the restore made for something the scenes left.

The count also says when. The restore makes three's `renderer.properties` anew, and the check
allows three's lighting table only while those have it (check-offline.mjs, `lut`). Lost after
the fan's first lit frame, the old table's texture stays counted: 5 textures, as a loss forced
here gives, and mid-scene the old program too. CI's 4, with no program, puts the loss before
the first scene was drawn, in the page's first second or so. That is the loss handover.md's
gotchas describe for headless Chromium on Windows, which lost every page's context once in its
first seconds; scripts/browser.mjs passes `--use-angle=swiftshader` there to avoid it (the
author's yes, 2026-11-26), on Windows only. On CI's Linux it came once in about sixty engine CI
runs.

After a restore both GPU lines mean nothing: three's `renderer.info` counts start again from 0
too. In class, three makes everything again as it next draws after a restore.

## 1. The flag on Linux too

Pass `--use-angle=swiftshader` on Linux as on Windows (scripts/browser.mjs). CI's machine has no
GPU, so the renderer is the one it already uses. A loss once in sixty runs can't be shown gone by
one run: it would want CI runs that listen for `webglcontextlost` across many launches, with the
flag and without. Waits for the author's yes, as the Windows flag did.

(Built on 2026-12-08 and taken out the same day. With it, engine CI's "Export the demo to PDF
twice" took 346 s against 179 s the run before, on a runner as fast by its unit tests (78 s
both), and check-trajectories failed its compare check, the robots' joints barely moving between
samples a quarter-second apart. So the flag named a slower renderer than the one CI's Chromium
picks by itself, which this proposal took for SwiftShader too. Back on 2026-12-09, on the
author's word, with that cost: handover.md.)

## 2. The check noticing a loss

- **What it watches.** The engine's canvas only (`sceneLayer.renderer.domElement`, through the
  handle recordGpuAtStart already reads): a `webglcontextlost` and a `webglcontextrestored`
  listener, each loss recorded with its slide (`engine.currentIndex`) and whether three had
  drawn yet (`renderer.info.render.frame > 0`, read before the restore makes `info` anew). A
  loss the browser causes takes the engine's context too, so this misses none. Code that frees
  what it made and then ends its own context on purpose (WEBGL_lose_context's `loseContext()`)
  passes today and mustn't fail for it. A course scene with a three.js renderer of its own fails
  the count today whatever it does, as three never deletes `initGLContext`'s objects: the docs
  would say so ("What the check can't see").
- **What it says.** A run that lost its context says it on a line of its own, first in its
  lines and its problems (a loss makes three log shader errors as console.error, and `lysark
  check`'s annotation and `lysark site` lead with the first problem), saying when: before any
  scene was drawn (the browser's start-up), or on slide n. Its GPU lines say "not checked (the
  WebGL context was lost)" and fail nothing (`whatGpuHolds` taking the run's losses, its wording
  tested with the rest).
- **What it does.** It checks the lecture once more, in a new browser. With no loss the second
  time, the second run is the verdict, after the line saying the first run lost its context;
  what the first run found that a loss can't cause (a page error, a request, what was left on
  the page) fails it too, said as the first run's, as a lecture's own error seen once is still
  its own. Lost again, the check fails, its line saying both runs lost it, and when. A run
  returns its findings apart, as checkOffline already holds them, so the second needs no
  matching of strings.
- **In CI.** A loss, either way, is a warning annotation from `lysark check` and `lysark site`
  only (bin/lysark.mjs, scripts/site.mjs), as `ciError` is made there now: not from the
  function that checks again, so the tests that lose a context on purpose don't annotate every
  run.
- **Tests.** The checking again, with stand-in runs (a vitest file): no loss, lost once (two
  runs, the first run's own findings kept, a loss's console errors and GPU lines dropped), lost
  twice (fails, the loss first, before a console error). In check-left-behind's page of its own:
  two canvases, only the engine's loss counted. End to end, a lecture of the failing course whose
  scene loses the engine's context in each run: in its own frame loop, about the third frame
  after it is shown (never in `build()`, whose first draw would then fail), keeping the
  extension while the context is live, and restoring it from a `webglcontextlost` listener
  through a timeout, as Chromium wants; `lysark check` must fail it with the loss line alone,
  saying both runs lost it and got it back, and both GPU lines "not checked".
- **Docs.** course-scenes.md ("Freed and counted", "What the check can't see"), the failing
  course's list of lectures, the handover's gate list and gotcha. A patch tag: `lysark/api`
  doesn't change.

Its design was critiqued by three critics, each finding checked by one trying to refute it:
twelve stood, and the above has each. The first is the diagnosis's timing and the flag; the
others are which canvas and why, the order of the problems, where the annotation is made, what
of the first run is kept, and how the test lecture loses its context.

## Not in it

The deck in class: three restores its context and makes everything again as it next draws;
whether the engine should do more (say it, build the scene again) is the author's call. `lysark
pdf` would draw a page's scene empty if the context were lost as that page is drawn; it starts
Chromium through the same scripts/browser.mjs, so the flag above covers it on Linux too, since
2026-12-09.
