# Features and modules

Step 13 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-02:
everything that runs while a slide shows shares one hook. The camera, the labels anchored in the
scene and `idle:` are general features. Trajectories are a robotics feature, which robotics adds
as a module together with its widgets. Lectures don't change, and their compiled slides are the
same.

## A feature

A feature (`src/engine/features.ts`) does its work at a few fixed points. Each point is optional:

| Point | When |
| --- | --- |
| `start(entry)` | a slide is entered: `entry` has the slide, its scene (or none), whether a scene boundary was crossed, and the time |
| `stop()` | that slide is left |
| `frame(now, dt)` | each frame, before the motion is stepped: setpoints and playback set here are what the motion reads this frame (in the PDF, only while the slide's motion steps: [pdf-clock.md](pdf-clock.md)) |
| `afterMotion(now, dt)` | after the motion, before the render: the camera follows joints that have moved (in the PDF, as `frame`) |
| `afterRender(now, still)` | after the render, so the scene's positions are fresh: the labels are placed here |
| `moving()` | the feature moves channels on purpose (idle all the time, a trajectory as it plays, a course's script that drives joints), so the motion doesn't settle meanwhile |
| `settling()` | the feature hasn't arrived yet (the camera in flight): the loop keeps going |

The engine's three features:

- **camera** (`src/features/camera.ts`): the orbit controls and the flight to each slide's view.
  The slide's `camera:` is merged key by key over the scene's defaults, as joints are. The camera
  flies to that view, or cuts to it across a scene boundary. A view that looks at an anchor
  follows the anchor while the joints move, and its flight ends once the camera has come to rest
  on it. It is settling while it flies. While a feature moves channels on purpose (idle, a
  trajectory as it plays), the anchor may never stop, so the flight follows it for 2 s at most
  (`FOLLOW_SECONDS`), then comes to rest where it last aimed and hands the view back to the orbit
  controls (from engine v2.22.0, the author's yes, 2026-12-03). Before, on an `idle:` slide that
  looked at a joint idle swept, the camera followed it for good: the orbit controls stayed off
  until a click, and the slide's labels never showed. Joints that only ring (a low `kd`) come to
  rest, and the camera follows them to the end, as before.
- **anchored** (`src/features/anchored.ts`): the labels on a slide's anchors. They show once the
  view is still.
- **idle** (`src/features/idle.ts`): `idle:` sweeps its channels' setpoints around the pose the
  slide set. It is moving while it runs. Leaving the slide needs nothing put back: the next slide
  sets every joint of its scene, since every joint has a default (lysark-design.md §4.3,
  `fillDefaults` in `src/engine/scene-manager.ts`). So the next slide's pose doesn't depend on how
  long the idle slide showed, and the idle slide sweeps around its own pose when it is shown
  again. (Until engine v2.21.0 a joint no slide named kept its last setpoint, and idle put its
  sweeps back itself, at the next slide's start.)

A course's scripts run through one more feature, **scripts** (`src/features/scripts.ts`, from
engine v2.29.0): it starts the slide's `script:` as the slide is entered, hands it each reveal
step and each frame, and stops it as the slide is left, putting back after its `stop()` the
setpoints and gains as they were before it. It holds a script that fails, as the overlay holds a
widget. It is moving while a script that drives joints runs, but not in the PDF
([course-scripts.md](course-scripts.md)).

## The order

The features are added once, before the first slide: the engine's own first, in the order above,
then each module's, then the scripts'. So a script's `frame` comes after idle's and a
trajectory's: a setpoint it sets wins over idle's, but a joint a trajectory plays back follows its
playback (`PidChannel.playback`), not any setpoint. Adding one later, or adding one twice, is an
error.

When a slide is entered (`SlideEngine`, `enterSlide`), every feature stops for the slide before
it, in reverse order, and then every feature starts for this one, in order. This happens once
the slide's scene is in place and its joints are set, and before its text and widgets are
shown. Idle therefore sweeps around this slide's pose, and a trajectory's widgets find the
trajectory already running. It happens on every slide, with a scene or without, so nothing the
slide before left behind stays. A slide shown again, a reveal step, or a navigation that a
faster one overtook doesn't enter anything. A reveal step goes to the scripts' feature alone: the
slide engine says it (`onReveal`) only when the step changed and no slide is coming in, and
never in the PDF.

So a feature's `stop` runs after the next slide's joints are set, and, when the next slide is in
another scene or none, after the scene was put away (its state saved for when it comes back). A
feature's `stop` must therefore leave the setpoints alone: they are the next slide's already. It
needn't hand back the setpoints it moved either, since the next slide in the scene sets every
joint, and every channel's gains, when it is entered. A feature that changes anything else on
the scene (the trajectory's playback, the duo's solid robot) undoes it itself, at `stop` or at
the next `start`.

A frame (`src/main.ts`) runs in this order: `frame` for each feature, the motion step,
`afterMotion` for each, the render, then `afterRender` for each, and last the slide's widgets
(each one's `onFrame`, `src/overlay/overlay.ts`). A slide's widgets stop with its features: the
slide engine shows a slide's text right after entering it, the text before fades out for 160 ms,
and its widgets don't tick while it does (as its video stops, [media.md](media.md)); the new
slide's widgets tick once its text is in. So from the moment a slide is entered the frames do
nothing of the slide before, and the frame loop, which forgets the errors it said as a slide is
entered (`src/engine/frame-loop.ts`), says only this slide's.

## Still

The labels wait until the view is still. Normally that is once the motion has settled. While a
feature moves channels on purpose, the motion doesn't settle, so the view counts as still once
no feature is settling, which means once the camera has arrived (`Features.moving()` says
whether one does; the camera asks it too, above). Idle moves its channels all the time, and so
does a course's script that drives joints, for its whole slide (the feature reads it from the
script's `drives`, not from what the script happens to do). A
trajectory moves its joints while it plays (`auto`, or `time` while the transport runs), and
rests in its dwells, on the path widget (`slider`) and while the transport is paused.
So the labels of a trajectory with a dwell show as before, as the motion settles in its first
dwell; only if the camera is still flying then do they show as it arrives, where before they
waited for the next dwell. One with `dwell: 0` never rests: its labels show once the camera has
arrived, where before they never showed. The PDF export waits for the motion to settle, or 4 s
of the PDF's own clock at most ([pdf-clock.md](pdf-clock.md)), and this doesn't change that: on
screen `moving()` decides when the labels show and when
the camera stops following an anchor, but in the PDF nothing moves on purpose (idle holds still, a
trajectory doesn't play at all, a script holds one still state), so it is always false there
(below, "In the PDF").

## Widgets by type

A slide's widgets are built by type (`src/overlay/widgets.ts`). The engine adds `slider`, the
deck brings the builders of the described widgets its slides have (`plot`,
[widgets.md](widgets.md)), and robotics adds its six. A builder gets the widget's spec and a small context: the
active scene and a way to wake the loop. If a slide names a type that nothing builds, the
console says so, and `lysark check` fails on that.

## Modules

A module (`src/engine/modules.ts`, in `lysark/api` as `EngineModule`, [api.md](api.md)) has a
name and an `install(host)` function. The host gives it
the features, the widget builders, the 3D world (for things a feature draws in it) and the loop's
wake. Robotics is the first module (`src/robotics/runtime.ts`). It adds the trajectory feature
(`src/robotics/trajectory/`) and the widgets that read it: `curve`, `path`, `toggle`,
`transport`, `compare` and `jointgraph`.

A lecture's file carries its modules: its deck has `modules`, and `main.ts` installs each one
after the engine's own features and its slider, before the first slide. The builders of the
described widgets the deck brings, the engine's plot and a course's own, are added after the
modules, so a course's takes the place of a module's of its type
([course-widgets.md](course-widgets.md)); the build refuses an engine type a module has too. The places that make a
deck give it the modules in two ways:

- a lecture's build (`lysark build`, `lysark dev`): the deck generator
  (`vite-plugin-lecture.ts`) imports the `runtime.ts` of each engine module the slides use. A
  slide uses a module when it has one of the module's slide keys or widget types
  (`modulesUsedBy`, `vite-plugin-scenes.ts`): robotics comes with a lecture that has a
  `trajectory:` or a curve, path, toggle, transport, compare or joints graph (not one of a type
  a course's own widget took, [course-widgets.md](course-widgets.md)), and a lecture without
  carries none of its page half (the trajectory and its six widgets). A robot scene
  still comes by its name, as any scene does (the demo's arm);
- the editor runtime (the VS Code panel), which can show any lecture: it gets every engine
  module from `virtual:lysark-modules/runtime` (`vite-plugin-scenes.ts`).

Each engine module also has an editor half, `editor.ts`, which only the VS Code panel loads,
from `virtual:lysark-modules/editor` (`src/editor/modules.ts`); one that adds nothing to the
panel is just `{ name }`. Robotics' gives the drag of the robot's tool: the ring
(`src/editor/tool-handle.ts`) asks it for each step.

The modules are listed in `ENGINE_MODULES` in `vite-plugin-scenes.ts`, beside the scene
folders. General code under `src/` imports nothing from robotics; `vite-plugin-scenes.ts` names
it on purpose, in `ENGINE_SCENE_FOLDERS` (its scenes) and `ENGINE_MODULES` (which imports its
compile half) (docs/robotics.md).

## The trajectory's widgets

The trajectory feature keeps a small state that its widgets read and drive (`TrajectoryState`
in `src/robotics/trajectory/feature.ts`, the builders in `src/robotics/trajectory/widgets.ts`):

- the path parameter s, how far along the path the robot is, from 0 to 1. The playback sets it
  under `auto` and `time` (the first robot's, on a comparison), and the `path` widget sets it
  under `slider`. The joints graph's marker shows it: that plot is over s. Until 2026-12-03
  `time` didn't set it, so on a `time` slide that marker stayed at 0.
- the time, from 0 to 1 along a leg: under `time` the `transport` runs and scrubs it, under
  `auto` the playback sets it (0 and 1 in the dwells, from 1 back to 0 on the way back), and
  `slider` has none, so it stays at 0. The `curve`'s and the `compare` plot's markers show it:
  those plots are over time, so the marker crosses each curve where that profile is at that
  time, the robot's own profile among them. Until 2026-12-03 the curve's marker showed s
  instead, which on a time axis stands behind the time (at a quarter of a cubic's leg, at
  0.16), and on a comparison it was the first robot's s on the second robot's curve as well;
  the comparison's marker stayed at 0 under `auto`.
- which robot of a comparison is solid: the `toggle` sets it.

The state starts afresh as each slide is entered: s and the time at 0, the time running, the
first robot solid. It does so on every slide, one without a trajectory too, so a `toggle` or a
`path` widget there doesn't start with what the last trajectory slide left (until 2026-12-03 only
a slide with a trajectory started afresh). The scene follows: on entering a slide, a two-robot
scene (agilus-duo) shows the first robot solid, so a slide there without a toggle doesn't keep
the robot the last toggle made solid either. A toggle then shows each choice in the scene as it
is made.

## In the PDF

The author's choice (2026-12-03): in the PDF a trajectory that plays (`auto`, or `time`) shows
the end of its leg. From the slide's first frame its joints are at `to`, at rest, both robots of
a comparison too, and s and the time are 1, so the curve's, the comparison's and the joints
graph's markers stand at the end and the transport's slider at 1.00. It doesn't ease to `from`
first. A `slider` trajectory is unchanged: the robot is where the path widget is, at the start.

In task space (`space: task`) the PDF shows `to` too. That puts the tool at the end of its
straight line, where the trace ends, since the line runs to the tool's place at `to`. On screen
the robot gets there by IK from the frame before, and the joints graph's curves by an IK sweep
from `from`; the IK places the tool only, so their joints at the end can differ from `to` in
the ones that don't move the tool's point, the wrist above all. No lecture plays a task-space
trajectory today (Baneplanlegging's and the check lecture's are `slider`).

Before, a looping trajectory was photographed wherever its loop happened to be. The motion
settles 0.15 s into a dwell, and the export takes its picture 0.55 s after that. With a dwell
near 0.7 s, as Baneplanlegging's profile slides have, that is just as the next play starts, so
two exports of one file differed by 0.1-0.9 % of the page. A trajectory
without a dwell never settled, and was photographed after the export's 4 s wait, wherever it was.
Waiting in the export for the end of a play would have worked only for a dwell long enough to
photograph in.

How the page knows: the PDF export runs the deck in the print theme (src/theme.ts), and main.ts
tells the modules so as it installs them (`printing` on the host, src/engine/modules.ts, in
`lysark/api`). Robotics gives it to the trajectory feature. `?theme=print` in `lysark dev`
shows the same, as a preview of the PDF. Leaving the slide releases the joints as on screen, and
the next slide sets every joint (lysark-design.md §4.3), so the next slide's page doesn't change.

`idle:` holds still in the PDF too (the author's yes, 2026-12-03; engine v2.21.0). Each channel it
names stays where its sweep is centred: at its `center`, or without one where the slide's joints
put it. It isn't moving, so the motion settles there and the labels show as on any other slide.
Before, an idle slide never settled, and was photographed after the export's 4 s wait wherever
its sweep was, so two exports of one file differed there; and so could the slide after it, whose
robot set off from wherever the sweep had left it. main.ts gives idle `printing` as it creates
it.

A course's script is started at its slide's last reveal step in the PDF, with `printing` true,
and gets no reveal steps; it must hold one still state, which the PDF's clock waits for as for
any motion (engine v2.29.0, the author's answer 5, 2026-12-04;
[course-scripts.md](course-scripts.md), "In the PDF").

## Checks

- Unit tests: the hook's order and the still rule (`features.test.ts`), idle on its own and in a
  lecture run by the slide engine, the scene manager and the features, across a scene boundary
  and back (`idle.test.ts`), every slide of a lecture with idle, trajectories and two scenes
  setting the setpoints and gains its deep link does, however it was reached, with joints and
  gains moved by hand on the way or not (`src/robotics/trajectory/arrival.test.ts`), the scene
  manager filling in the defaults (`scene-manager.test.ts`),
  the slide engine entering a slide once, before its widgets (`slide-engine.test.ts`), the
  widget builders (`widgets.test.ts`), and the trajectory's timing, samples and playback, the
  path parameter under `time` and the time under `auto`, and when its slide's labels show, with
  and without a dwell, over 6 s of frames (`src/robotics/trajectory/trajectory.test.ts`); the
  robotics widgets over the trajectory's state, the plots' markers among them, on a stand-in
  for the page and for uPlot (`src/robotics/trajectory/widgets.test.ts`).
- The check lecture `test/course/lectures/trajectories`: a slide for each kind of trajectory
  and each robotics widget. `scripts/check-trajectories.mjs` steps through it in a browser and
  checks the widgets, the traces, idle and that the slide after it (`after-idle`) puts every joint
  where it puts it, also after the trajectories ran (from engine v2.21.0; `toggle-alone` too,
  both robots), the playback, the path slider and the toggle; since 2026-12-03 also the labels
  of a profile with a dwell and without one (`no-dwell`), the curve's marker at the time under
  `auto` (`profile`: the robot is at the cubic's s of it), the markers and the comparison's title
  under `time` (`time-markers`: the curve's marker where the comparison's is, the joints graph's
  at the robot's s), and a toggle on a slide without a trajectory (`toggle-alone`). Engine CI
  builds it, checks it and runs the probe. In the print theme it also checks that `profile`,
  `no-dwell`, `time-markers` and `compare` hold the end of their leg, settled, with each plot's
  marker at the end (`no-dwell` has none), and stay there (unit tests: `trajectory.test.ts`, "holds the end of the
  leg in the PDF"), and that `idle` holds the slide's pose, settled, its label shown (unit test:
  `idle.test.ts`, "in the PDF").
- The scripts' feature: `src/features/scripts.test.ts` (its calls, its reveal steps, what it puts
  back, moving, the PDF, every failure), and the test course's `sway` slide on screen and in the
  PDF (`scripts/check-test-course.mjs`); the checks are listed in
  [course-scripts.md](course-scripts.md).

## What comes later

Step 14 put the rest of robotics behind the same line: a module's compile and editor halves,
and a lecture that carries only the modules it uses ([registries.md](registries.md)). Looks
(toon shading, outlines) came with step 15 ([looks.md](looks.md)), and steps 17 and 18 gave a
course its own scenes, widgets and scripts; its scripts run through one engine feature,
`scripts`. A course has no modules of its own ([registries.md](registries.md), "Not now").
