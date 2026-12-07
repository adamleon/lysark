---
id: title
---
# A script that leaves things behind

scripts/check-left-behind.mjs builds this lecture of a course whose script `beacon` keeps an
interval, a frame loop and a timeout of its own running after its slide is left, and leaves
listeners and an element on the page, and requires lysark check to name each as the script's, not
the scene's (docs/course-scripts.md, "What a script leaves"). Its scene, `fan`, puts away what it
starts.

---
id: beacon
scene: fan
script: beacon
---
## The beacon

<!-- pause -->

The step its reveal() adds a listener at.

---
id: after
---
## Without a scene, after it
