# The stage, and the panel's 16:9 shape and H

Steps 4 and 5 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built
2026-11-30).

## The stage (step 4)

The deck is drawn in a box called the stage. The 3D view, the labels anchored in the scene and
the slide layout follow the stage's size, not the browser window's. In the student file the
stage fills the window, so lectures look exactly as before: the same layout to the pixel, checked
on the demo and on Baneplanlegging at 1600×900 and at 900×1000.

How it works:

- `src/stage.ts` makes the stage when the deck starts: a `<div id="stage">` around
  `#scene-layer` and `#overlay-layer`. It is made in code, not in the HTML, because the panel
  page of every released extension has the two layers straight in `<body>`
  (src/editor/panel-page.js), and the extension isn't updated with the engine.
- In `src/styles.css`, `#stage` fills the window (`position: fixed; inset: 0`) and has
  `contain: strict`. Its layout containment makes it the frame for every `position: fixed` box
  inside it: the two layers, the centred title band, the slide counter and the overview. Its
  paint containment clips what reaches past its edges, without making it a box that can scroll:
  with `overflow: hidden` instead, moving the focus to a link near the edge (Tab) scrolled the
  whole deck, and it stayed shifted (found by the review, 2026-11-30). `container-type: size` lets
  the stylesheet size things in hundredths of the stage's width (`cqw`) where it used hundredths
  of the window's (`vw`): the graph layout's column and the title band's margins. Each keeps its
  `vw` value first, for a browser without container units.
- `src/scene/scene-layer.ts` sizes the renderer and the camera from the stage, and follows its
  size with a ResizeObserver (and the window's `resize`, for a change of pixel ratio).
- `src/main.ts` places the anchored labels by the stage's size, and a tap on a phone goes back
  when it lands in the left 30 % of the stage.

## The panel's 16:9 shape (C) and hiding the text (H) (step 5)

Two keys in the editor panel, after a click in it, like V, J, P and M. Both are also in Scene
Actions…, and the hint at the top says which are on. They only change how the panel shows the
deck: nothing is written, and the student file never has them.

- **H** hides the slide's text, math, images, widgets and plots, so the whole 3D view shows. The
  text keeps its place (it is made invisible, not removed), so a view can be turned with the text
  in mind. The labels in the scene, the slide counter and the editor's own panels stay.
- **C** shows the deck on the classroom's 16:9 stage: 1600×900, the PDF export's size, until the
  projector is measured. The stage is scaled to fit the panel, with bars around it, so text wraps
  and the view frames as they will on the projector. C again fills the panel.

How it works (`src/editor/panel-aids.ts`):

- H and C set the classes `lysark-text-hidden` and `lysark-classroom` on `<html>`; the rules are
  in src/styles.css. C gives the stage a fixed 1600×900 size and scales it with a CSS transform
  to fit the panel (`--stage-scale`), with the bars in the `--stage-bars` colour.
- The 3D view renders at the size it shows, not at 1600×900 (scene-layer.ts lowers the pixel
  ratio by the stage's scale), so a small panel isn't slow.
- Orbiting turns the view as much per mouse movement as at full size: the orbit and pan speeds
  are divided by the scale.
- Plots take their size once, when a slide is shown, so switching C builds the slide's text and
  widgets again at the same reveal step (`SlideEngine.reshow()`), without moving the camera.
- The editor's drag handles (J, M) work in screen positions, from the canvas's on-screen
  rectangle, so they stay on their objects when the stage is scaled.
- The panel remembers H and C across its reloads (Ctrl+S, ▷) through VS Code's panel state
  (`getState`/`setState`), when VS Code keeps it.
