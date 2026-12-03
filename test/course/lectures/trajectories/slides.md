---
id: title
---
# Trajectories

Engine CI builds this lecture, runs `lysark check` on it, and runs `scripts/check-trajectories.mjs`,
which looks at what each slide's trajectory, idle and widgets do as the lecture runs. Every way a
trajectory can run is here: a slider in joint space and in task space with both traces, a time
profile on its own, with a dwell and without one, and two profiles compared on agilus-duo, with
each of the six robotics widgets, and a toggle on a slide without a trajectory.

---
id: idle
scene: agilus
camera:
  lookAt: tool0
  offset: [1.5, 0.7, 1.5]
joints:
  joint_4: -0.3
idle:
  joint_1: { amp: 0.5, freq: 0.07 }
  joint_4: { amp: 0.7, freq: 0.09, phase: 3.0 }
anchored:
  - anchor: tool0
    offset: [24, -16]
    content: "$x_e$"
---
## Idle

---
id: after-idle
scene: agilus
joints:
  joint_4: 0.3
---
## After idle

Idle swept joint_1 and joint_4 around -0.3. This slide sets joint_4 to 0.3, which it keeps, and
neither it nor the scene sets joint_1, so leaving idle puts joint_1 back where idle found it.

---
id: joint-space
scene: agilus
camera:
  lookAt: [-1.1, 0.5, 0]
  offset: [0.4, 2.3, 2.5]
trajectory:
  control: slider
  space: joint
  trace: [joint, task]
  from: { joint_1: -1.2, joint_2: -0.7, joint_3: 1.1, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.2, joint_2: -1.2, joint_3: 0.5, joint_4: 0.0, joint_5: 1.2, joint_6: 0.0 }
widgets:
  - type: path
    label: s
  - type: jointgraph
    label: q(s)
---
## A slider in joint space

---
id: task-space
scene: agilus
camera:
  lookAt: [-1.1, 0.5, 0]
  offset: [0.4, 2.3, 2.5]
trajectory:
  control: slider
  space: task
  trace: [joint, task]
  from: { joint_1: -1.2, joint_2: -0.7, joint_3: 1.1, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.2, joint_2: -1.2, joint_3: 0.5, joint_4: 0.0, joint_5: 1.2, joint_6: 0.0 }
widgets:
  - type: path
    label: s
  - type: jointgraph
    label: q(s)
---
## A slider in task space

---
id: profile
scene: agilus
layout: graph
camera:
  lookAt: [-1.1, 0.55, 0]
  offset: [0.6, 1.5, 3.2]
trajectory:
  profile: cubic
  duration: 1.4
  dwell: 0.7
  from: { joint_1: -1.5, joint_2: -0.5, joint_3: 1.3, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.5, joint_2: -1.6, joint_3: 0.4, joint_4: 0.0, joint_5: 1.3, joint_6: 0.0 }
widgets:
  - type: curve
    profile: cubic
    show: [s, v, a]
anchored:
  - anchor: tool0
    offset: [24, -16]
    content: "$x_e$"
---
## A cubic profile, on its own

---
id: no-dwell
scene: agilus
layout: graph
camera:
  lookAt: [-1.1, 0.55, 0]
  offset: [0.6, 1.5, 3.2]
trajectory:
  profile: cubic
  duration: 1.4
  dwell: 0
  from: { joint_1: -1.5, joint_2: -0.5, joint_3: 1.3, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.5, joint_2: -1.6, joint_3: 0.4, joint_4: 0.0, joint_5: 1.3, joint_6: 0.0 }
anchored:
  - anchor: tool0
    offset: [24, -16]
    content: "$x_e$"
---
## A profile without a dwell

It never rests, so the motion never settles: the label shows once the camera has arrived.

---
id: time-markers
scene: agilus
layout: graph
camera:
  lookAt: [-1.1, 0.55, 0]
  offset: [0.6, 1.5, 3.2]
trajectory:
  control: time
  profile: cubic
  duration: 1.4
  dwell: 0.7
  from: { joint_1: -1.5, joint_2: -0.5, joint_3: 1.3, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.5, joint_2: -1.6, joint_3: 0.4, joint_4: 0.0, joint_5: 1.3, joint_6: 0.0 }
widgets:
  - type: curve
    profile: cubic
    show: [s, v]
  - type: jointgraph
    label: q(s)
  - type: compare
    label: Two profiles
    profiles: [cubic, quintic]
    labels: [cubic, quintic]
    quantities: [s, v]
---
## A time profile's markers

The curve's and the comparison's markers show the time, the joints graph's the robot's s. The
comparison has the slide's title.

---
id: between
---
## Without a scene

The traces and the playback of the slide before are gone here.

---
id: compare
scene: agilus-duo
layout: graph
camera:
  lookAt: [-1.1, 0.55, 0]
  offset: [0.6, 1.5, 3.2]
trajectory:
  control: time
  profile: cubic
  compare: quintic
  duration: 1.4
  dwell: 0.7
  from: { joint_1: -1.5, joint_2: -0.5, joint_3: 1.3, joint_4: 0.0, joint_5: 0.7, joint_6: 0.0 }
  to:   { joint_1:  1.5, joint_2: -1.6, joint_3: 0.4, joint_4: 0.0, joint_5: 1.3, joint_6: 0.0 }
widgets:
  - type: transport
    label: t
  - type: compare
    profiles: [cubic, quintic]
    labels: [cubic, quintic]
    quantities: [s, v, a]
  - type: toggle
    label: solid
    labels: [cubic, quintic]
---
## Two profiles compared

---
id: toggle-alone
scene: agilus-duo
layout: graph
camera:
  lookAt: [-1.1, 0.55, 0]
  offset: [0.6, 1.5, 3.2]
widgets:
  - type: toggle
    label: solid
    labels: [cubic, quintic]
---
## A toggle without a trajectory

It starts at the first robot, whichever the slide before left solid.

---
id: end
---
## The end, without a scene

`lysark check` compares the GPU memory here with the memory before the first scene.
