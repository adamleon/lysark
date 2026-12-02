---
id: title
---
# Named looks

Engine CI builds this lecture, runs `lysark check` on it, and runs `scripts/check-looks.mjs`,
which looks at what each slide's look does to the scene as the lecture runs (docs/looks.md). A
slide for each kind of material a look meets: the pendulum's standard materials, the arm's
Phong ones with objects, a frame's unlit axes and models with their own materials, the KUKA's
Lambert ones, and the see-through ghost robot. The arm runs with a look, then without, then
with it again, then with the others, within one running scene.

---
id: pendulum-toon
scene: pendulum-toon
joints:
  swing: 0.6
---
## toon: the pendulum

---
id: pendulum-outline
scene: pendulum-outline
joints:
  swing: 0.6
---
## outline: the pendulum

---
id: pendulum-both
scene: pendulum-both
joints:
  swing: 0.6
---
## toon outline: the pendulum

---
id: arm-toon
scene: arm-toon
joints:
  joint2: 0.4
camera:
  lookAt: [0.3, 0.35, -0.3]
  offset: [1.5, 0.8, 1.4]
---
## toon: the arm, objects and models

---
id: arm-none
scene: arm
---
## none: the same running scene, without a look

---
id: arm-toon-again
scene: arm-toon
---
## toon again

---
id: arm-outline
scene: arm-outline
---
## outline: the arm, objects and models

---
id: arm-both
scene: arm-both
---
## toon outline: both, one inside the other

---
id: agilus-toon
scene: agilus-toon
joints:
  joint_2: -0.6
camera:
  lookAt: tool0
  offset: [1.5, 0.7, 1.5]
---
## toon: the KUKA

---
id: duo-toon
scene: duo-toon
joints:
  joint_2: -0.6
camera:
  lookAt: tool0
  offset: [1.5, 0.7, 1.5]
---
## toon: two KUKAs, one a ghost

---
id: duo-outline
scene: duo-outline
---
## outline: the ghost gets none

---
id: duo-both
scene: duo-both
---
## toon outline: two KUKAs

---
id: end
---
# The end

A slide without a scene, where `lysark check` counts what the looks left on the GPU.
