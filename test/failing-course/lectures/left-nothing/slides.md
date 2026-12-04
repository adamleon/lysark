---
id: title
---
# A scene and a widget that put away what they start

scripts/check-left-behind.mjs builds this lecture of a course whose scene `fan` turns in a frame
loop of its own, stopped as the deck leaves it and started again as it comes back, and whose
widget `clock` stops what it starts as its slide goes, and requires lysark check to pass it
(docs/course-scenes.md, "What else a scene leaves"; docs/course-widgets.md, "What a widget
leaves").

---
id: fan
scene: fan
widgets:
  - type: clock
    label: Seconds
---
## The fan

---
id: after
---
## Without a scene, after it
