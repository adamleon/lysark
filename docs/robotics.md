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
  - `ik.ts` (the solver) and `ik-test-chain.ts` (a chain for its tests);
  - `time-scaling.ts`: the trajectory profiles (cubic, quintic, trapezoidal, S-curve);
  - `trajectory/`: a slide's `trajectory:` as a feature ([features.md](features.md)): the
    playback and its timing, the joint curves the joints graph draws, the traces in the scene,
    and the builders of the six widgets that read it;
  - `widgets/`: curve, compare-curve, joints-graph, transport, toggle;
  - `runtime.ts`: robotics as a module, which adds the trajectory feature and its widgets to
    the page;
  - `editor/tool-handle.ts`: the ring on the robot's tool (J) and the IK step it drags with;
  - `assets/`: the arm's URDF and the KUKA Agilus's URDF and meshes.

## Where general code still uses robotics

General code may import from `src/robotics/` only where `src/robotics/boundary.test.ts` lists
it. Today that is 4 places: the compiler's trajectory checks and the slide types (both use
`time-scaling`), and the editor's tool drag (two). A new crossing fails the test, and so does a
listed one that has gone, so the list only shrinks. Step 12, the scene catalogue, took the
scene lists and the two tests that read the robots' files (2026-12-02). Step 13, the feature
hook, took the seven in `src/main.ts`: the trajectory and its widgets are robotics' own now,
and the page gets them as a module that comes with the deck ([features.md](features.md)).
Step 14, registries for widgets and slide keys, empties the list.

## How the build finds a scene

A lecture names a scene (`scene: agilus`). The build used to import `src/scenes/<name>.ts`;
since step 12 each scene has a description beside its code (`src/robotics/scenes/agilus.yaml`
beside `agilus.ts`), and the deck generator (`vite-plugin-lecture.ts`) imports the code beside
the description of that name ([scene-catalogue.md](scene-catalogue.md)). A test checks that
every description has its code. Lectures don't change: scene names stay as they were.
