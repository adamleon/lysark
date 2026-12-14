# The scene catalogue

Step 12 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), built 2026-12-02:
each engine scene says what a lecture can name in it in a small file beside its code, in place
of the fixed tables the compiler had (src/scenes/registry.ts, joints.ts and anchors.ts, now
gone). Lectures don't change.

## A scene's description

Beside each scene's code is its description, with the same name: `src/robotics/scenes/arm.yaml`
beside `arm.ts`, `src/scenes/pendulum.yaml` beside `pendulum.ts`. The file's name is the name a
slide writes in `scene:`.

```yaml
# src/robotics/scenes/arm.yaml
joints:
  joint1: { min: -3.1416, max: 3.1416 }
  joint2: { min: -1.9, max: 1.9 }
  joint3: { min: -2.4, max: 2.4 }
anchors: [base, end_effector]
```

| Key | What it says |
| --- | --- |
| `joints` | the joints a slide can set, in order (a pose written as a list sets them in this order), each with its limits in the joint's unit: radians for one that turns, as all the engine's do, metres for one that slides |
| `channels` | the scene's other channels, by name: ones a slide can name too (`joints:`, `bind:`, `idle:`, an anchored vector's `joints:`, a trajectory's `from:` and `to:`), but that aren't joints a pose sets or the editor poses. Only agilus-duo has them: `channels: [ghost_joint_1, …, ghost_joint_6]`, the other robot's joints, which a trajectory's comparison moves (from engine v2.21.0) |
| `anchors` | the points a slide can look at (`lookAt:`) and label (`anchored:`) by name |
| `parents` | the anchors an object in a scene file can hang on (`parent:`); all of them unless it says. agilus-duo has `parents: []`: both its anchors are on the robot a slide can draw as the ghost, and an object on it would turn ghost too |

A description names every channel of its scene, a joint or another channel, and `lysark check`
holds it to that (below). The ghost joints were left out of agilus-duo's until engine v2.21.0,
when the build began checking the channels slides name; they are channels rather than joints so
that a pose stays the one robot's six joints and the editor's sliders pose that robot alone.
Every slide in the scene puts them back where the scene is built with them, as it does every
channel (lysark-design.md §4.3).

## Who reads them

The build checks a lecture's scene files against the description of the scene they build on: a
pose written as a list sets the description's joints in its order and is held to their limits,
and an object can't take an anchor's name and hangs only on one of its `parents`. A name a view
or a slide looks at (`lookAt:`) or labels (`anchored:`) must be one of the description's anchors
or an object the lecture adds to that scene (from 2026-12-03; docs/scene-files.md, "Anchor names
are checked too"). So must each channel a slide names (`joints:`, `idle:`, a slider's or plot's
`bind:`, an anchored vector's `joints:`, a trajectory's `from:` and `to:`): one of the
description's joints or other channels (from engine v2.21.0; docs/scene-files.md, "Channel names
are checked too"). The compiler asks the catalogue for them (`sceneChannels`); a slide key a
module adds checks its own through `channel` on the context it is given (src/compiler/slide-keys.ts),
a widget's check through `channel` on its own (src/compiler/widget-checkers.ts).

The compiler never reads files, so each place that compiles fills the catalogue
(`src/scenes/catalogue.ts`) first, and the compiler and the editor ask it for a scene's names,
joints and anchors:

- the build (`lysark build`, `lysark dev`): `vite-plugin-scenes.ts` reads the descriptions in
  the engine's two scene folders when it starts, checks them, and fills the catalogue. A
  description with a problem stops the build with its file, line and what to do, as a scene file
  does. In `lysark dev`, a changed description restarts the dev server.
- the editor runtime (the VS Code panel) and the tests: the same plugin gives them the
  descriptions built in (`virtual:lysark-scene-descriptions`), and they fill their own
  catalogue with them (`src/editor/runtime.ts`, `src/test-setup.ts`). The runtime gets every
  scene's code the same way (`virtual:lysark-scenes`), as it can show any lecture.

The deck generator (`vite-plugin-lecture.ts`) finds a scene's code beside its description, so
general code no longer imports a robot scene by name. Eight of the robotics line's crossings
went with the tables (the scene list and the two tests that read the robots' files), leaving 11
(docs/robotics.md).

## Checks

Three things keep a description in step with its scene:

- tests: each description has its code beside it, whose `id` is its name, and names the anchors
  in its code's `anchors: { … }` (`src/scenes/catalogue.test.ts`); the robots' joints and limits
  are their URDF files' (`src/robotics/scenes/descriptions.test.ts`), the pendulum's are its
  constants.
- `lysark check`: on each slide with a scene, once the scene is built, it compares the scene as
  it runs with what the lecture file carries of its description (`described` in the deck):
  every anchor named is there, as a three.js object (a robot's anchor is a link looked up by
  name, which is missing if the URDF has no such link), and no other but the lecture's own
  objects; every joint named is a channel with the same limits; every other channel named is
  there; and the scene has no channel the description doesn't name (from engine v2.21.0: the
  build checks slides' channel names against the description, so it must be complete). It prints
  `scenes as described: arm yes, …`, and a line for each difference, which fails the check.
- engine CI builds `test/course/lectures/every-scene`, a slide for each engine scene and for
  the test course's own (`cart`, from step 17) with a label on each anchor, and checks it, so a
  scene no engine lecture uses (agilus-duo) is compared too. A test (`vite-plugin-scenes.test.ts`) fails when a scene is missing from it.

## A course's own scenes

From step 17 a course's own scenes have their descriptions beside their code in the course's
`lysark/scenes/`, in the same form, and the catalogue holds them with the engine's:
[course-scenes.md](course-scenes.md).
