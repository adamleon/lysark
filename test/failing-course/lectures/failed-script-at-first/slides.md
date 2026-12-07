---
id: title
---
# A script that fails as it is left from its first step, on the last slide

scripts/check-failed-script.mjs builds this lecture of a course whose script `faulty` throws as
its slide is left from its first reveal step, as ← leaves it in class, on the lecture's last slide,
which lysark check's pass back over the lecture never enters, and requires lysark check to fail it
(docs/course-scripts.md, "A script that fails").

---
id: stop-at-first
scene: pendulum
script: { name: faulty, fails: stop-at-first }
---
## Fails as it is left from its first step, last

<!-- pause -->

The step it doesn't fail from.
