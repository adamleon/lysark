---
id: title
---
# Widgets that fail

scripts/check-failed-widget.mjs builds this lecture of a course whose widget `faulty` throws
where its slide says: as its slide goes, in a frame, or as it is built. It requires the deck to
show each slide and go on, and lysark pdf to stop on the first, naming the widget's slide
(docs/course-widgets.md, "A widget that fails").

---
id: away
scene: fan
widgets:
  - type: faulty
    fails: away
---
## Fails as it is put away

---
id: after-away
scene: fan
---
## After it

---
id: frame
scene: fan
widgets:
  - type: faulty
    fails: frame
---
## Fails in a frame

---
id: built
scene: fan
widgets:
  - type: faulty
    fails: built
---
## Fails as it is built

---
id: end
---
## Without a scene, after them
