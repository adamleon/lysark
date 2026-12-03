# A course's own scenes

Step 17 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), its first part, built
2026-12-03: a course can have 3D scenes of its own, beside the engine's, and its lectures use them
as they use the engine's. Its second part, the same day: a scene that fails doesn't stop the deck
(below, "A scene that fails"). Its third part: the deck frees what any of a course scene's objects
holds on the GPU, and `lysark check` counts every WebGL object left (below, "Freed and
counted"). Writing lectures still needs nothing installed; writing a scene needs a clone of the
course with Node, as `lysark dev` does.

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
stops with an error if it isn't: the lecture file of a lecture that runs the scene, and the VS
Code panel showing one, as only those have the scene. A copied scene whose `id` is still the
one it was copied from stops only them. A scene whose code throws as it is imported, before any
of it runs (a statement outside `build()` that fails), is different in the panel: the panel has
every scene of the course, so it stops the panel for every lecture until it is fixed. In the
lecture files it stops only those of lectures that run the scene, which `lysark check` fails.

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
- **A scene's code ends in `.ts` in lower case**: `cart.TS` stops the build, naming the file.
  The lecture imports `cart.ts`, which on Linux (course CI) isn't `cart.TS`.
- **A link counts as the file it links to**, and one that links to nothing as missing. A folder
  is never a scene, whatever its name (`models.yaml/` is a folder of shared files).

## One three.js

A course's scene draws with the engine's three.js, which `lysark/api` hands out as `THREE`. A
scene that imports `three` (or `three/addons/…`) itself gets the engine's copy too, wherever the
course has its own (Vite's `resolve.dedupe`, vite.config.ts). Two copies would make objects the
engine's renderer doesn't know. `lysark check` fails a lecture file in which a second three.js
runs: three.js warns "Multiple instances of Three.js being imported", and the check reports it.
Tried on a stand-in course with its own copy of three.js and a scene that imports it: with the
dedupe the check passes; without it, it fails on that line.

## Files a scene brings

A scene's code can bring files of its own, a model or a picture, usually from a folder inside
`lysark/scenes/` (`lysark/scenes/models/`), which the build doesn't read as scenes. A lecture
file opens from disk and can't load a file at run time, so each file goes into the lecture file
as the scene imports it:

- **`?inline`**: its bytes, as a `data:` URL string, for a model or an image:
  `import markerFile from './models/marker.glb?inline'`. The engine makes it, whatever the
  file's type.
- **`?raw`**: its text, for a text format (a URDF, a Collada file, an SVG).

**A model** (`.glb`, `.stl`) comes with `?inline` and is read with `loadModel` from
`lysark/api`, in a `build()` that returns a promise: `const marker = await
loadModel(markerFile)`. It gives the model's meshes on a group of their own, in the file's units
and axes, with the file's own materials and textures; an STL has none, so give its mesh one. The
build checks the file as it checks a scene file's model ([scene-files.md](scene-files.md),
"Models"): at most 5 MB, its textures at most 2048 pixels on a side, no other file it asks for,
and the rest; a problem stops the build, naming the scene's file and the model. `loadModel` reads
the file as the engine reads a scene file's models, so a GLB's textures come from the file
itself. three.js's own GLTFLoader would give them `blob:` addresses, which `lysark check`
fails a lecture file on.

**Other formats** a scene reads with three.js's loaders, from `three/addons/…` (the engine's
three.js, as above), bringing the file with `?raw`, as robotics reads its robots' Collada and
URDF files. A loader that then asks for another file by its address, a texture say, gets
nothing in a lecture file opened from disk, and `lysark check` names the request.

**What stops the build**, naming the scene's file and the one it imports:

- a file over 5 MB, as for a scene file's model, whatever the file is (a JSON of data too);
- `?url`, or a plain import of a file that isn't code, which is an address either way, or a
  worker (`?worker`), which loads from one;
- a model with `?raw`, whose bytes as text would be broken.

Code a scene imports (its own modules, `lysark/api`, three.js's addons) isn't checked. The check
holds a course's scene code; the engine's own scenes bring their files the same way, the largest,
the Agilus robot's base, under 1 MB. In `lysark dev`, a change to a file brought with
`?inline` loads the page again. The test course's `parts` scene brings a GLB with a texture,
which `lysark check` loads on the `every-scene` lecture with no request and frees with the rest;
a build of the test course was tried with each import above, and each refusal is in the plugin's
tests (vite-plugin-scenes.test.ts).

## A scene that fails

A scene's code can fail as it runs, where no build can see it: `build()` throws, or the promise
it returns rejects (it waits for something it never gets), or `restore()` or `serialize()`
throws. Before, that left the deck in a wrong state: the last scene's picture over an empty view,
and the slide's text never shown. Now:

- **The slide is shown without its scene.** Its text is there, the 3D view is hidden, and no
  picture of the scene before is left over it. What on the slide needs the scene (its joints'
  targets, its camera, its labels, and widgets bound to its channels) is left out. A note in the
  stage's lower left corner says "The 3D scene couldn't be shown" ("3D-scenen kunne ikke vises" in
  a Norwegian course, as `lysark/course.yaml` says) and why, naming the scene: "scene 'cart'
  couldn't be built: the rope was never loaded". The note goes with the slide.
- **The page says it as an error too**, so it is in the browser's console, and the VS Code panel's
  banner shows it on that slide, as it does a feature's error.
- **A build that waits gets 20 s.** One that returns a promise which hasn't settled 20 s later
  fails: "scene 'cart' couldn't be built: it didn't finish within 20 s", and a scene it gives
  after that is never shown. A build that returns its scene at once (the engine's scenes do) is
  never cut short, however long its work takes: the 20 s are for waiting, which is where a scene
  can hang, not for work, which a slow machine makes slower.
- **A scene that failed isn't tried again** until the page loads again: its next slide fails at
  once, with the same note. A build that failed once would most likely fail again, and every slide
  of the scene would wait for it. In `lysark dev` the page loads again when the scene's code
  changes, so a fix is tried at once.
- **`restore()` throwing** (the scene coming back to a slide after one without it) fails as
  "couldn't be shown again", and the scene isn't tried again either. **`serialize()` throwing**
  (the deck leaving the scene) fails as "couldn't be put away", as does a `dispose()` of the
  scene's own throwing as the sweep frees it, or the scene's last frame, the picture held over
  the change, failing to draw. The scene is freed all the same (the sweep frees the rest when one
  `dispose()` throws), and the slide the deck goes to is shown without a scene, with the note
  naming the scene that failed. From the next slide the deck goes on as usual, and the scene
  that failed comes back when a slide shows it again, built anew if its `serialize()` failed.
- **A faster key wins.** When the presenter goes on before a failing scene has failed, the slide
  they go to is shown as usual, without a note; the page still says the error.
- **`lysark check` fails the lecture file**, with the error naming the scene, and **the PDF
  export stops** on the slide: "slide 3: scene 'cart' couldn't be built: …". Both wait up to
  30 s for a slide's scene: one that takes longer, working or waiting, fails them, though the
  deck would only be slow (a build that works without waiting is never timed).

Engine CI checks this on a course of its own, `test/failing-course`, whose scene `broken` waits
and then fails as it is built (`scripts/check-failed-scene.mjs`): the slide's text, the note,
no picture and no label of the scene before, nothing else failing, the next slide of the scene
failing at once, another scene after it shown as usual, a faster key past the failing slide, and
`lysark check` and the PDF export stopping on it.

## Freed and counted

The deck holds one scene's GPU resources at a time (lysark-design.md §4.1). When it leaves a scene,
the engine's sweep (`disposeSceneGraph`, src/scene/dispose.ts) frees what the scene's objects hold
on the GPU and keeps the rest, so the scene comes back at once. A course's scene can have any of
three.js's objects, so the sweep frees what each kind holds:

- meshes (instanced, skinned and batched ones too), lines, points and sprites: their geometries
  and materials, and the materials a mesh's shadow draws with (`customDepthMaterial`,
  `customDistanceMaterial`);
- every texture a material holds, under whatever name, and a shader's in its uniforms, also in an
  array or a struct;
- the textures an object holds itself (an instanced mesh's morph texture, a batched mesh's
  matrices and colours, a spot light's `map`) and a skeleton's bones;
- an instanced mesh's matrices and colours, and each light's shadow map;
- a point light's shadow depth, which three.js 0.185 never frees itself (it makes the texture
  outside its own bookkeeping): the scene manager deletes it just before the sweep.

**`lysark check` counts every WebGL object in the page**, of every kind (buffers, textures,
framebuffers, renderbuffers, programs, shaders, vertex arrays, queries, samplers, transform
feedbacks, sync objects), by wrapping the WebGL context's create and delete calls. On a slide
without a scene, once every scene has been shown and put away, each count must be what it was
before the first scene, but for three.js's own lighting table (a texture) and the programs its
shadow map keeps. three.js's own counts, which the check compared before, know only the
geometries and textures it made for materials: an instanced mesh's buffers, or the point light's
shadow depth, left behind showed only in the new count. The check says what is left: "WebGL
objects left behind by the scenes, of every kind: 2 buffers — something a scene made is still on
the GPU, which the sweep did not free".

What isn't in the scene's graph, the sweep can't find: a render target a scene keeps for a picture
of its own, say. The check fails on it, unless the scene frees it itself as the deck leaves it
("What else a scene leaves", below). One leftover the check can't tell apart: the shadow map
keeps a program for each kind of object it draws, by the material types `MeshDepthMaterial` and
`MeshDistanceMaterial`, so a scene's own depth material of those types, left behind, would pass
as one of them. The sweep frees those (src/scene/dispose.test.ts).

The test course's second scene, `parts` (test/course/lysark/scenes/parts.ts), has one of every
kind, each drawn, and a slide in the `every-scene` lecture, which engine CI checks. Tried both
ways: without the instanced mesh's buffers freed, the check fails on "2 buffers"; without the
point light's shadow depth deleted, on "2 textures", one for each time the check shows the scene.

## What else a scene leaves

The engine puts a scene away by taking its root out of the 3D world and sweeping what the root
holds; what the scene's own code starts, or puts anywhere else, stays. So `lysark check` also
watches the page from just before the first slide. On the same slide without a scene, once the
engine's frame loop has stopped there (lysark-design.md §4), compared with the page as the first
slide started:

- **nothing may still run**: no frame callback and no timer's in a second, no interval alive, and
  no timeout waiting to run. The check says "Still running on slide 9 (no scene), after every
  scene: 1 interval (setInterval), …".
- **nothing may be left on the page**: no listener on the window or the document, added with
  `addEventListener` or set as a property (`window.onkeydown = …`), no element in the page's head,
  its body or the stage's layers, and no object in the 3D world. The check says "Left on the page
  by the scenes: 1 listener: window keydown — …".

And on any slide, no canvas with text drawn in it (`fillText`, `strokeText`) may become a WebGL
texture: text is never drawn in the 3D scene (lysark-design.md §4.2); it goes on the slide, or in
a label anchored to the scene.

**Where a scene stops what it starts.** The engine calls a scene's `serialize()` each time the
deck leaves it, once it is out of sight, and `restore()` each time the deck comes back to it,
before it is seen, with what `serialize()` returned (`undefined` too). A scene whose code starts
something of its own, a frame loop, a timer, a listener on the window, an element on the page,
stops it or takes it away in `serialize()`, and starts it or puts it back in `restore()`; `build()`
starts it the first time. A fan whose blades turn by themselves, faster while a key is held
(test/failing-course/lysark/scenes/fan.ts has the whole of it):

```ts
const start = () => {
  last = undefined
  frame = requestAnimationFrame(turn)
  window.addEventListener('keydown', faster)
  window.addEventListener('keyup', slower)
}
const stop = () => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', faster)
  window.removeEventListener('keyup', slower)
}
start()
return {
  // root, anchors, channels, defaults, defaultGains, dispose as any scene's
  serialize() {
    stop()
  },
  restore() {
    start()
  },
}
```

A render target a scene keeps for a picture of its own is the same: `serialize()` frees it
(`target.dispose()`), and three.js makes it on the GPU again when the scene next draws into it.

Motion like the fan's is the scene's own, outside the engine's frame loop: it measures its own
time, as the fan does, and the engine doesn't know the scene moves, so it doesn't wait for it to
settle before showing the labels, and the PDF export shows it wherever it is. Motion that is
what the slide teaches runs through the scene's channels, which the engine steps and waits for.
A hook for a scene's own code on each frame is a proposal ([lysark-v2.md](lysark-v2.md), section
7, "Scene hooks").

Measured first on the demo, the test course's lectures and the course's lecture: nothing runs and
nothing is left on any of them. The first measurements found two things of the engine's and the
check's own, which it now leaves out: the browser automation's own listeners (only the lecture
file's code counts) and the slide's own content element. A review found a third: the start-up
screen's fallback, a timeout of 10 s the engine never cleared, which failed a lecture whose check
came to its last slide without a scene just then; the engine now clears it as the first slide
shows (src/main.ts), and a timeout set before the deck starts doesn't count.

What the check can't see:

- code a scene file runs at its top level, outside `build()`: it runs as the lecture file loads,
  before the first slide, so what it adds is in the page the check compares with, and stays on
  every slide unseen;
- an element put deeper in the page than its head, its body and the stage's layers, a listener on
  any other element, and one added with `once` that never fires;
- a timer given its code as a string rather than a function: its runs aren't counted, and its
  timeout isn't known to wait (its interval is still known to be alive);
- text that reaches a texture other than from a canvas drawn with `fillText` or `strokeText` (an
  image file, or a canvas made into an image first);
- all of it in a lecture whose every slide has a scene: the check needs a slide without one, and
  says "Still running, and left on the page by the scenes: not checked (no slide without a
  scene)", as it says "GPU memory: not checked".

Engine CI's test course for failures has a lecture for each of the three, each with one scene
that fails only that: `spinner` keeps a frame loop, an interval and a timeout that sets itself
again every 5 s running (`left-running`); `litter` leaves a window listener, a document
`onvisibilitychange`, an element in the body, a style in the head and an object in the 3D world
(`left-on-page`); `signboard` draws text into a texture (`left-text`). And a fourth, `fan`
(`left-nothing`), which the check passes. `scripts/check-left-behind.mjs` builds each and requires
the check to fail the first three on their own line alone, naming each thing, to pass the fan,
and every other line of each to pass. Tried: with any one of the three left out of the check's
verdict, the script fails.

## In the builds

- **The lecture file** imports only the scenes its slides run, the engine's from the engine and
  the course's from the course's folder, so a lecture with no course scene is the size it was.
- **The editor runtime** (the VS Code panel) has every scene, the course's included, as it has
  the engine's: course CI publishes it as before.
- **`lysark dev`** starts afresh when a description in `lysark/scenes/` changes, comes or goes, or
  a scene's `.ts` comes or goes; a change in a scene's code loads the page again.
- **Engine CI** builds the test course's `every-scene` lecture, which has a slide for `cart` and
  one for `parts`, with the engine installed as a course installs it, and `lysark check`
  compares each with its description and counts what they leave on the GPU. `lysark dev` is
  checked on that lecture too, so the course's scene code is served in dev, and the editor runtime
  built in the test course is checked to have `cart`.

## Messages

Messages that said "engine scene" now say "scene". An unknown scene in a scene file's `base:` is
"not a scene of the engine's or the course's", with the names there are. An unknown scene in a
slide's `scene:` is "uses unknown scene 'X'", with the names there are, from the build and in
the panel; when that slide also names a view or a pose, the scene is "neither one of the
lecture's scene files nor a scene of the engine's or the course's".

## Still to come in step 17

- Type-checking a course's scene code, with declarations for `lysark/api`.
