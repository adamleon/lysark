# Named looks

Step 15 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (the author's decision
1b): ways of drawing the 3D view beyond the renderer's settings, such as toon shading or
outlines, which a course or a scene names. Being built, 2026-12-02. A course that names no look
looks as it did.

## Naming a look

A look is the renderer's setting `look`, beside tone mapping and shadows
([render-settings.md](render-settings.md)): for the whole course in `lysark/theme.yaml`, for
one scene in its scene file, or in `custom.css` as the token `--render-look`.

```yaml
# scenes/workshop.yaml
base: agilus
render:
  look: toon
```

The engine's looks so far:

- `none`, the default: the scene as the renderer's settings alone draw it.
- `toon`: the scene's lit surfaces in flat bands of light instead of a smooth fall-off, as in a
  drawing (below).

A slide can't name a look itself: its look is its scene's, so the look changes only
where the scene does, or where the slides move to another scene file of the same scene. A slide
that tries is told so:

```
slides.md, line 3: slide 1 has the key 'look', which a slide doesn't have. … A slide's look comes from its scene: give the slide a scene file with the look under render: (docs/looks.md).
```

## How it works

- **The names.** `LOOK_NAMES` in `src/compiler/render-types.ts`, which the build checks a look
  against, as it does a tone mapping. `look` is the fifth render setting, so it travels as the
  others do: the theme's becomes the token, a scene file's goes into each of its slides
  (`CompiledSlide.render`), and the page reads them when a slide is shown.
- **The entries.** `LOOKS` in `src/scene/looks.ts`: each look by name, with what it does. A test
  keeps the two lists the same. A look's entry starts a *run* for the scene shown; the run draws
  each frame and frees what it made. A run changes the scene only while it draws, and puts
  everything back before the draw returns, so between frames the scene is as it was built: the
  scene's own code, the trajectory's ghost and the GPU sweep never see a look's materials.
- **The one place a look draws.** `src/scene/look-slot.ts`, which the scene layer draws every
  frame through. With no look, or with no scene shown, it draws the scene as it always did,
  with the same single call. With a look, it starts the run at the first frame of the scene
  shown, and frees it when the scene is put away, before the scene's own sweep (so two scenes'
  GPU resources are still never alive together, lysark-design.md §4.1), or when a slide asks for
  another look. A look that doesn't draw the scene exactly once in a frame is an error in the
  console.

## toon

`src/scene/looks/toon.ts`. While a frame draws, each lit material in the scene (three.js's
standard, Phong and Lambert: the pendulum, the arm, the KUKA, a scene file's objects, a model's
own materials) is swapped for a toon twin, three.js's `MeshToonMaterial`, with the material's
colour, textures and settings. What isn't lit stays as it is: the grid, the traces, a frame's
axes, the floor's shadow. The ghost robot stays see-through and takes its tint each frame, as the
twin copies the colours and the opacity every frame and the rest when the material says it
changed (`needsUpdate`).

The bands are a gradient of four steps over the angle between a surface and the key light: a
surface turned away gets none of the key light, one 60° to 90° off it half, one within 60° of it
0.9. The first try, three steps (0.4, 0.75, 1), lit the dark side too and washed the scene out;
the fourth step at 0.9 keeps the white KUKA no brighter than it is without the look. The sky and
ground light (the hemisphere light) stays smooth, so a surface turned away still shades from sky
to ground. Flattening it would mean rewriting a piece of three.js's shader, which a three.js
update can break, and the look reads as toon without it.

A twin is made once for each material and kept for the scene's run; a material the scene no
longer has loses its twin at the next frame. three.js compiles one toon shader program for each
variant (with a texture, cut out, see-through): one to three on the test lecture's slides. A
frame with the look took 0.2 to 0.6 ms in headless Chromium, about as long as without it.

## Checked

- Unit tests: the look's name in the build (`src/compiler/render.test.ts`), the slot
  (`src/scene/look-slot.test.ts`), and the two lists (`src/scene/looks.test.ts`).
- `lysark check` counts the shader programs left on a slide without a scene, after every scene
  has been shown, as it counts geometries and textures: a look's materials that aren't freed
  fail it (scripts/check-offline.mjs). Before this step a material that wasn't freed failed no
  count; with `src/scene/dispose.ts`'s `material.dispose()` left out, the demo fails with eight
  programs left.
- The colours the 3D view reads are checked to be ones three.js reads (`src/scene/scene-color.ts`,
  `theme-tokens.test.ts`): a token three.js can't read, such as `oklch(…)` in a course's
  `custom.css`, is an error in the console, which fails the offline check, where three.js only
  warned and drew another colour.
- The engine's test course has a lecture for the looks (`test/course/lectures/looks`): a slide
  for each kind of material a look meets (the pendulum's standard materials, the arm's Phong ones
  with objects, a frame's unlit axes and models with their own materials, one with a texture
  and one cut out, the KUKA's Lambert ones, the see-through ghost robot), and the arm in toon,
  then without a look, then in toon again, within one running scene. Engine CI builds it, runs
  `lysark check` on it, and runs `scripts/check-looks.mjs`, which draws a frame on each slide and
  checks that between frames the scene is as it was built, that while a toon slide draws every
  lit material is toon and what isn't lit stays, and that the toon programs are there while it
  shows and gone once the look is switched off and once the scene is put away. With the toon
  run's freeing left out, both it and `lysark check` fail.
- Unit tests for toon (`src/scene/looks/toon.test.ts`): the twins and what they take, the
  originals back after the draw and after a draw that throws, a twin freed with its material,
  the gradient.
- The scenes' lights and the pendulum's parts take their colours from tokens, at the values they
  had: `--light-sky`, `--light-ground`, `--light-key`, `--ground-shadow`, `--part-dark`,
  `--part-steel` and `--part-signal` (`src/styles.css`). The demo's pendulum page is the same PDF
  pixels as before.
