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
  look: none
```

The engine's looks so far: `none`, the default, which draws the scene as the renderer's settings
alone do. A slide can't name a look itself: its look is its scene's, so the look changes only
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
- The scenes' lights and the pendulum's parts take their colours from tokens, at the values they
  had: `--light-sky`, `--light-ground`, `--light-key`, `--ground-shadow`, `--part-dark`,
  `--part-steel` and `--part-signal` (`src/styles.css`). The demo's pendulum page is the same PDF
  pixels as before.
