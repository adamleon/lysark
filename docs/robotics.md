# Robotics as a module

Step 11 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built 2026-11-30):
the robotics code has its own folder, `src/robotics/`, and a test guards the line between it and
the general engine. Nothing a lecture or a student sees changes: the demo and Baneplanlegging
build to the same bytes as before the move.

## The line

As the author decided (2026-11-29, decision 2 in the proposal):

- **The general engine** keeps the motion code (`MotionSystem`, PID, spring-damper): the camera
  itself is six spring channels, and a mechatronics course needs PID too. It also keeps the
  camera, the labels anchored in the scene, `idle:`, `joints:` and `poses:` as generic channels,
  J and P in the editor, the pendulum, and the slider and plot widgets.
- **Robotics** (`src/robotics/`) has URDF robots and IK, the robot scenes, trajectories' time
  scaling and their widgets, and dragging the robot's tool in the editor:
  - `scenes/arm.ts`, `scenes/agilus.ts`, `scenes/agilus-duo.ts`: the robot scenes, each with its
    description beside it (`arm.yaml`, [scene-catalogue.md](scene-catalogue.md));
  - `urdf-colors.ts`: a URDF's `<color rgba>` read as the sRGB it is written in (urdf-loader
    reads it as linear light, which drew the arm much lighter than its file says); the arm's
    scene uses it, the KUKA's colours come from its Collada files, which three.js converts;
  - `ik.ts` (the solver) and `ik-test-chain.ts` (a chain for its tests);
  - `time-scaling.ts`: the trajectory profiles (cubic, quintic, trapezoidal, S-curve);
  - `trajectory/`: a slide's `trajectory:` as a feature ([features.md](features.md)): the
    playback and its timing, the joint curves the joints graph draws, the traces in the scene,
    and the builders of the six widgets that read it;
  - `widgets/`: curve, compare-curve, joints-graph, transport, toggle;
  - robotics as a module, in three halves ([registries.md](registries.md)): `compile.ts`, the
    `trajectory:` slide key and the checks of the six widgets, for the compiler; `runtime.ts`,
    which adds the trajectory feature and its widgets to the page; and `editor.ts`, the IK step
    the ring at the robot's tool (J) drags with, for the VS Code panel. The ring itself is
    general (`src/editor/tool-handle.ts`): it asks the editor halves for the drag;
  - `types.ts`: the six widgets' specs and a slide's `trajectory`, which join the engine's
    compiled-slide types by declaration merging;
  - `assets/`: the arm's URDF and the KUKA Agilus's URDF and meshes.

## Where general code still uses robotics

General code may import from `src/robotics/` only where `src/robotics/boundary.test.ts` lists
it, and the list is empty: a new crossing fails the test. Step 12, the scene catalogue, took the
scene lists and the two tests that read the robots' files (2026-12-02). Step 13, the feature
hook, took the seven in `src/main.ts`: the trajectory and its widgets are robotics' own now,
and the page gets them as a module that comes with the deck ([features.md](features.md)).
Step 14, the registries ([registries.md](registries.md)), took the last four: the compiler
gets the `trajectory:` key and the six widgets' checks from robotics' compile half, the slide
types get robotics' types by declaration merging, and the editor's tool drag asks robotics'
editor half for the step. General code under `src/` imports nothing from robotics, and since
step 16 robotics reaches the engine only through `lysark/api` and the internal door for its
compile and editor halves; course code reaches the engine through `lysark/api` alone
([api.md](api.md)). The same test holds robotics to that. The build's plugin,
`vite-plugin-scenes.ts`, names it on purpose: its scene folder in
`ENGINE_SCENE_FOLDERS`, and its compile half in `ENGINE_MODULES`.

## How the build finds a scene

A lecture names a scene (`scene: agilus`). The build used to import `src/scenes/<name>.ts`;
since step 12 each scene has a description beside its code (`src/robotics/scenes/agilus.yaml`
beside `agilus.ts`), and the deck generator (`vite-plugin-lecture.ts`) imports the code beside
the description of that name ([scene-catalogue.md](scene-catalogue.md)). A test checks that
every description has its code. Lectures don't change: scene names stay as they were.
