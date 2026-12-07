---
id: title
---
# Scripts that fail

scripts/check-failed-script.mjs builds this lecture of a course whose script `faulty` throws
where its slide says: as its slide goes, in a frame, at a reveal step, or as it starts. It
requires the deck to show each slide and go on, the script to be stopped, lysark check to fail,
and lysark pdf to stop on the first, naming the script's slide (docs/course-scripts.md, "A script
that fails").

---
id: stop
scene: pendulum
script: { name: faulty, fails: stop }
---
## Fails as it is stopped

---
id: after-stop
scene: pendulum
---
## After it

---
id: frame
scene: pendulum
script: { name: faulty, fails: frame }
---
## Fails in a frame

---
id: reveal
scene: pendulum
script: { name: faulty, fails: reveal }
---
## Fails at a reveal step

<!-- pause -->

The step it fails at.

---
id: start
scene: pendulum
script: { name: faulty, fails: start }
---
## Fails as it is started

---
id: end
---
## Without a scene, after them
