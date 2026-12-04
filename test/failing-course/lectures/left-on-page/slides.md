---
id: title
---
# A scene that leaves things on the page

scripts/check-left-behind.mjs builds this lecture of a course whose scene `litter` leaves
listeners, elements and an object in the 3D world behind when the deck leaves it, and requires
lysark check to name each (docs/course-scenes.md, "What else a scene leaves"). The slide's widget,
`clock`, puts away what it starts: the check gives it no line of its own, and the scenes' line
ends saying a widget may have left it, as in any lecture with one.

---
id: litter
scene: litter
widgets:
  - type: clock
---
## The litter

---
id: after
---
## Without a scene, after it
