---
id: title
---
# A scene, a widget and a script that put away what they start

scripts/check-left-behind.mjs builds this lecture of a course whose scene `fan` turns in a frame
loop of its own, stopped as the deck leaves it and started again as it comes back, whose widget
`clock` stops what it starts as its slide goes, and whose script `metronome` stops what it starts
as its slide is left, and requires lysark check to pass it (docs/course-scenes.md, "What else a
scene leaves"; docs/course-widgets.md, "What a widget leaves"; docs/course-scripts.md, "What a
script leaves").

---
id: fan
scene: fan
script: metronome
widgets:
  - type: clock
    label: Seconds
---
## The fan

<!-- pause -->

The step the metronome counts its beats at.

---
id: after
---
## Without a scene, after it
