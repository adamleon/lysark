# `lysark/api`: the reference

Every name `lysark/api` hands out, one entry each: what it is, its signature or its members as the
engine declares them, and how a course's scene, widget or script, or an engine module, uses it.
What the API is for, how its versions work and how course code is type-checked are in
[api.md](api.md); how to write a scene, a widget or a script is in
[course-scenes.md](course-scenes.md), [course-widgets.md](course-widgets.md) and
[course-scripts.md](course-scripts.md). A test, `api-reference.test.ts`, holds each entry's
signature and members to the declarations a course is type-checked against (`types/api.d.ts`,
made from `src/api.ts`), so they are true of the engine this page came with; what an entry says a
member does isn't checked. Step 19 of [lysark-v2.md](lysark-v2.md#6-work-order), its fifth change
(2026-12-26).

A course's code takes all of these from `lysark/api`, three.js too (as `THREE`), and nothing else
of the engine's, except a three.js add-on, which it imports from `three/addons/…` itself (below,
`THREE`). The test course's cart scene imports:

```ts
import { buildStage, disposeSceneGraph, PID, PidChannel, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'
```

In an entry, a member written `name?` is optional, and one written `name(a, b)` is a method, or a
property that holds a function, with its parameters' names. `THREE.Group` and the like are
three.js's types, as `THREE` gives them. An engine tag that removes or renames a name here, or
changes one so code using it can break, is a major one; one that adds a name, or grows one
compatibly, a minor one ([api.md](api.md#the-versioning-rule)).

A course's code reads colours with `themeColor` and `sceneColor`, and only the tokens
`lysark/theme.yaml` can set (`--accent`, `--plot-1` and the others,
[course-files.md](course-files.md#the-theme-lysarkthemeyaml-the-easy-level)) or its own
`custom.css` sets, never the engine's other tokens (below, `themeColor`).

## three.js

### `THREE`

A namespace: three.js, the engine's own copy, which a course's code takes from `lysark/api` and
doesn't install. A course's scene builds its objects with it, so they are objects the engine's
renderer knows ([course-scenes.md](course-scenes.md#one-threejs)).

The engine pins three.js 0.185.1. Its add-ons, its model loaders among them (`GLTFLoader`, `STLLoader`, `ColladaLoader`), aren't in `THREE`: a scene
reads an STL or GLB model with `loadModel`, and imports any other add-on from `three/addons/…`
itself, which gets the engine's copy too. An update of three.js is a major engine tag when
three.js's migration guide lists a removal or a change in what it hands out, otherwise a minor
one, and its release note names the new version.

## A scene

### `PID`

A class: the PID controller a channel runs, which turns a joint's error into a torque each step,
τ = Kp·e + Ki·∫e·dt + Kd·ė, held between `outMin` and `outMax`. A scene makes one for each of its
channels and gives it to `new PidChannel(…)`, which calls its `step`; the engine sets its gains
as each slide of the scene is entered, the scene's `defaultGains` and then a slider's `pid:`
([lysark-design.md](lysark-design.md#43-state-model)).

```ts
new PID(params: PidParams)
```

| Member | What it is |
| --- | --- |
| `kp` | the proportional gain |
| `ki` | the integral gain, 0 unless given |
| `kd` | the derivative gain, 0 unless given |
| `outMin` | the lowest output, `-Infinity` unless given |
| `outMax` | the highest output, `Infinity` unless given |
| `step(measured, setpoint, dt)` | one step of `dt` seconds: the output for the error `setpoint − measured` |
| `resetIntegral()` | clears the integral; the channel calls it when its joint reaches a stop |
| `reset()` | clears the integral and the last error, so the next step has no derivative kick; a scene calls it in `restore()`, as the test course's cart does, so its PID doesn't go on from the error it was left with |

The derivative is of the error, so a setpoint that jumps gives a kick, held within the bounds;
the first step after `new` or `reset()` has none. The integral sums `ki`·e·dt, not e·dt, so
raising `ki` on a live slide adds no sudden torque from the error before; and it stops growing
while the output is held at a bound in the error's direction.

### `PidChannel`

A class: a joint, or another value a scene's slides move, as a unit mass its PID pushes: the
PID's output is its acceleration (ẍ = τ), so it overshoots and settles as the gains say,
ζ ≈ Kd / (2·√Kp). A scene makes one for each joint and channel its `.yaml` names and returns
them in its `channels`; the engine steps those of the scene shown, in steps of 1/240 s, and
slides, sliders, idle and scripts move them by their `setpoint`
([course-scenes.md](course-scenes.md#writing-one)).

```ts
new PidChannel(options: PidChannelOptions)
```

| Member | What it is |
| --- | --- |
| `x` | the position, the joint's value; starts at `x0` |
| `v` | the velocity; starts at 0 |
| `setpoint` | the target the PID drives `x` to; starts at `x0` |
| `pid` | its PID, whose gains the engine sets as each slide is entered |
| `min` | the lower stop, `-Infinity` unless given |
| `max` | the upper stop, `Infinity` unless given |
| `playback` | `{ x, v }` to replay each step in place of the PID, or `null` for the PID's control |
| `step(dt)` | one step of `dt` seconds, then `apply(x)`; the engine calls it |
| `error()` | `setpoint − x`, or 0 during playback |
| `velocity()` | `v` |

At a stop the channel holds `x` there and zeroes its velocity and its PID's integral. Robotics'
trajectory and a course's script set `playback`, whose `x` is held within the stops too. A
plot's `measured`, `setpoint` and `error` read `x`, `setpoint` and `error()` (`readField`), and
the engine reads `error()` and `velocity()` to tell when the motion has settled: once every
channel's `error()` is within 0.001 and its `velocity()` within 0.01, in the channel's own unit,
for 0.15 s. The PDF's picture of a slide waits for that, up to 4 s ([pdf-clock.md](pdf-clock.md)).

### `buildStage`

A function: the floor a scene stands on, with its lights: a group named `stage` with a
hemisphere light, a key light whose shadows reach every part within 3 m of the origin (not
always one farther out), a grid 5 m across in squares of 20 cm, and a ground under it that shows the
shadows. A scene adds it to its root in `build()`,
`root.add(buildStage())`, so it is shown and freed with the scene; its colours are the theme's
as it is called, so call it in `build()`, not as the scene's module loads
([course-scenes.md](course-scenes.md#writing-one)).

```ts
buildStage(): THREE.Group
```

### `disposeSceneGraph`

A function: frees what the objects under `root` hold on the GPU (their geometries, their
materials, the textures those and the objects hold, an instanced mesh's buffers and each light's
shadow map) and leaves the objects as they are, so three.js loads them onto the GPU again when the
graph is next drawn. The
engine runs it on a scene's root each time the deck leaves the scene; a scene's own `dispose()`
calls it on its root, as the test course's scenes do
([course-scenes.md](course-scenes.md#freed-and-counted)).

```ts
disposeSceneGraph(root: THREE.Object3D): void
```

Each geometry, material and texture is freed once, however many objects share it, and one whose
`dispose()` throws doesn't stop the others: the first error is thrown once all are freed. It
can't find what isn't in the graph, such as a render target a scene keeps for itself: the scene
frees that in its `serialize()`, or `lysark check` fails the lecture on it. Nor does it free what
three.js 0.185 never frees itself: a point light's shadow depth, and what three.js's renderer
keeps for the whole page, the materials it draws every shadow's casters with and the picture a
see-through material is drawn from. The engine frees those itself as the deck leaves the scene,
just before the sweep.

### `channelNamed`

A function: the entry of `channels` named `name`, or `undefined`, from the object's own keys
only, so a name every object has (`constructor`, `toString`, `__proto__`) finds nothing, as a
misspelled one does. A course's widget or script finds the channel a slide names with it: a widget
with `channelNamed(ctx.scene()?.channels ?? {}, name)`, a script with
`channelNamed(entry.scene.channels, name)` ([course-widgets.md](course-widgets.md#writing-one)).

```ts
channelNamed<T>(channels: Record<string, T>, name: string): T | undefined
```

### `loadModel`

A function: reads a `.glb` or `.stl` a scene brings with `?inline`, and gives its meshes on a
group of their own, in the file's own units and axes, with a GLB's own materials and textures. Only
the meshes are kept: a GLB's lights, cameras, lines and points are left out, and its animations
aren't used. A scene calls it in `build()`, which then returns a promise:
`const marker = await loadModel(markerFile)`
([course-scenes.md](course-scenes.md#files-a-scene-brings)).

```ts
loadModel(file: string): Promise<THREE.Group>
```

A mesh the file gives no material, and an STL's, is grey, the theme's `--object-grey` as
`loadModel` is called, and every mesh casts and takes the stage's shadows; the scene's code can
change both. Unlike a scene file's model it has no `unit`: the scene scales the group (an STL
from CAD is usually in millimetres, `0.001`). The promise rejects when `file` isn't a `.glb` or
`.stl` brought with `?inline`, or the file can't be read.

### `SceneModule`

An interface: what a scene's file gives as its default export, `{ id, build }`. The deck checks
that `id` is the scene's name and stops with an error if it isn't, and calls `build()` the first
time a slide shows the scene, keeping what it gives until the page loads again
([course-scenes.md](course-scenes.md#writing-one)).

| Member | What it is |
| --- | --- |
| `id` | the scene's name, its file's (`cart` for `cart.ts`), which slides write in `scene:` |
| `build()` | makes the scene, or a promise of it, which the deck waits 20 s for |

### `SceneInstance`

An interface: a scene as its `build()` gives it: its 3D graph, the nodes slides name in it, its
channels, its defaults, and the calls the deck makes as it leaves the scene and comes back. The
deck shows `root` while a slide has the scene. Each time it leaves the scene it calls `serialize()` and
then frees what the scene holds on the GPU, and each time it comes back it calls `restore()`.
The scene stops in `serialize()` what its own code started (a frame loop, a timer, a listener)
and starts it again in `restore()` ([course-scenes.md](course-scenes.md#what-else-a-scene-leaves)).

| Member | What it is |
| --- | --- |
| `root` | the scene's whole 3D graph, its lights included |
| `anchors` | named nodes for the camera's `lookAt`, labels and a scene file's objects |
| `channels` | a `PidChannel` for each joint and channel, by the name slides write |
| `defaults` | the joints and camera every slide of the scene starts from; a slide's own targets go over them |
| `defaultGains` | each channel's gains, set as every slide of the scene is entered |
| `serialize()` | called as the deck leaves the scene; what it returns goes to `restore()` |
| `restore(state)` | called as the deck comes back, with what `serialize()` returned |
| `dispose()` | a full teardown, which the engine never calls: what the scene's own code starts it stops in `serialize()`, not here; the test course's scenes call `disposeSceneGraph(root)` in it |

`defaults.joints` and `defaultGains` need only name what differs from how the channels are
built. As the scene is built, the engine fills in the rest with each channel's setpoint and gains,
assigning new objects to the scene's `defaults` and `defaultGains`, and adds a lecture's
scene-file objects to its `anchors` by their names. So `defaults` and `defaultGains` must be
properties the engine can set, and `anchors` an object it can add to (none of them frozen), or
the scene fails as it is built. `defaults.camera` needs `lookAt` and `offset`, or the console
warns. The anchors the scene's own code gives are those its `.yaml` lists, which `lysark check`
compares.

### `GainDefaults`

An interface: one channel's gains, as a scene's `defaultGains` gives them. The engine sets them on
the channel's PID as each slide of the scene is entered, before a slider's `pid:`, so a slide
teaches with the same gains however it was reached
([lysark-design.md](lysark-design.md#43-state-model)).

| Member | What it is |
| --- | --- |
| `kp` | the proportional gain |
| `ki` | the integral gain |
| `kd` | the derivative gain |

### `PidParams`

An interface: what `new PID(…)` takes, its gains and the bounds of its output. A scene can spread
its `defaultGains` entry into it, `new PID({ ...defaultGains.x, outMin: -20, outMax: 20 })`, so
the PID is built with the gains its slides set
([lysark-design.md](lysark-design.md#43-state-model)).

| Member | What it is |
| --- | --- |
| `kp` | the proportional gain |
| `ki?` | the integral gain, 0 without |
| `kd?` | the derivative gain, 0 without |
| `outMin?` | the lowest output, none without |
| `outMax?` | the highest output, none without |

### `PidChannelOptions`

An interface: what `new PidChannel(…)` takes: where the joint starts, its PID, its stops, and the
call that moves the scene's part with it. A joint's stops are the limits its scene's `.yaml`
gives it: `lysark check` compares the two
([course-scenes.md](course-scenes.md#writing-one)).

| Member | What it is |
| --- | --- |
| `x0` | the start position, and the first setpoint |
| `pid` | the PID the channel runs, one for it alone: a PID keeps its last error and integral |
| `min?` | the lower stop, none without |
| `max?` | the upper stop, none without |
| `apply?(x)` | called with the position after each step, to move the scene's part there |

## A course's widget

### `parseBinding`

A function that reads a binding as a slide writes it in a widget's `channel` parameter, `joint2`
or `joint2.error`, as the channel's name and which of its values to read. A course's widget calls
it in its builder, finds the channel with `channelNamed` and reads it with `readField` as it
draws, as the engine's plot does ([course-widgets.md](course-widgets.md#writing-one)).

```ts
parseBinding(bind: string): ParsedBinding
```

A binding without a dot reads `measured`. When what follows the first dot is exactly `measured`,
`setpoint` or `error`, that is the field. Otherwise the whole binding is the channel's name, with
`measured`, so `joint2.speed` finds no channel and the widget can say so, rather than quietly
reading `joint2`.

### `readField`

A function that gives a channel's value now, as a binding names it: for `measured` the channel's
`x`, for `setpoint` its `setpoint`, for `error` its `setpoint` minus `x`. A course's widget calls
it each time it draws, with the channel `channelNamed` found and the field `parseBinding` gave
([course-widgets.md](course-widgets.md#writing-one)).

```ts
readField(channel: PidChannel, field: ChannelField): number
```

While the channel plays back what a trajectory or a script set (`PidChannel.playback`), `error`
is 0: there is no setpoint to chase then.

### `ParsedBinding`

An interface: what `parseBinding` gives, a channel's name and which of its values to read. A
widget looks the name up in its scene's channels with `channelNamed`, and hands the channel and
the field to `readField` ([course-widgets.md](course-widgets.md#writing-one)).

| Member | What it is |
| --- | --- |
| `channel` | the channel's name: the binding before its first dot when a field follows it, otherwise the whole binding |
| `field` | the value to read: `measured` when the binding names none |

### `ChannelField`

A type: which of a channel's values a binding reads, `measured` (its `x`), `setpoint`, or `error`
(its `setpoint` minus `x`). `parseBinding` gives one and `readField` takes one. A widget's
description lists in `fields` which of them a slide may write after a `channel` parameter's dot
([widgets.md](widgets.md#a-description-plot)). List only these three: the build takes any word
there, but `parseBinding` reads any other (`x.velocity`) as part of the channel's name, so the
widget finds no channel.

```ts
type ChannelField = 'measured' | 'setpoint' | 'error'
```

## A course's script

### `Script`

An interface: a course's script, the default export of its `lysark/scripts/<name>.ts`, which the
engine calls while a slide that runs it (`script: <name>`) is shown: as the slide is entered, as
its reveal step changes, in each frame and as the slide is left. Its type parameter is the type
of the script's settings, which `start` gets (`Script<SwaySettings>`); that type has the script's
`name` too, as `script:` gives it (`name: 'sway'`). Without a type parameter the settings are a
`ScriptSpec`
([course-scripts.md](course-scripts.md#writing-one)).

| Member | What it is |
| --- | --- |
| `start?(entry)` | the slide is entered, its scene in place and its joints set; `entry` is a `ScriptEntry` |
| `reveal?(step, now)` | the slide's reveal step changed, forward or back; not as the slide is entered, and never in the PDF |
| `frame?(now, dt)` | each frame, before the motion is stepped, so a setpoint it sets is read this frame; `now` in ms, `dt` in s |
| `stop?()` | the slide is left: stops what `start` started. The next slide's joints and gains are set already, and the engine puts them back as that slide set them after `stop()`, whatever it did to them, and ends any playback |

Each call is optional, and none may give back a promise, so none may be `async`. A default
export that isn't an object, or a call that isn't a function or is `async` or a generator, fails
the script as the slide is entered, before any of it is called. A call that throws, or gives back
a promise, stops the script: the engine calls its `stop()`, unless that was the call that failed,
and nothing more of it until the slide is entered again. The slide stays shown, and the error
names the script and is reported as an uncaught one: `lysark check` fails the lecture, and
`lysark pdf` stops on it ([course-scripts.md](course-scripts.md#a-script-that-fails)).

### `ScriptEntry`

An interface: what a script's `start` is called with, the slide's entry as every feature gets it
(`SlideEntry`), with the scene never null, and the script's own settings, the reveal step the
slide is entered at, and whether the page is the PDF. Its type parameter is the settings' type, as
`Script`'s is ([course-scripts.md](course-scripts.md#writing-one)).

| Member | What it is |
| --- | --- |
| `scene` | the slide's scene, built: a script runs only on a slide whose scene is shown |
| `settings` | the slide's `script:` as the build checked it, its `name` and settings with the defaults filled in: a copy, the script's own for this entry |
| `step` | the reveal step the slide shows as it is entered, from 0: forward 0, backward its last, or another if a step was taken while it was being entered; in the PDF its last |
| `steps` | the slide's last reveal step: 0 on a slide without a `<!-- pause -->` |
| `printing` | whether the page is in the print theme, the PDF or a preview of it: there the script is started at the slide's last step, gets no `reveal`, and must hold one still state |
| `slide` | the slide, compiled (`CompiledSlide`) |
| `boundary` | whether a scene boundary was crossed to get here: the camera cuts rather than flies |
| `now` | the frame clock's time as the slide is entered, in ms: the clock `reveal` and `frame` get too |

### `ScriptSpec`

A type: a slide's `script:` as the build checked it against the script's `.yaml`, the script's
`name` and its settings, a default filled in for each the slide left out that has one. The
compiled slide carries it as `script`. It is the settings' type of a `Script` or `ScriptEntry`
written without a type parameter; a script with settings names its own type instead, as the test
course's `sway` does (`Script<SwaySettings>`, [course-scripts.md](course-scripts.md#on-a-slide)).

```ts
type ScriptSpec = { name: string } & Record<string, unknown>
```

## Colours and words

### `themeColor`

A function: a colour token's value on the page as it is now, as text, such as
`themeColor('--background')` → `'#17161b'`. A course's widget colours what it draws on the page
with it, as the engine's plot colours its axes and lines
([course-files.md](course-files.md#the-theme-lysarkthemeyaml-the-easy-level)).

```ts
themeColor(token: string): string
```

A course's code reads the theme's names (`--accent`, `--plot-1` and the others `theme.yaml` can
set) and tokens its own `custom.css` sets, never the engine's other tokens, such as its scenes'
`--part-*` and `--light-*`, which a later engine may change. It reads them when the widget is made
or draws, never as its module loads, which comes before the page has set its theme, so the PDF's
print colours would be missed. A token that isn't set is an error in the console, which fails
`lysark check`, and gives grey. For anything three.js draws, use `sceneColor`.

### `themeFont`

A function: a canvas font of `px` pixels in the theme's text font (`--font-text`), such as
`themeFont(11)` → `'11px system-ui, -apple-system, sans-serif'`, for text a widget draws on a
canvas. The engine's plot labels its axes with it; a widget reads it when it is made or draws, as
it reads `themeColor` ([course-files.md](course-files.md#the-theme-lysarkthemeyaml-the-easy-level)).

```ts
themeFont(px: number): string
```

### `sceneColor`

A function: a colour token's value for the 3D view, as `themeColor` gives it, checked to be one
three.js reads. A scene's code colours its materials and lights with it as `build()` makes them,
such as `new THREE.MeshStandardMaterial({ color: sceneColor('--cart-body') })`
([course-scenes.md](course-scenes.md#writing-one)).

```ts
sceneColor(token: string): string
```

Use it for anything three.js draws. three.js reads fewer ways of writing a colour than the
browser: `'#rrggbb'`, `'rgb(r, g, b)'`, `'hsl(h, s%, l%)'` and the colour names, but not
`oklch(…)`, `color-mix(…)` or `rgb(r g b)` without commas. A colour it can't read keeps the colour
it had, with a warning at most; `sceneColor` makes that an error in the console, which fails
`lysark check`, and gives grey. Which tokens to
read, and when, is as for `themeColor`: never the engine's scene tokens (`--part-*`, `--light-*`),
which a later engine may change, and always as the scene builds, as the test course's cart reads
its own `--cart-*`.

### `inLanguage`

A function: the entry for the deck's language in a table with one for each language the engine's
words come in, such as `inLanguage({ en: 'Run', nb: 'Kjør' })`. The deck's language is `language:`
in the course's `lysark/course.yaml`, English without one
([course-files.md](course-files.md#the-course-setting-file-lysarkcourseyaml)); robotics' widgets
take their buttons' words and default titles from it, and a course's widget can do the same.

```ts
inLanguage<T>(table: Record<Language, T>): T
```

`Language`, which `lysark/api` doesn't name, is `'en' | 'nb'`, so the table has both. Call it when
the widget is made, not as its module loads: the deck sets its language at start-up, after the
course's code has loaded, so a call before then gets English.

## A module's page half

A course's widget uses `WidgetBuilder`, `WidgetContext`, `WidgetHandle`, and `createSlider` with
its `Slider` and `SliderOptions`, from this group, and a script gets a `SlideEntry`'s fields in its `ScriptEntry`. The rest is for an
engine module, which a course doesn't have.

### `createSlider`

A function: makes a slider, a range input with its label and its value in a row above it, which
calls `onInput` with each value it is moved to. It is the control of the engine's `slider`
widget ([slides.md](slides.md#slider)) and of robotics' `path`; a widget's builder, a course's
or a module's, can make one and give its `el` as the widget's element, or put it in its own.

```ts
createSlider(opts: SliderOptions): Slider
```

### `EngineModule`

An interface: an engine module's page half, the default export of its `runtime.ts`
([registries.md](registries.md#modules)). The page calls its `install` once as it starts, for
each module the deck brings, after the engine's own features and its `slider` builder, and
before the deck's widget builders, the scripts' feature and the first slide. Robotics is the
only one; a course has no modules of its own.

| Member | What it is |
| --- | --- |
| `name` | the module's name (robotics' is `robotics`) |
| `install(host)` | adds the module's features and widget builders to those `host` gives |

### `EngineHost`

An interface: what a module's `install` is given, the page's features and widget builders to
add its own to, the 3D world, the loop's wake, and whether the page is in the PDF's theme
([features.md](features.md#modules)). Every module gets the same features and builders.

| Member | What it is |
| --- | --- |
| `features` | the page's `Features`, whose `add` takes the module's features |
| `widgets` | the page's `WidgetBuilders`, whose `add` takes the module's widget builders |
| `world` | the three.js scene the page renders, which each scene's root is put in while it shows: for what a module draws across scenes (the trajectories' traces), never text |
| `wake()` | asks for frames, should the loop have stopped, as it does at rest on a slide with no scene shown |
| `printing` | whether the page is in the print theme, the PDF's (`lysark pdf`, or `?theme=print` to preview it): there a feature that moves on its own holds one pose itself, as idle and the trajectory do |

### `Feature`

An interface: one thing that runs while a slide shows, beyond its joints, with the same few
calls as the others: the camera, the anchored labels, `idle:` and robotics' trajectories are
each one, and a course's scripts run through one ([features.md](features.md#a-feature)). A
module adds its own with `host.features.add` as it is installed; a course can't add one. Every
call is optional.

| Member | What it is |
| --- | --- |
| `name` | its name, for messages; a second feature of the same name is an error |
| `start?(entry)` | a slide is entered, every slide, with a scene or without, once its joints are set and before its text and widgets are shown |
| `stop?()` | the slide it last started on is left: after the next slide's joints are set, so it must leave the setpoints alone, and before the next `start` |
| `frame?(now, dt)` | each frame, before the motion is stepped, `now` in ms and `dt` in seconds: what it sets here is what the motion reads this frame; in the PDF only while the slide's motion steps |
| `afterMotion?(now, dt)` | each frame, after the motion is stepped and before the render: the camera follows the joints here; in the PDF, like `frame`, only while the slide's motion steps |
| `afterRender?(now, still)` | each frame, after the render; `still` says whether the view has come to rest, which the labels wait for |
| `moving?()` | whether it moves channels on purpose now (idle, a trajectory as it plays): the view then counts as still once no feature is settling |
| `settling?()` | whether it is still on its way (the camera in flight): on screen the frames go on meanwhile |

### `Features`

A class, which `lysark/api` hands out as a type only, so a module can't make one: the page's
features, in the order they start and work in each frame ([features.md](features.md#the-order)).
A module adds its own to the page's, `host.features`, with `add` as it is installed; the page adds
the engine's camera, labels and idle before the modules', and the scripts' feature after them. The
other members are the page's own calls, which a module never makes.

| Member | What it is |
| --- | --- |
| `names` | the features' names, in their order |
| `add(feature)` | adds a feature after those there; an error once the first slide is entered, or for a name there already |
| `enter(slide, scene, boundary)` | the page's call as a slide is entered: every feature's `stop` for the slide before, in reverse order, then every one's `start` |
| `frame(now, dt)` | the page's call in each frame, before the motion is stepped: every feature's `frame`, in order |
| `afterMotion(now, dt)` | the page's call in each frame, after the motion is stepped: every feature's `afterMotion`, in order |
| `afterRender(now, settled)` | the page's call after the render: every feature's `afterRender` |
| `moving()` | whether a feature moves channels on purpose |
| `settling()` | whether a feature is still on its way |

### `SlideEntry`

An interface: what a feature's `start` is given as a slide is entered
([features.md](features.md#the-order)), once the slide's scene is in place and its joints are
set.

| Member | What it is |
| --- | --- |
| `slide` | the slide entered, as compiled |
| `scene` | the slide's scene, built; null on a slide without one, and on one whose scene couldn't be shown |
| `boundary` | whether a scene boundary was crossed to get here: the camera cuts rather than flies |
| `now` | the time the slide is entered, in ms, on the clock the frames' `now` is on (the PDF's own in the print theme), so a feature times itself against it, never against `performance.now` |

### `WidgetBuilder`

A type: a widget's builder, the function the page calls with the widget's spec, as the build
checked it, and the `WidgetContext` each time the widget's slide is shown
([course-widgets.md](course-widgets.md#writing-one)). It gives the widget, or null when it
can't make one, having said why in the console. One that throws, or gives no `el`, is left out of
its slide, and the error, naming its type, is reported as an uncaught one: `lysark check` fails
the lecture, and `lysark pdf` stops on it. A course's widget file's default export is one,
naming its own spec (`WidgetBuilder<GaugeSpec>`); a module adds its own with
`host.widgets.add`.

```ts
type WidgetBuilder<S extends { type: string } = WidgetSpec> = (spec: S, ctx: WidgetContext) => WidgetHandle | null
```

### `WidgetBuilders`

A class, which `lysark/api` hands out as a type only, so a module can't make one: the page's
widget builders, one for each widget type ([features.md](features.md#widgets-by-type)). A module
gets the page's as `host.widgets` and adds its builders with `add` as it is installed. A course
never uses it: its widget file's default export is added for it after the modules', with
`replace`, in the place of an engine or module builder of the same type.

| Member | What it is |
| --- | --- |
| `types` | the types there is a builder for, in the order they were added |
| `add(type, build, replace)` | adds `build` as the builder of `type`, one of `WidgetSpec`'s types (a module adds its own to `WidgetSpecs`); one there already is an error, unless `replace` |
| `build(spec)` | the page's call as a slide is shown: the widget its type's builder gives with the context, or null, said in the console, for a type nothing builds |

### `WidgetContext`

An interface: what a widget's builder gets besides its spec, the same for every widget
([course-widgets.md](course-widgets.md#writing-one)). A builder may keep it and ask again
later, as robotics' `toggle` asks for the scene on a click.

| Member | What it is |
| --- | --- |
| `scene()` | the scene shown now; null on a slide without one, and on one whose scene couldn't be shown |
| `wake()` | asks for frames after the widget changes something; needed only on a slide with no scene shown: frames run the whole time a scene is shown, and stop at rest without one |

### `WidgetHandle`

An interface: a widget on the page, what a `WidgetBuilder` gives
([course-widgets.md](course-widgets.md#writing-one)). The page puts its element under the
slide's text, runs its `onFrame` in each frame while the slide shows, and its `dispose` as the
slide goes.

| Member | What it is |
| --- | --- |
| `el` | the widget's element, which the page puts under the slide's text |
| `onFrame?(t)` | runs in each frame, `t` in seconds from an arbitrary start, so only differences in it count; not while the slide fades out, and in the PDF only while the slide's motion steps |
| `dispose?()` | runs as the slide goes, to stop what the widget started and take away what it put outside `el` |

### `Slider`

An interface: what `createSlider` gives, the slider's element and a way to move it from code,
as the engine's `slider` widget follows its joint when something else moves it
([slides.md](slides.md#slider)).

| Member | What it is |
| --- | --- |
| `el` | its element, a `div.widget-slider` with the label, the value and the range input |
| `set(v)` | moves it to `v` and shows `v`, without calling `onInput` |

### `SliderOptions`

An interface: what `createSlider` is given, the slider's name, its range, where it starts and
what it calls as it is moved ([slides.md](slides.md#slider)).

| Member | What it is |
| --- | --- |
| `label` | its name, shown above the input on the left |
| `min` | the lowest value |
| `max` | the highest value |
| `step?` | the step between values; without it, 0.001 |
| `value` | the value it starts at |
| `format?(v)` | how a value is shown, above the input on the right; without it, with two decimals |
| `onInput(v)` | called with the value each time the slider is moved on the page, not by `set` |

## A compiled slide

### `CompiledSlide`

An interface: one slide as the build compiled it, its settings checked, its targets resolved and
its text made HTML. The page hands it to each feature as the slide is entered (`SlideEntry.slide`,
[features.md](features.md#a-feature)), and so to a course's script's `start`; a module adds the
fields of its own slide keys by declaration merging, as robotics adds `trajectory`.

| Member | What it is |
| --- | --- |
| `id` | the slide's `id:`, or `slide-<number>` without one; no two slides share one |
| `title` | the plain text of the slide's first heading, or its `id` without one; the presenter's overview lists it |
| `scene?` | the name of the scene the slide runs, a scene file's base when it names one; none on a slide without a scene |
| `layout` | the layout's name: `panel` (the default), `center`, `graph` or `split` |
| `effective` | the joints and the camera the slide sets, its own over those of the slides before it in its scene's run; empty without a scene |
| `widgets` | the specs of the slide's widgets, as the build checked them, in the slide's order |
| `anchored` | the labels and live vectors pinned to the scene's anchors (`anchored:`); empty without a scene |
| `idle?` | `idle:`, each channel's sweep: its amplitude, cycles per second, phase and, if the slide gives one, centre |
| `script?` | the slide's `script:`: the script's name and its settings, defaults filled in |
| `fragments` | the text as HTML, cut at its `<!-- pause -->` lines: the first piece shows at once, each next one at the next reveal step |
| `columns?` | how many columns the text has (`<!-- column -->` lines); none without |
| `render?` | the renderer's settings the slide's scene file sets, which the page puts over the course's; none when the slide names no scene file or its file sets none |

### `SlideTargets`

An interface: the joints and the camera view a slide moves its scene to. A scene's code gives its
own as `defaults` in the `SceneInstance` its `build()` returns, and a compiled slide has its as
`effective`, which the page puts over the scene's as the slide is entered
([lysark-design.md](lysark-design.md#43-state-model)).

| Member | What it is |
| --- | --- |
| `joints?` | each joint's setpoint, by its channel's name, in the channel's unit: radians for a joint that turns, metres for one that slides |
| `camera?` | the camera's view: what it looks at (`lookAt`, an anchor's name or a point), and either where the camera is, `offset` from that point, or how far from it, `distance`, keeping the view's direction; and its flight's `spring` (`omega`, `zeta`) |

### `WidgetSpec`

A type: the spec of one widget on a slide, of a type the engine or a module has: one of
`WidgetSpecs`' entries, told apart by its `type`. A compiled slide's `widgets` have this type, and
a `WidgetBuilder` takes one unless it names its own spec, as a course's widget does
([course-widgets.md](course-widgets.md#writing-one)).

```ts
type WidgetSpec = WidgetSpecs[keyof WidgetSpecs]
```

A course's own widgets are in a slide's `widgets` too, though `WidgetSpec` doesn't list their
types.

### `WidgetSpecs`

An interface: the spec of each of the engine's widget types, by type, its `slider` and its `plot`;
`WidgetSpecs['plot']` names the plot's spec, which `lysark/api` doesn't name otherwise. A module
adds its own widgets' specs to it by declaration merging, as robotics adds its six; a course's
widget doesn't, and names its own spec ([registries.md](registries.md#modules)).

| Member | What it is |
| --- | --- |
| `slider` | the slider's spec: `type: 'slider'`, `bind`, the channel whose setpoint it sets, and the optional `label`, `range` and `pid` gains |
| `plot` | the plot's spec: `type: 'plot'`, `bind`, the channel it draws and which of its values (`joint2`, `joint2.setpoint` or `joint2.error`), and the optional `label`, `range` and `window` |
