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
| `joints` | the joints a slide can set, in order (a pose written as a list sets them in this order), each with its limits in radians |
| `anchors` | the points a slide can look at (`lookAt:`) and label (`anchored:`) by name |
| `parents` | the anchors an object in a scene file can hang on (`parent:`); all of them unless it says. agilus-duo has `parents: []`: both its anchors are on the robot a slide can draw as the ghost, and an object on it would turn ghost too |

A scene may have more than its description names: agilus-duo's ghost joints (`ghost_joint_1` to
6) are channels a trajectory's comparison moves, not a slide, so they aren't in it. Every slide in
the scene puts them back where the scene is built with them all the same, as it does every
channel (from engine v2.21.0, lysark-design.md §4.3).

## Who reads them

The build checks a lecture's scene files against the description of the scene they build on: a
pose written as a list sets the description's joints in its order and is held to their limits,
and an object can't take an anchor's name and hangs only on one of its `parents`. A name a view
or a slide looks at (`lookAt:`) or labels (`anchored:`) must be one of the description's anchors
or an object the lecture adds to that scene (from 2026-12-03; docs/scene-files.md, "Anchor names
are checked too"). A slide's channel names (`joints:`, a slider's `bind:`, `idle:`) aren't
checked at build time yet; that is a proposal in handover.md ("Proposals (not built)", channel
names), and until then a wrong one only warns in the browser's console.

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
  objects; and every joint named is a channel with the same limits. It prints
  `scenes as described: arm yes, …`, and a line for each difference, which fails the check.
- engine CI builds `test/course/lectures/every-scene`, a slide for each engine scene with a
  label on each anchor, and checks it, so a scene no engine lecture uses (agilus-duo) is
  compared too. A test (`vite-plugin-scenes.test.ts`) fails when a scene is missing from it.

## What comes later

A course's own scenes (step 17) will have their descriptions in the course's folder, and the
catalogue will hold them with the engine's (`useScenes` takes them all). Until then only the
engine's folders are read.
