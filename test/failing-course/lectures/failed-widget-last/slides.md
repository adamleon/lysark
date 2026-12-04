---
id: title
---
# A widget that fails on the last slide

scripts/check-failed-widget.mjs builds this lecture of a course whose widget `faulty` throws in
each frame of the last slide, and requires lysark pdf to stop on it, naming that slide: the
export asks after each slide's picture, the last one's too (docs/course-widgets.md, "A widget
that fails").

---
id: frame
scene: fan
widgets:
  - type: faulty
    fails: frame
---
## Fails in a frame, last
