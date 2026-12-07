---
id: title
---
# The test course

Engine CI builds this lecture with the course's own files in `lysark/` and checks that they
reach it: the language of the engine's words, the theme, and custom.css (docs/course-files.md).

---
id: curve
scene: arm
widgets:
  - type: curve
    profile: cubic
    show: [s, v, a]
---
## A curve without a title

Its title is in the course's language.

---
id: video
---
## A video

![A test clip](videos/clip.mp4)

---
id: more-media
---
## A WebM video, and audio

<video src="videos/clip.webm" controls muted loop autoplay></video>

<audio src="audio/tone.m4a" controls></audio>

<audio src="audio/tone.webm" controls></audio>

---
id: stepped
---
## A video in a reveal step

It plays by itself when its step is shown, and stops when the step is hidden again.

<!-- pause -->

<video src="videos/clip.mp4" controls muted loop autoplay></video>

---
id: bright
scene: bright
---
## A scene with its own renderer settings

Its scene file, scenes/bright.yaml, sets AgX and at most 1 device pixel per pixel over the
course's ACES and 1.5.

---
id: dim
scene: dim
---
## The same arm without shadows

scenes/dim.yaml switches shadows off, within the same running scene.

---
id: lit
scene: arm
---
## And with them again

The arm by its own name has the course's settings, shadows on.

---
id: gauge
scene: cart
joints:
  x: 0.3
widgets:
  - type: gauge
    bind: x
    range: [-0.6, 0.6]
    label: The cart
---
## The course's own widget

A gauge, `lysark/widgets/gauge.ts`, shows where the cart is on its rail (docs/course-widgets.md).

---
id: sway
scene: cart
script: { name: sway, period: 1.5 }
widgets:
  - type: gauge
    bind: x
    range: [-0.6, 0.6]
    label: The cart
---
## The course's own script

A script, `lysark/scripts/sway.ts`, keeps the cart where the slide before left it…

<!-- pause -->

…and sways it from this step on, 0.2 m each way (docs/course-scripts.md). In the PDF it holds the
cart still at the end of its sway.
