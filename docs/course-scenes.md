# A course's own scenes

Step 17 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), its first part, built
2026-12-03: a course can have 3D scenes of its own, beside the engine's, and its lectures use them
as they use the engine's. Its second part, the same day: a scene that fails doesn't stop the deck
(below, "A scene that fails"). Its third part: the deck frees what any of a course scene's objects
holds on the GPU, and `lysark check` counts every WebGL object left (below, "Freed and
counted"), and fails a scene that leaves a frame loop or a timer running, or a listener, an element
or an object in the 3D world behind (below, "What else a scene leaves", which says too what the
check can't see). Its fourth part: a scene's code can bring files of its own, a model or a picture,
with `?inline` or `?raw`, each at most 5 MB, and reads a model with `loadModel` from
`lysark/api` (below, "Files a scene brings"). Its fifth: a course can have its scene code
type-checked (below, "Type-checked, if the course wants"). Writing lectures still needs nothing
installed; writing a scene needs a clone of the course with Node, as `lysark dev` does.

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
  // … the scene's parts, coloured with sceneColor('--cart-body') and the other tokens the course sets in custom.css
  return { root, anchors: { cart }, channels: { x: new PidChannel({ … }) }, … }
}

const scene: SceneModule = { id: 'cart', build }
export default scene
```

The hard rules hold for a course's scene as for the engine's (lysark-design.md): it never
fetches anything and never imports anything while it runs, so the lecture file still opens from
disk; it draws no text in the 3D view (labels are the slide's `anchored:`); and its colours are
tokens, read with `sceneColor()` when it builds: the theme's named ones, or ones the course sets
in `lysark/custom.css`, never the engine's scene tokens (`--part-*`, `--light-*`), which a later
engine may change (lysark-v2.md section 8, 2026-12-14). The test course's scenes do so: its
custom.css sets `--cart-*` and `--parts-*` for its two scenes, in the colours the engine's
pendulum has, and `theme-tokens.test.ts` fails on a token the course's code reads that is
neither.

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
`lysark/scenes/` (`lysark/scenes/models/`), which the build doesn't read as scenes. It brings a
file one of two ways, which give its code the same value in `lysark dev`, in the editor and in the
lecture file, where the file is part of the page:

- **`?inline`**: its bytes, as a `data:` URL string, for a model, an image or any binary file:
  `import markerFile from './models/marker.glb?inline'`. The engine makes it, whatever the
  file's type: a `.ts` brought this way is its bytes too, not code that runs.
- **`?raw`**: its text, for a text file only (a URDF, a Collada `.dae`, an OBJ, an SVG), saved as
  UTF-8. Vite reads the file as UTF-8, which would break a binary file's bytes, and a text file
  saved another way: UTF-16, as Windows PowerShell's `>` writes it, or Windows-1252, as an old
  editor saves `æøå`. Save it as UTF-8.

**A model** (`.glb`, `.stl`) comes with `?inline` and is read with `loadModel` from `lysark/api`,
in the scene's `build()`, which returns a promise: `const marker = await loadModel(markerFile)`.
It gives the model's meshes on a group of their own, in the file's units and axes, with the file's
own materials and textures, read as a scene file's model with `material: file` is
([scene-files.md](scene-files.md), "A GLB's own materials: `material: file`"): a GLB's textures
come from the file itself, where three.js's own GLTFLoader would give them `blob:` addresses,
which `lysark check` fails a lecture file on. As there, a mesh the file gives no material, and an
STL's, which has none, is grey, the theme's `--object-grey` when `loadModel` is called (so call it
in `build()`, not as the scene's module loads), and every mesh casts and takes the stage's
shadows. The scene's code can change any of it.

The build checks the file as one the lecture file must hold and the graphics card load: at most
5 MB; nothing it asks for outside itself, and no compression, bones or GPU instancing
([scene-files.md](scene-files.md), "Models"); its textures PNG or JPEG, those it draws at most 2048
pixels on a side and 16,777,216 pixels in all, and every image a material it loads names at most
16384 a side, so a browser can open it; each on one of the four sets of texture coordinates
three.js reads (`TEXCOORD_0` to `TEXCOORD_3`), or its shader wouldn't compile; and its points all
numbers. "Draws" is as the file has it: a texture the file leaves off (a clearcoat at 0, a cut-out
material the loader hides) isn't held to the 2048 side, so a scene whose code turns one on draws
an image the build didn't size.
A problem stops the build, naming the scene's file and the model. How the model would look on the
stage isn't checked, as it is for a scene file's: a blended (alpha), see-through
(`KHR_materials_transmission`) or metallic material, or a texture on coordinates the mesh hasn't,
passes, as the scene's code decides how the model looks and can give it materials of its own. The
picture of the stage three.js draws a see-through one from, the engine frees with the scene
("Freed and counted", below). Nor is its size: `loadModel` has no unit, so scale the group in the
scene's code (an STL from CAD is usually in millimetres: `0.001`), as the test course's `parts`
scene does. A course's scene has no
`limits: off`.

**Other formats** a scene reads with a three.js loader from `three/addons/…` (the engine's
three.js, as above), with its `parse()`. A text format comes with `?raw`, as robotics brings its
robots' Collada files. A binary one (an FBX, a binary PLY, a 3MF) comes with `?inline`, and the
scene takes its bytes back from the `data:` URL:
`Uint8Array.from(atob(file.slice(file.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer`.
three.js has no URDF loader: robotics reads its URDFs with the urdf-loader package, which
`lysark/api` doesn't hand out, so a course that reads one adds the package to its own
`package.json` (its types need the `bundler` resolution a course's type check has:
[api.md](api.md)). A loader that asks for another file by its address, a texture say, gets nothing
in a lecture file opened from disk, and `lysark check` names the request. Some make a texture inside
the file a `blob:` address, as GLTFLoader does, which `lysark check` fails too: FBXLoader,
3MFLoader, KMZLoader and USDLoader (USDZLoader). Such a model comes without its textures, or as a
GLB, which `loadModel` reads.

**What stops the build**, naming the scene's file and the one it imports, or what its code does:

- a file over 5 MB, as for a scene file's model, whatever the file is: a JSON of data, and the
  course's own code a scene runs too, the scene's own file among it;
- `?url`, or a plain import of a file that isn't code. In `lysark dev` that is the dev server's
  address, and in the lecture file a `data:` URL, so the scene would run one way in dev and
  another in the lecture file; `loadModel` takes only a `data:` URL;
- a worker (`?worker`, or `new Worker(…)` in the code, unless `Worker` is a name of the code's
  own), which loads its code from a file of its own, and a lecture file opened from disk can't
  start one;
- `import.meta.url` in the code, as in `new URL('./x.bin', import.meta.url)`: a file's address
  again, the dev server's in `lysark dev` and a `data:` URL in the lecture file, and never
  checked;
- `import()` in the code, which runs one way in `lysark dev` and another in the lecture file:
  there the build puts a named file's code in the page, to run as it opens, and one whose name is
  computed can't be loaded from disk. A scene imports what it needs at its top, with
  `import … from`;
- an import from an address on the network (`https://…`, `//…`), a CDN say, which a lecture file
  opened without a network can't load: install the package in the course and import it by name;
- a stylesheet (`import './look.css'`), whose rules would hold on every slide of the lecture, not
  only the scene's: a course's own styles go in `lysark/custom.css`
  ([course-files.md](course-files.md));
- a file with `?raw` that isn't UTF-8: a binary file, a model above all, whose bytes as text
  would be broken, or text saved another way, which the message names when it is UTF-16.

The check holds a course's scene code: the code in `lysark/scenes/`, and the course's own code it
imports, wherever it is in the course (a helper in `lysark/`, say), whose imports are a scene's
too. It finds them through a link as well, any link in the course but in `node_modules` or a
folder whose name starts with a dot: a Windows junction to the course, or a linked folder in
`lysark/scenes/` or deeper (`lysark/scenes/models/robots`). A link to nothing, or one of a loop of
links, is passed over.
A package's own imports aren't checked; `lysark check` names any request one makes in the lecture
file. And however it came to, a build that makes a file beside the lecture
file, which the lecture file would load as it runs, stops, naming the file. The engine's own
scenes bring their files the same way, the largest, the Agilus robot's base, under 1 MB. In
`lysark dev`, a change to a file brought with `?inline` or `?raw` loads the page again, and the
file is checked again as it is: one the build would refuse now fails with the build's message,
and one it refused before, which Vite's dev server would otherwise not know, loads the page
again once it changes. The test course's `parts` scene brings a GLB with a texture, which
`lysark check` loads on the `every-scene` lecture with no request and frees with the rest, and a
text file with `?raw`, which `lysark dev` serves in engine CI's check-dev. Each refusal is in the
plugin's tests (vite-plugin-scenes.test.ts), the code's and a helper's through a real build, one
through a junction to the course, and `lysark dev`'s through a real dev server.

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
- **A scene dropped is put away.** The scene a build gives after its 20 s; one that can't be set
  up, whose defaults can't be filled in (a frozen object) or whose objects from its scene file
  can't be added to it (one on an anchor it hasn't); and one whose `restore()` throws (below) are
  dropped. The engine calls their `serialize()` once as it drops them, so what their `build()` or
  `restore()` started (a frame loop, a timer, a listener) stops, as when the deck leaves a scene
  ("What else a scene leaves", below). Nothing of them is on the GPU: they weren't drawn since
  they were built or last put away. A `serialize()` that throws then is said in the console, and
  the first failure stands.
- **A scene that failed isn't tried again** until the page loads again: its next slide fails at
  once, with the same note. A build that failed once would most likely fail again, and every slide
  of the scene would wait for it. In `lysark dev` the page loads again when the scene's code
  changes, so a fix is tried at once.
- **`restore()` throwing** (the scene coming back to a slide after one without it) fails as
  "couldn't be shown again"; the scene is put away, as above, and isn't tried again either.
  **`serialize()` throwing** (the deck leaving the scene) fails as "couldn't be put away", as does a
  `dispose()` of the scene's own throwing as the sweep frees it, or the scene's last frame, the
  picture held over the change, failing to draw. The scene is freed all the same (the sweep frees
  the rest when one `dispose()` throws), and the slide the deck goes to is shown without a scene,
  with the note naming the scene that failed. From the next slide the deck goes on as usual, and the
  scene that failed comes back when a slide shows it again. One whose `serialize()` threw comes back
  as it was left: not built anew, and its `restore()` not called, as nothing was kept for it to
  have. So what its `serialize()` stopped before it threw stays stopped (a fan whose loop it stopped
  stands still): a scene keeps `serialize()` from throwing, and the note on the slide the deck went
  to says why it did.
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
  outside its own bookkeeping): the scene manager deletes it just before the sweep;
- the materials three.js's shadow map draws every caster with, which it keeps for the page and
  gives each caster's texture: three.js 0.185 changes their shader only when their version
  changes, not their texture, and keeps the last texture when a caster has none, so a later
  scene's shadow loaded a textured caster's texture onto the GPU again after the sweep, for good.
  The renderer draws every caster's shadow with `renderBufferDirect` and no scene, a batched
  mesh's too, and the engine notes each such material as it is drawn with; the scene manager
  frees them just before the sweep, and three makes them afresh (src/scene/shadow-depths.ts);
- the picture of the stage three.js draws a see-through material from (a `MeshPhysicalMaterial`
  with `transmission` above 0, or a model's with `KHR_materials_transmission`): a render target
  the size of the view, which three.js 0.185 keeps in its renderer for the rest of the page, where
  no object of the scene's holds it. three gives the material its texture as it draws it, and the
  engine notes the target then; the scene manager frees it just before the sweep, and three makes
  it afresh for the next see-through draw (src/scene/transmission-targets.ts).

**`lysark check` counts every WebGL object in the page**, of every kind (buffers, textures,
framebuffers, renderbuffers, programs, shaders, vertex arrays, queries, samplers, transform
feedbacks, sync objects), by wrapping the WebGL context's create and delete calls. On the
lecture's last slide without a scene, once every scene has been shown and put away, each count must
be what it was before the first scene, but for three.js's own lighting table (a texture). three.js's
own counts, which the check compared before, know only the geometries and textures it made for
materials: an instanced mesh's buffers, or the point light's shadow depth, left behind showed only
in the new count. The check says what is left: "WebGL objects left behind by the scenes, of every
kind: 2 buffers — something a scene made is still on the GPU, which the sweep did not free". In a
lecture with a widget or a course's script, a failing GPU line ends saying one may have left it, as
the scenes' lines do (below): GPU memory isn't tied to anyone's code ([course-widgets.md](course-widgets.md),
[course-scripts.md](course-scripts.md), "What a script leaves").

What isn't in the scene's graph, the sweep can't find: a render target a scene keeps for a picture
of its own, say. The check fails on it, unless the scene frees it itself as the deck leaves it
("What else a scene leaves", below). A scene that makes a three.js renderer of its own as it is
built or shown fails the count whatever it frees: three.js 0.185 never deletes the objects a
renderer makes for itself as it starts (3 framebuffers and 4 textures), not even in `dispose()`.
(One made as the scene's module loads is made before the deck starts, so it is counted in the
start, and lives as long as the page, as the deck's own renderer does.)

**A lost WebGL context.** A browser may lose a page's WebGL context, and give it back. three.js
gives the deck's back by itself and draws as before, but it makes its own objects anew as it does
(3 framebuffers and 4 textures), and starts its counts again, so the check can't tell them from what
a scene left. Engine CI's browser lost one as it started, once in sixty runs, and the check failed
a lecture for "4 textures, 3 framebuffers" ([context-loss-proposal.md](context-loss-proposal.md)).
So the check notes each loss of the engine's context, and a run that lost it checks neither GPU
line ("not checked, as the WebGL context was lost in this run"); then it checks the lecture once
more, in a new browser:

- with no loss the second time, that run's verdict stands, after a line saying when the first lost
  it: "WebGL context: lost in the check's first run (on slide 1, before the deck drew anything in
  3D, given back), so the lecture was checked again in a new browser, with no loss". A loss makes
  three.js log an error for each shader it links meanwhile, and one as three.js makes the deck's
  renderer keeps the deck from starting (three reads the shaders' precision from the context, null
  once it is lost, and throws), so for those the second run's verdict stands; what else the first
  run found, of a kind the second found none of (a page error, a request, something left on the
  page), fails it too, said as the first run's, as a lecture's own error seen once is still its
  own (of a kind the second found too, only the second's are said: mostly the same findings, but
  one the first run alone found of that kind goes unsaid, as the check doesn't match the two
  runs' lines; it fails either way);
- lost again, the check fails, the loss its first problem, saying where each came: run the check
  again, and if it comes again, look at the slide named, whose scene may need more of the GPU than
  the machine has.

In GitHub Actions a loss is also a warning annotation, which can be read without signing in, from
`lysark check`, `lysark site` and the engine's own checks alike. Once the deck has started, only
the engine's canvas counts: code that frees what it made and then ends a WebGL context of its own
on purpose (`WEBGL_lose_context`'s `loseContext()`) passes. Before, a loss of any canvas counts:
which is the engine's can't be told yet, as a course's modules run before the deck's and may make
one of their own, and a loss as three.js makes the deck's renderer keeps the deck from starting.
So a context a module ends on purpose as it loads counts too, but only in a lecture whose deck
didn't start, which fails anyway: the loss line then comes before the deck's own error. The
failing course's scene `blackout` loses the deck's context, and
gives it back, each time it is shown, and engine CI requires the check to fail its lecture
`lost-context` on the loss alone; its scene `blackout-at-start` loses it as three.js makes the
deck's renderer, and the check must see that loss in its lecture `lost-at-start`, though the deck
never starts (scripts/check-lost-context.mjs). How the second run's verdict is made,
scripts/check-offline.test.mjs tests.

The test course's second scene, `parts` (test/course/lysark/scenes/parts.ts), has one of every
kind, each drawn, and a slide in the `every-scene` lecture, which engine CI checks. Tried both
ways: without the instanced mesh's buffers freed, the check fails on "2 buffers"; without the
point light's shadow depth deleted, on "2 textures", one for each time the check shows the scene;
without the shadow map's materials freed, once the model the scene brings casts a shadow, on
"1 texture", the model's, loaded again by the next scene's shadow; and without the see-through
bead's picture of the stage freed, on "1 texture, 2 framebuffers, 3 renderbuffers".

## What else a scene leaves

The engine puts a scene away by taking its root out of the 3D world and sweeping what the root
holds; what the scene's own code starts, or puts anywhere else, stays. So `lysark check` also
watches the page from just before the first slide. On the lecture's last slide without a scene,
the one the GPU check uses ("Freed and counted", above), once every scene has been shown and put
away and the engine's frame loop has stopped there (lysark-design.md §4), compared with the page
as the first slide started:

- **nothing may still run**: no frame callback and no timer's in a second, no interval alive, and
  no timeout waiting to run. The check says "Still running on slide 9 (no scene), after every
  scene: 1 interval (setInterval), …".
- **nothing may be left on the page**: no listener on the window or the document, added with
  `addEventListener` or set as a property (`window.onkeydown = …`), no element in the page's head,
  its body or the stage's layers, and no object in the 3D world. The check says "Left on the page
  by the scenes: 1 listener: window keydown — …".

What a slide's widget's or course script's code was seen to start or put there is said on a line
of its own instead ([course-widgets.md](course-widgets.md), "What a widget leaves";
[course-scripts.md](course-scripts.md), "What a script leaves"); the rest is said as the scenes',
and, in a lecture with a widget or a script, as maybe one's, from code the check couldn't tie to
it.

And on any slide, no canvas with text drawn in it (`fillText`, `strokeText`) may become a WebGL
texture: text is never drawn in the 3D scene (lysark-design.md §4.2); it goes on the slide, or in
a label anchored to the scene.

**Where a scene stops what it starts.** The engine calls a scene's `serialize()` each time the
deck leaves it, once it is out of sight, and `restore()` each time the deck comes back to it,
before it is seen, with what `serialize()` returned (`undefined` too), unless its `serialize()`
threw ("A scene that fails", above). A scene whose code starts something of its own, a frame
loop, a timer, a listener on the window, an element on the page, stops it or takes it away in
`serialize()`, and starts it or puts it back in `restore()`; `build()` starts it the first time,
and a scene built but never shown gets its `serialize()` all the same. A fan whose blades turn
by themselves, faster while a key is held (test/failing-course/lysark/scenes/fan.ts has the whole
of it):

```ts
const start = () => {
  speed = 1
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

What happens while a scene is put away, it doesn't hear: the fan's `keyup`, when the key held
as the deck left it is let go on the next slide. So `start()` begins from the scene's own state
(`speed = 1`), not from what its listeners last heard.

A render target a scene keeps for a picture of its own is the same: `serialize()` frees it
(`target.dispose()`), and three.js makes it on the GPU again when the scene next draws into it,
but empty. A scene that draws its picture once draws it again after `restore()` (it sets its
`drawn` flag back, say), or the picture is blank when the deck comes back.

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

**What the check can't see.** It watches frame callbacks, timeouts and intervals, listeners on
the window and the document, elements directly in the page's head, its body and the stage's
layers, and the 3D world. What a scene leaves anywhere else passes:

- what a scene file's code adds once at its top level, outside `build()` (a listener, an element,
  a single timeout): it runs as the lecture file loads, before the first slide, so it is in the
  page the check compares with. What keeps running there is seen when it runs in the second the
  check watches: a frame loop always, and an interval or a timeout that sets itself again when it
  runs at least once a second. A slower one passes or fails by its timing, as the next one does
  (a timeout that sets itself again fails once it has set itself again since the deck started).
  `serialize()` can't stop what the scene didn't start: start it in `build()`;
- a timeout a scene sets once and never clears, when it runs out before the second the check
  watches on its last slide without a scene, which begins once that slide is shown and the
  engine's frame loop has stopped there. One still waiting then, or running in that second,
  fails; which it is depends on its delay, on where the scene is in the lecture and on the
  machine's speed, so such a scene can pass on one machine and fail on another. A scene clears its
  timeouts in `serialize()`;
- a listener on anything else (an element, `matchMedia(…)`, `visualViewport`, `document.fonts`), an
  observer (`ResizeObserver`, `MutationObserver`), a loop of `requestIdleCallback` or of a
  `MessageChannel`, sound left playing, and a listener added with `once` that never fires;
- an element anywhere else (deeper, or in `<html>` beside the head and the body), and a change to
  an element already there (a class on the body, the canvas's cursor);
- a timer given its code as a string rather than a function: its runs aren't counted, and its
  timeout isn't known to wait (its interval is still known to be alive);
- text that reaches a texture other than from a canvas drawn with `fillText` or `strokeText` (an
  image file, or a canvas made into an image first);
- what is still running and what is left on the page, in a lecture whose every slide has a scene:
  those two need a slide without one, and the check says "Still running, and left on the page by
  the scenes: not checked (no slide without a scene)", as it says "GPU memory: not checked". Text
  drawn into a texture is checked in any lecture;
- in a run that lost the deck's WebGL context, the GPU, and a console error, or a deck that didn't
  start, seen in that run alone, which a loss can cause ("Freed and counted", above); and, once
  the deck has started, a loss of any WebGL context but the deck's.

Seeing more of it is a proposal ([lysark-v2.md](lysark-v2.md), section 7, "What `lysark check`
can't see a scene leave").

Engine CI's test course for failures has a lecture for each of the three, each with one scene
that fails only that: `spinner` keeps a frame loop, an interval and a timeout that sets itself
again every 5 s running (`left-running`); `litter` leaves a window listener, a document
`onvisibilitychange`, an element in the body, a style in the head and an object in the 3D world
(`left-on-page`, whose scene's slide also has a widget and a script that put away what they
start: the check gives neither a line, and the verdict ends saying a widget or a script may have
left it); `signboard` draws text into a texture (`left-text`). And a fourth, `fan`
(`left-nothing`), which the check passes, with a widget and a script that put away what they
start; and a widget's (`left-by-widget`, course-widgets.md) and a script's (`left-by-script`,
course-scripts.md). `scripts/check-left-behind.mjs` builds each and requires the check to fail
the first three on their own line alone, naming each thing, to pass the fan, and every other line
of each to pass. That line is then the one problem the check gives, which
`lysark site` leads its failure with, so the course's run names what the scene left rather than
the check's first line. Tried: with any one of the three left out of the check's verdict, the
script fails.

## In the builds

- **The lecture file** imports only the scenes its slides run, the engine's from the engine and
  the course's from the course's folder, so a lecture with no course scene is the size it was.
- **The editor runtime** (the VS Code panel) has every scene, the course's included, as it has
  the engine's: course CI publishes it as before.
- **`lysark dev`** starts afresh when a description in `lysark/scenes/` changes, comes or goes, or
  a scene's `.ts` comes or goes; a change in a scene's code loads the page again, code whose first
  load failed (an import refused, a syntax error) too, which Vite's dev server leaves alone as it
  never read its imports.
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

## Type-checked, if the course wants

The build only strips a scene's types; it never checks them. A course that wants its scene code
checked before it runs (a misspelled name, a string where a number belongs) runs
`npx lysark typecheck`, which says the line that installs TypeScript and three.js's types the
first time, and reads `lysark/api`'s declarations from the engine: [api.md](api.md), "How course
code is type-checked". Nobody has to; a course without it builds as before.
