# The renderer's settings

Step 10 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-02: how
the 3D view is drawn, set for a whole course and, for one scene, in its scene file (the author's
decision 1a). The defaults are the look before the settings existed, so a course that sets
nothing looks as it did.

## The settings

| Name | What it does | Default |
| --- | --- | --- |
| `tone-mapping` | how three.js maps the scene's light to the screen's colours: `none`, `linear`, `reinhard`, `cineon`, `aces`, `agx` or `neutral`. `aces` and `agx` give a more film-like look, with bright parts that don't burn out | `none` |
| `exposure` | brighter above 1, darker below, such as `1.2`; with a tone mapping only | `1` |
| `shadows` | `on` or `off`. Off is faster on a weak laptop, and the scene has no shadows on its floor | `on` |
| `pixel-ratio` | the most device pixels per CSS pixel the 3D view draws on screen, from 0.5 to 4. On a sharp screen (2 or more device pixels per pixel) a lower value, such as `1.5` or `1`, draws faster and a little less sharp. The PDF always draws at 2 or more, as it gains nothing from drawing faster | `2` |
| `look` | a named look the scene is drawn in ([looks.md](looks.md)) | `none` |

## For the whole course: lysark/theme.yaml

```yaml
# lysark/theme.yaml
render:
  tone-mapping: aces
  exposure: 1.1
  pixel-ratio: 1.5
```

Each is the CSS token `--render-<name>` (src/styles.css, at the top), as a theme's colours are
their tokens, so `custom.css` can set them too (`:root { --render-shadows: off; }`). They are the
same on screen and in the PDF, but for pixel-ratio, above.

## For one scene: its scene file

```yaml
# scenes/workshop.yaml
base: agilus
render:
  tone-mapping: agx
  shadows: off
```

The slides that name the scene file (`scene: workshop`) have its settings over the course's: here
AgX and no shadows, and the course's exposure and pixel-ratio. Slides of another scene file, or of
the engine's scene by its own name (`scene: agilus`), have the course's. Two scene files of the
same base can differ: the settings change as the slides change, within one running scene.

A mistake stops the build at its line, as in the rest of the file:

```
lysark/theme.yaml, line 3: 'tonemapping' isn't a render setting. Did you mean 'tone-mapping'? They are: tone-mapping, exposure, shadows, pixel-ratio, look
scenes/workshop.yaml, line 5: shadows is 'soft': give on or off
```

## How it works

- `src/compiler/render-types.ts` has the names, the defaults and the check of each value, which
  the course's theme file (`src/course/theme-file.ts`), the scene files
  (`src/compiler/scene-files.ts`) and the page all use; it imports only the guessing helper, so
  the compiler stays out of the lecture file (`src/compiler/stays-out.test.ts`).
- The theme's settings become the tokens; a scene file's go into each of its slides
  (`CompiledSlide.render`).
- When a slide is shown, `src/main.ts` reads the tokens (`themeRender` in
  `src/scene/render-settings.ts`), puts the slide's own over them, and hands them to the renderer
  (`SceneLayer.setRender`): the tone mapping and exposure, shadows on or off, and the pixel-ratio
  cap, which was a fixed 2 before. Where the slide brings another scene, they are set just
  before that scene is built or restored (`onPrepareScene`, through `SceneManager.transitionTo`),
  so its shaders are made once, with them; set after its first frame, as first written, they
  were made twice (found by the review, 2026-12-02). three.js makes a material's shader again for
  a new tone mapping by itself, but not for shadows switched on or off, so `setRender` marks the
  scene's materials for it. A token that can't be read (a mistake in `custom.css`) is said in the
  browser's console, which fails the offline check, and the default is used.
- A tone mapping changes the colours of the lit objects in the scene (the robot, objects in
  scene files, the ghost robot), noticeably with AgX, which draws them greyer and darker. The
  page's background and text, the 3D view's background and grid, the traces of a trajectory and
  a frame's axes keep the theme's colours exactly: they aren't lit, and are drawn without the
  tone mapping.

## Checked

Unit tests (`src/compiler/render.test.ts`, the theme's and the scene files' tests, the token
test). The engine's test course sets ACES, exposure 1.1 and pixel-ratio 1.5 in its theme, a scene
file `bright` with AgX and pixel-ratio 1, and a scene file `dim` with shadows off.
`scripts/check-test-course.mjs` checks the renderer on a slide of each, with two device pixels
per pixel so the cap shows, and that the floor's shader draws shadows, or not, as shadows are
switched within one running scene (from `dim` to the arm by its own name; without the marking
above the check fails). The demo and Baneplanlegging, which set nothing, draw every slide with
the same settings as before.

The scene's lights take their colours from tokens since step 15 (`--light-*`,
[course-files.md](course-files.md)), and a scene can be drawn in a named look
([looks.md](looks.md)). Not here yet: shadow quality (the shadow map's size) and the lights'
strengths as settings. Step 15 left them out, as no lecture has asked for them; each would be a
setting beside these, in the same files.
