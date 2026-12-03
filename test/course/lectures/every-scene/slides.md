---
id: title
---
# Every scene

Engine CI builds this lecture and `lysark check` runs it: one slide for each of the engine's
scenes and for each of the test course's own (lysark/scenes, docs/course-scenes.md), which the
check compares with the scene's description (docs/scene-catalogue.md), and a label on each of
the scene's anchors. A test (vite-plugin-scenes.test.ts) fails when a scene is missing here.

---
id: pendulum
scene: pendulum
joints:
  swing: 0.6
camera:
  lookAt: pivot
  offset: [0, 0.2, 2.4]
anchored:
  - anchor: pivot
    offset: [16, -16]
    content: pivot
  - anchor: bob
    offset: [16, -16]
    content: bob
---
## pendulum

---
id: arm
scene: arm
joints:
  joint2: 0.4
camera:
  lookAt: end_effector
  offset: [1.6, 0.8, 1.6]
anchored:
  - anchor: base
    offset: [16, -16]
    content: base
  - anchor: end_effector
    offset: [16, -16]
    content: end_effector
---
## arm

---
id: agilus
scene: agilus
joints:
  joint_2: -0.6
camera:
  lookAt: tool0
  offset: [1.5, 0.7, 1.5]
anchored:
  - anchor: base
    offset: [16, -16]
    content: base
  - anchor: tool0
    offset: [16, -16]
    content: tool0
---
## agilus

---
id: agilus-duo
scene: agilus-duo
joints:
  joint_2: -0.6
camera:
  lookAt: tool0
  offset: [1.5, 0.7, 1.5]
anchored:
  - anchor: base
    offset: [16, -16]
    content: base
  - anchor: tool0
    offset: [16, -16]
    content: tool0
---
## agilus-duo

---
id: cart
scene: cart
joints:
  x: 0.4
camera:
  lookAt: cart
  offset: [0.4, 0.5, 1.2]
anchored:
  - anchor: cart
    offset: [16, -16]
    content: cart
  - anchor: stop
    offset: [16, -16]
    content: stop
---
## cart, the test course's own

---
id: parts
scene: parts
joints:
  bend: 0.5
camera:
  lookAt: tip
anchored:
  - anchor: tip
    offset: [16, -16]
    content: tip
---
## parts, one of every kind of object

Each holds something on the GPU, which the sweep frees when the deck leaves the scene
(docs/course-scenes.md, "Freed and counted").

---
id: end
---
## Without a scene

The check compares the GPU memory here with the memory before the first scene.
