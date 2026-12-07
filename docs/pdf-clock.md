# The PDF's clock

From engine v2.28.0 (the author's answer of 2026-12-04, [lysark-v2.md](lysark-v2.md) section 8).
Every export of a deck makes the same pages: `lysark pdf` run twice on one lecture file, on one
computer, writes the same file, byte for byte.

## Why the pages differed

The deck's frame loop stepped the motion by the wall-clock time between frames, and the export
took each slide's picture at a moment the wall clock set: it waited for the motion to settle,
polling every 32 ms, then 550 ms more. Joints still ring within the settle tolerance then, and a
camera following an anchor moves with them. Five of the demo's fourteen slides (a low `kd`)
never settle in time and were taken after a 4 s wait of the wall clock, mid-swing. A live plot
samples in every frame, with the time since the page loaded on its axis, started 160 ms of the
wall clock after its slide was entered, and went on scrolling until the picture. So each export
caught a different moment: compared exactly, two exports of the demo differed on eight or nine
of its pages, by up to 7 % of a page.

## How it works

In the print theme, the PDF export's and its preview's (`?theme=print` in `lysark dev`), the deck
runs its frames on a clock of its own (`src/engine/print-clock.ts`), not the wall clock:

- A slide's motion steps from when the slide is entered (its joints' and the camera's targets
  set) and its content is in place, so its widgets see its motion from the first step; until it
  rests: once it has been settled on this slide for 0.15 s of its time, or after 4 s of it for a
  slide that never settles. Then it holds: its joints, the camera and the view's shift stay where
  they are, its widgets stop, and nothing moves in the frames after, however long the export
  waits, until the next slide is entered.
- The clock's time advances 1/60 s in each frame in which the motion steps, and stands still in
  every other frame. Frames between two slides (a scene's fade, a scene's build) and the export's
  waits change nothing. So a slide's frames come at the same times of the clock in every export,
  however fast or slow the browser's frames come, and the frame loop, which works out each frame's
  step from two of those times, gets the same steps, to their last digit. The clock counts its
  frames in whole numbers and works its times out from them, so no sum's rounding decides when a
  slide holds (1/60 s added 240 times isn't 4 s exactly, in a computer's numbers).
- Only the held state is drawn. The frames in which the motion steps don't draw the scene, so
  they cost little and come as fast as the browser asks for them, about 60 a second: an export
  takes about as long as before (the demo's fourteen pages about 80 s here).
- The export waits for the deck to say its slide holds (`printClock.held`), then for its video
  and audio and 550 ms as before (the text's and the labels' fade), then takes the picture. It
  waits 60 s of the wall clock at most, which only a deck that stopped drawing frames reaches. A
  lecture file built before this engine has no clock, and is waited for as before.
- The file has no date in it any more (pdf-lib wrote the time of the export), so the same pages
  make the same file.

The classroom deck is unchanged: there, the frames run on the wall clock as before.

The preview, `?theme=print` in `lysark dev`, runs on the clock too, so it shows the pages the PDF
will: on each slide the 3D view is drawn once the slide holds, up to 4 s of the clock after its
text is in, and from then on its sliders and the debug panel's change nothing in the view or the
plots until another slide is entered. Orbiting still turns the view, unless the slide held with
its camera still in flight. The scene-build indicator doesn't show there: it counts the clock's
time, which stands still while a scene builds (the export never caught it anyway).

## The page's own pixels

From engine v2.29.0 the export has Chromium draw the page itself (its text, the CSS floor grid
behind a slide without a scene) on the CPU (`--disable-gpu-rasterization`, scripts/export-pdf.mjs).
On the GPU, which for the export is SwiftShader's, the floor grid's gradients came out a colour
level apart now and then: in a slide shown again and again, the grid took one of four pictures,
each for a while, with what had been drawn before, and once changed between two pictures of one
showing. Each export takes its pictures at the same moments, so mostly both drew it alike, but
not always: in course scripts' gate (2026-12-07), Baneplanlegging's two exports differed on page
9, a slide without a scene, by 771 pixels, each one level of one colour apart, all in the floor
grid. The demo's page 13, a slide without a scene too, differed by the same 771 pixels in
v2.28.0's tests, which I put down to the mutant then running; most likely it was this (those PDFs
weren't kept). Drawn on the CPU, the grid came out the same in all of 30
showings, where on the GPU it took three or four pictures in as many. The 3D scene is drawn by
WebGL on SwiftShader as before, whose pictures were the same in every export. An export takes as
long as before. Its pages differ from one drawn on the GPU in the antialiasing of edges: up to
1 % of a page's pixels, nearly all by one level of 255, a line's end or a root sign's bar by up
to 74; side by side, nothing shows.

## What the pages show now

- A slide that never settles is taken after 4 s of its own time, the same moment in every
  export. Its labels, which show once the motion has settled, don't show, as before. In the demo
  that is `pid-control`, `overshoot`, `end-effector`, `pendulum-swing` and `agilus-joint`; a
  higher `kd`, or a slide that waits for its motion, would show them settled.
- A live plot shows what the slide's motion did from its first step until it rests, against the
  clock's time, and stops there.
- A widget's `onFrame(t)` runs only in the frames in which its slide's motion steps, `t` the
  clock's time in seconds; it shows what it drew last ([course-widgets.md](course-widgets.md)).

## What it doesn't reach

- What a course's scene, widget or script times itself, with its own `requestAnimationFrame`,
  `setInterval` or `Date.now`: it runs on the wall clock, and the PDF shows it wherever it is
  ([course-scenes.md](course-scenes.md)). A script's calls get the clock's `now`, and its
  `frame` runs only while the slide's motion steps, as a feature's does
  ([course-scripts.md](course-scripts.md), "In the PDF").
- Other computers: the pixels differ between computers and Chromium versions, so two exports are
  the same on one computer, not against a PDF made on another.

## The check

`node scripts/check-pdf-same.mjs <lecture.html> ...` exports each lecture file twice and compares
the two files byte for byte. On a difference it names each page that differs and how many of its
pixels do, and keeps both PDFs to look at. It first checks that its comparison sees a single pixel
changed, on a copy of the first export, so a check that can't see a difference doesn't pass.
Engine CI runs it on the demo, which has every case above: slides that settle and slides that
don't, live plots, labels, `idle:`, scene changes, a model with its own images, a slide without
a scene. Before this change the demo's two exports differed on eight or nine pages. When the two
differ there, CI keeps them, as `demo-pdfs-that-differ` among the run's files.
