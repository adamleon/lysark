---
id: title
scene: pendulum
layout: center
idle:
  swing: { amp: 0.5, freq: 0.25 }
---
# A first lecture

## Written in Lysark

Press **→** or **space** to go forward, **←** to go back.

---
id: writing
---
## How a slide is written

Each slide starts with a short settings block: an `id`, and, if the slide has a 3D view, the
`scene:` it shows. Below the block is the slide's text, in Markdown.

<!-- pause -->
- A `pause` comment shows the rest of the slide on the next press of →.
<!-- pause -->
- Equations are LaTeX: $\omega_n = \sqrt{g / L}$ for a pendulum of length $L$.

---
id: swing
scene: pendulum
joints:
  swing: 0.8
camera:
  lookAt: bob
  offset: [0.9, 0.1, 1.3]
widgets:
  - type: slider
    bind: swing
    label: swing setpoint
    pid: { kp: 9, ki: 0, kd: 0.3 }
  - type: plot
    bind: swing.measured
    label: swing angle (rad)
    window: 8
---
## A scene with a slider and a plot

The pendulum's swing is driven by a PID loop. Drag the setpoint: the plot shows the angle
as it rings and settles.

---
id: columns
---
## Two columns

The text before the first `column` comment spans the slide.

<!-- column -->
- This is the left column.
- Reveal steps run down a column, then the next.

<!-- column -->
- This is the right column.

---
id: next
layout: center
---
## Next

Replace this lecture with your own, or copy its folder in `lectures/` to start another.

What a lecture can hold is in [the engine's README](https://github.com/adamleon/lysark#readme).
