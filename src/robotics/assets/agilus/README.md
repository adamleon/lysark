# The KUKA KR 6 R900-2 model

These files are KUKA's, not Lysark's, and are under the Apache License 2.0 ([LICENSE](LICENSE)
here, copyright 2025 KUKA Hungaria Kft.), not the engine's MIT licence.

They come from KUKA's [kuka_robot_descriptions](https://github.com/kroshu/kuka_robot_descriptions),
package `kuka_agilus_support`:

- The seven `.dae` meshes are its `meshes/kr6_r900_2/visual/` files, unchanged: the same git blobs
  as at its commit d70f22887f ("Create new meshes for KR 6 R900-2", 2026-02-06).
- `kr6_r900_2.urdf` was made from its `urdf/kr6_r900_2_macro.xacro` (its first line says so). Its
  joints, their limits and its links' places are the xacro's, but it is changed in two ways: its
  mesh paths are relative (`../meshes/…`), where the xacro writes `package://` addresses, and it
  has none of the xacro's seven `<inertial>` blocks (each link's mass and inertia), which the
  engine doesn't use. The engine's agilus scene (`src/robotics/scenes/agilus.ts`) loads the meshes
  by name, not by those paths.

The agilus and agilus-duo scenes build these files into every lecture file that uses them, and
into the editor runtime every course's site publishes. Those carry the URDF's comment (KUKA's
copyright, the licence's name and address, and what was changed), not a copy of the licence.
