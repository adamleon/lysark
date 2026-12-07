---
id: title
---
# A script that fails on the last slide

scripts/check-failed-script.mjs builds this lecture of a course whose script `faulty` throws in
a frame of the last slide, and requires lysark pdf to stop on it, naming that slide: the export
asks after each slide's picture, the last one's too (docs/course-scripts.md, "A script that
fails").

---
id: frame
scene: pendulum
script: { name: faulty, fails: frame }
---
## Fails in a frame, last
