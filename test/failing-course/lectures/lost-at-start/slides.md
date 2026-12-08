---
id: title
---
# A scene whose module makes the browser lose the deck's WebGL context as the deck starts

scripts/check-lost-context.mjs builds this lecture of a course whose scene `blackout-at-start`
loses the WebGL context of the engine's canvas as three.js makes its renderer, which keeps the deck
from starting, and requires lysark check to see the loss though the deck never started, in both
its runs (docs/course-scenes.md, "Freed and counted").

---
id: blackout
scene: blackout-at-start
---
## Never shown
