---
id: title
---
# A scene that makes the browser lose the deck's WebGL context

scripts/check-lost-context.mjs builds this lecture of a course whose scene `blackout` loses the
WebGL context of the engine's canvas each time it is shown, and gives it back, and requires lysark
check to check it twice and fail it on the loss alone, its GPU lines not checked
(docs/course-scenes.md, "Freed and counted").

---
id: blackout
scene: blackout
---
## The lamp goes out, and on again

---
id: after
---
## Without a scene, after it
