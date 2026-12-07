---
id: title
---
# A scene that leaves things on the page

scripts/check-left-behind.mjs builds this lecture of a course whose scene `litter` leaves
listeners, elements and an object in the 3D world behind when the deck leaves it, and requires
lysark check to name each (docs/course-scenes.md, "What else a scene leaves"). The slide's widget,
`clock`, and its script, `metronome`, put away what they start: the check gives neither a line of
its own, and the scenes' line ends saying a widget or a script may have left it, as in any lecture
with both.

---
id: litter
scene: litter
script: metronome
widgets:
  - type: clock
---
## The litter

---
id: after
---
## Without a scene, after it
