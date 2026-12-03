# A course's own scenes

Step 17 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), its first part, built
2026-12-03: a course can have 3D scenes of its own, beside the engine's, and its lectures use them
as they use the engine's. Writing lectures still needs nothing installed; writing a scene needs a
clone of the course with Node, as `lysark dev` does.

## Where they are

A course's scenes are in its `lysark/scenes/` folder: each scene is its code, `<name>.ts`, with its
description, `<name>.yaml`, beside it, as the engine's are (`src/robotics/scenes/arm.ts` beside
`arm.yaml`). The file's name is the scene's name, which slides write in `scene:`:

```
lysark/
  scenes/
    cart.ts        the scene's code
    cart.yaml      what slides can name in it
    shared/        code the scenes share, in a folder of its own
```

The description is the same as an engine scene's ([scene-catalogue.md](scene-catalogue.md)): the
joints with their limits, the other channels, the anchors, and the anchors objects can hang on.
The build checks slides and scene files against it as it does for an engine scene, and
`lysark check` compares it with the scene as it runs. A lecture's scene file can build on a
course's scene (`base: cart`), as on an engine scene.

The engine's test course has one, `test/course/lysark/scenes/cart.ts`: a cart on a rail, which its
one joint, `x`, moves along the rail. It is the example to copy.

## Writing one

A scene is written against `lysark/api` ([api.md](api.md)) and nothing else of the engine's. Its
file's default export is `{ id, build }`, where `id` is the scene's name and `build()` returns
the scene: its root object, its anchors, its channels (a `PidChannel` for each joint), its
defaults, and `serialize`, `restore` and `dispose`. The page checks that `id` is the name, and
stops with an error if it isn't.

```ts
import { buildStage, PID, PidChannel, sceneColor, THREE, type SceneModule } from 'lysark/api'

function build() {
  const root = new THREE.Group()
  root.add(buildStage())   // the floor, the grid and the lights every scene has
  // … the scene's parts, coloured with sceneColor('--part-dark') and the other tokens
  return { root, anchors: { cart }, channels: { x: new PidChannel({ … }) }, … }
}

const scene: SceneModule = { id: 'cart', build }
export default scene
```

The hard rules hold for a course's scene as for the engine's (lysark-design.md): it never
fetches anything and never imports anything while it runs, so the lecture file still opens from
disk; it draws no text in the 3D view (labels are the slide's `anchored:`); and its colours are
the theme's tokens, read with `sceneColor()` when it builds.

## The rules the build holds a course to

- **Every `.ts` directly in `lysark/scenes/` is a scene** and has its `.yaml` beside it, and every
  `.yaml` there has its `.ts`. Either missing stops the build, naming the file. Code the scenes
  share goes in a folder inside `lysark/scenes/`, which the build doesn't read as scenes; a
  `.d.ts` (the types of a module) isn't a scene either.
- **A course's scene with an engine scene's name takes its place**, with a warning in the build
  (and, in GitHub Actions, on the run's page): "lysark/scenes/arm.yaml takes the place of the
  engine's scene 'arm': slides that name 'arm' run the course's". So an engine update that adds a
  scene of the same name never changes what a course's lectures show.
- **Two of a course's descriptions with one name** (`cart.yaml` and `cart.yml`) stop the build.

## One three.js

A course's scene draws with the engine's three.js, which `lysark/api` hands out as `THREE`. A
scene that imports `three` (or `three/addons/…`) itself gets the engine's copy too, wherever the
course has its own (Vite's `resolve.dedupe`, vite.config.ts). Two copies would make objects the
engine's renderer doesn't know. `lysark check` fails a lecture file in which a second three.js
runs: three.js warns "Multiple instances of Three.js being imported", and the check reports it.
Tried on a stand-in course with its own copy of three.js and a scene that imports it: with the
dedupe the check passes; without it, it fails on that line.

## In the builds

- **The lecture file** imports only the scenes its slides run, the engine's from the engine and
  the course's from the course's folder, so a lecture with no course scene is the size it was.
- **The editor runtime** (the VS Code panel) has every scene, the course's included, as it has
  the engine's: course CI publishes it as before.
- **`lysark dev`** starts afresh when a description in `lysark/scenes/` changes, comes or goes, or
  a scene's `.ts` comes or goes; a change in a scene's code loads the page again.
- **Engine CI** builds the test course's `every-scene` lecture, which now has a slide for `cart`,
  with the engine installed as a course installs it, and `lysark check` compares `cart` with its
  description and counts what it leaves on the GPU. `lysark dev` is checked on that lecture too,
  so the course's scene code is served in dev, and the editor runtime built in the test course is
  checked to have `cart`.

## Messages

Messages that said "engine scene" now say "scene": a scene file's `base:` and a slide's `scene:`
name a scene of the engine's or the course's, and an unknown one is "not a scene of the engine's
or the course's", with the names there are.

## Still to come in step 17

- A scene whose build fails: today a failed course scene leaves the page in a wrong state (the
  last scene's picture over an empty view). The engine will show the slide without its scene
  and say why.
- `lysark check` freeing and counting everything a course scene can make, not only what the
  engine's scenes make.
- Size limits for the files (models, meshes) a course's scene brings with it.
- Type-checking a course's scene code, with declarations for `lysark/api`.
