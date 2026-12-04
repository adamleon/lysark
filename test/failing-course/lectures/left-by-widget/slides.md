---
id: title
---
# A widget that leaves things behind

scripts/check-left-behind.mjs builds this lecture of a course whose widget `ticker` keeps an
interval, a frame loop and a timeout of its own running after its slide goes, and leaves listeners
and an element on the page, and requires lysark check to name each as the widget's, not the scene's
(docs/course-widgets.md, "What a widget leaves"). Its scene, `fan`, puts away what it starts.

---
id: ticker
scene: fan
widgets:
  - type: ticker
    label: Ticks
---
## The ticker

---
id: after
---
## Without a scene, after it
