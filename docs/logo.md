# The logo, the start-up screen and the loading indicator

Step 8 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built 2026-11-30),
from the author's SVGs. A course's own logo goes in the lower right corner of every slide
([course-files.md](course-files.md), "The course logo"). The editor panel's own loading pages show
the marching logo too (`src/editor/panel-logo.js`, `panel-page.js`), from extension 0.4.4 on.

## The SVGs

The author's ten SVGs are in `src/assets/brand/`: the logo (`lysark-logo.svg`) and nine
animations of it (`both-slide`, `dots`, `flip-chart`, `overlay`, `shuffle`, `shuffle-fast`,
`slide-down`, `slide-up`, `turn-over`). They animate with CSS or SVG animation, need no script,
and most of them stand still when the computer asks for reduced motion. Three are used so far:

- **The browser tab's icon** is `lysark-logo.svg`, in every lecture file and on the course site's
  index page. `vite.config.ts` writes it into the page as a `data:` address (Vite would make it a
  file of its own next to the page, which the one-file lecture can't have), and
  `scripts/site.mjs` does the same for the index page.
- **The start-up screen** is `lysark-both-slide.svg` (the two sheets slide together), centred on
  the page's background colour, from `index.html`. It shows while the lecture file starts and
  until the first slide is shown, so the first scene's build happens behind it, then fades out
  (`src/main.ts`, `hideSplash`). After 10 s it fades by itself, a CSS animation that needs no
  script, so a lecture that fails to start doesn't hide behind it. Its styles are in
  `index.html` itself, not in src/styles.css, so it is centred from the first paint also in
  `lysark dev`, where the stylesheet arrives with the scripts: before, a reload there showed the
  logo in the page's top left corner on white for a moment (the author, 2026-11-30). The page's
  colour before any stylesheet is the browser's own for the colour scheme
  (`<meta name="color-scheme">`, dark, or light for a light course theme), so no colour is
  written into the page twice. `scripts/check-dev.mjs` checks it in engine CI.
- **The loading indicator** is `lysark-dots.svg` (the dashed line marches), small in the stage's
  lower right corner, above the slide counter, while a scene builds for more than 300 ms
  (`src/overlay/busy-mark.ts`). It hides at once when the scene is there, so the PDF never
  catches it. Hidden, it isn't drawn at all (`visibility: hidden`): its animation would otherwise
  keep the browser painting on a slide at rest.

Each is shown as an image of the SVG (`<img>`), not as SVG markup in the page: an SVG's own
`<style>` would otherwise apply to the whole page, and the author's SVGs turn every animation off
for reduced motion.

## What the loading indicator can't show

three.js parses a scene's meshes on the page's main thread, and while it does the page doesn't
update at all, animations and the indicator included. So the indicator shows only while a build
waits on something else, such as a textured model's images decoding; the long first build of
the KUKA scene (about a second) freezes the page with the previous scene's last frame on screen,
as before. Parsing elsewhere would need a worker, which the one-file lecture can't load (no
workers from a URL, lysark-design.md §9). The first scene's build is covered by the start-up
screen.
