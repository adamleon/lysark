---
id: title
---
# A scene that fails

scripts/check-failed-scene.mjs builds this lecture of a course whose scene `broken` fails as it
is built, and checks what the deck does on each slide (docs/course-scenes.md).

---
id: arm
scene: arm
anchored:
  - anchor: end_effector
    content: the tool
---
## The arm, before

---
id: broken
scene: broken
joints:
  x: 0.3
camera:
  lookAt: cart
  offset: [0.4, 0.5, 1.2]
anchored:
  - anchor: cart
    content: cart
widgets:
  - type: slider
    bind: x
    label: x setpoint
  - type: plot
    bind: x.measured
    label: x (m)
    window: 8
---
## The broken scene

Shown without its scene, with a note saying why: its joint, camera, label, slider and plot,
which need the scene, are left out.

---
id: plain
---
## Without a scene

---
id: broken-again
scene: broken
joints:
  x: 0.3
camera:
  lookAt: cart
  offset: [0.4, 0.5, 1.2]
anchored:
  - anchor: cart
    content: cart
widgets:
  - type: slider
    bind: x
    label: x setpoint
  - type: plot
    bind: x.measured
    label: x (m)
    window: 8
---
## The broken scene again

It fails at once now: it isn't built again.

---
id: pendulum
scene: pendulum
---
## The pendulum, after
