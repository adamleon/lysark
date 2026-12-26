# A course's own files: lysark/

Step 7 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), "course plumbing and
the theme", built 2026-11-30. A course keeps the files that change the engine for it in one
folder, `lysark/` at the top of the course repo, next to `lectures/`:

```
lysark/
  course.yaml   the course's settings: the language of the engine's words, the media limit
  theme.yaml    colours and fonts by name (the easy level)
  custom.css    any CSS, at your own risk (the advanced level), and the files it names
  logo.svg      the course's logo, in the lower right corner of every slide (or .png, .webp, .jpg)
  scenes/       the course's own 3D scenes (step 17, course-scenes.md)
  widgets/      its own widgets (step 18, course-widgets.md)
  scripts/      its own scripts, which slides run (step 18, course-scripts.md)
```

Every file is optional: without it, the engine's defaults. A course with none looks as before,
with two changes this step makes for every course: the engine's own words are English unless
course.yaml says otherwise (the robotics widgets' words were Norwegian before, so a course using
them needs `language: nb` to keep them), and links in slide text have the `--link` colour instead
of the browser's own.

## The course setting file: lysark/course.yaml

```yaml
# lysark/course.yaml
language: nb
media-limit: 200
```

- **`language`**: the language of the engine's own words, `en` (English, the default) or `nb`
  (Norwegian Bokmål). They are:
  - the robotics widgets' words: the transport's ▶ Run / ▶ Kjør, the toggle's Highlighted: /
    Fremhevet:, the comparison's tabs, and the titles `curve`, `compare` and `jointgraph` get
    when the slide gives none (Time scaling – cubic / Tidsskalering – cubic, position vs. time /
    posisjon vs. tid, Joint values q(s) / Leddverdier q(s));
  - the page's `<html lang>`, which the browser uses for hyphenation and screen readers;
  - the course site's index page (Open, Download / Åpne, Last ned).

  Words written in the slides stay as written. The presenter's keyboard help, the debug panel
  (d) and the editor panel stay in English: they are the lecturer's tools, not the lecture.
- **`media-limit`**: the most megabytes of video and audio one lecture may build in, 100 by
  default, or `off` for no limit ([media.md](media.md), "The size limit"). The PDF's note about
  a video or audio is in the course's language too.

AIS2105's course.yaml says `nb`, so its lectures keep the words they have always had. Before
this setting the engine's words were a mix: the robotics widgets' in Norwegian, everything else
in English. The engine's demo lecture has none of those widgets, so it looks as before.

A mistake stops the build, with the file and the line, as a mistake in `slides.md` does:

```
lysark/course.yaml, line 2: 'langauge' isn't a course setting. Did you mean 'language'? They are: language, media-limit
lysark/course.yaml, line 2: language 'no' isn't one the engine's words come in. Did you mean 'nb'? The languages are: en (English), nb (Norwegian Bokmål)
lysark/course.yaml, line 3: media-limit is '200MB': give the most megabytes of video and audio one lecture may build in, such as media-limit: 200, or media-limit: off for no limit
```

## The course logo: lysark/logo.svg

A course's own logo, in the lower right corner of every slide, with the slide counter to its left
(the author's choice, 2026-11-30). It is `lysark/logo.svg`, or `logo.png`, `logo.webp` or
`logo.jpg`; two of them at once stop the build (`lysark/logo.svg and lysark/logo.png are both the
course logo: keep one of them`). It is built into the lecture file, so it shows offline, and it
shows in the editor panel and the PDF too.

It is drawn 28 px high, as wide as its shape makes it, at most 160 px, so a wide logo (a name next
to a mark) suits it better than a tall one. The same image is on the dark screen and the white
PDF page, so a logo that reads on both works best: one with its own background, say. On a small
stage, under 600 px wide or 500 px high (a phone, or a narrow editor panel without C), the logo
is hidden and the counter is back in the corner, since the slide's content needs the room there.

How it works: vite-plugin-course.ts finds the file (`courseLogo`) and imports it in
`virtual:lysark-course`, which makes it an image address (a `data:` address in the lecture file
and the editor runtime); `src/overlay/course-logo.ts` puts the image in the corner and sets
`--course-logo-space` to its width whenever it is shown, and `.deck-counter` in src/styles.css
keeps that much room. On the demo and on Baneplanlegging with a test logo, no slide's content is
under the logo at 1600×900, 1280×720 or on a phone, upright or on its side.

## The theme: lysark/theme.yaml (the easy level)

A course's colours and fonts, by name. Everything is optional: what the theme doesn't name keeps
the engine's look.

```yaml
# lysark/theme.yaml
base: dark            # the engine palette the theme starts from: dark (the default) or light
colors:
  accent: '#0b6bcb'   # in quotes: in YAML, a # after a space starts a comment
  accent-2: '#e8a33d'
  link: '#5aa9ff'
fonts:
  text: Inter, system-ui, sans-serif
  headings: Georgia, serif
print:                # the PDF's colours, on top of the engine's light palette
  colors:
    accent: '#0a4f96'
```

- **`colors`**: each as `'#rrggbb'` (or `'#rgb'`), in quotes. The names:
  - the page: `background` (also the 3D view's), `surface` (panels and cards), `control` and
    `control-hover` (buttons), `text`, `text-dim`, `accent` (the slide titles, the widgets'
    buttons, sliders and readouts, the overview's selection, a plot's main line, the labels in
    the scene), `accent-2` (the second accent, and "moving"), `good` (bold text, "settled"),
    `bad` ("unstable"), `link`;
  - the 3D view: `grid`, `grid-minor`, `axis-x`, `axis-y`, `axis-z` (a frame's axes), and the
    colours objects in scene files can have, `object-grey`, `object-white`, `object-black`,
    `object-red`, `object-yellow`, `object-green`, `object-blue`, `object-wood`, `object-metal`,
    and `outline`, the outline look's lines ([looks.md](looks.md));
  - plots: `plot-axis`, `plot-velocity` (a time scaling's velocity), `plot-compare` (the first
    profile in a comparison), `ghost` (the ghost robot and its line), and `plot-1` to `plot-6`
    (the lines of a plot with several, such as a joint graph's joints).
- **`render`**: the 3D view's renderer, `tone-mapping`, `exposure`, `shadows`, `pixel-ratio` and
  `look`, for the whole course; a scene file can set its own ([render-settings.md](render-settings.md),
  [looks.md](looks.md)).
- **`fonts`**: `text`, `headings` and `code`, each a list of font names as CSS writes it, the
  first one the computer has is used. A name with a space goes in quotes inside the list, and
  then the whole list in the other kind of quotes: `code: "'JetBrains Mono', monospace"`. Only
  fonts installed on the computer showing the lecture work this way; a font of the course's own
  goes in custom.css (below), which builds it into the lecture file.
- **`base`**: `dark` starts from the engine's dark screen palette, `light` from its light one (the
  PDF's: white page, dark text). A light theme's colours are used in the PDF too.
- **`print`**: the PDF's colours. Without them, a dark theme's PDF has the engine's light palette,
  as before; a light theme's PDF has its own colours.

Each name is a CSS token of the engine's stylesheet: `accent` is `--accent` (src/styles.css, at
the top), so custom.css and the HTML in a slide (`style="fill: var(--accent)"`) use the same
names. The names are kept across engine versions: a theme written now works with later engines.
A mistake stops the build with the file and line:

```
lysark/theme.yaml, line 3: 'accent' has no colour. In YAML a # after a space starts a comment, so put the colour in quotes: accent: '#ff3b3b'
lysark/theme.yaml, line 4: 'acent' isn't a theme colour. Did you mean 'accent'? They are: background, surface, …
```

## Your own CSS: lysark/custom.css (the advanced level)

Any CSS, loaded after the engine's styles and the theme, so it wins. It can set every token
(`--border`, `--shadow-text` and the others the theme file doesn't name, or a theme name again),
restyle anything, and bring a font of the course's own:

```css
/* lysark/custom.css */
@font-face {
  font-family: 'Course Sans';
  src: url('fonts/course-sans.woff2') format('woff2');
}
:root {
  --font-text: 'Course Sans', system-ui, sans-serif;
}
.slide-content h2 {
  text-transform: uppercase;
}
```

Files it names with `url()` are found from where it is (`lysark/fonts/course-sans.woff2`, or
`../assets/x.png` from the course's shared `assets/`) and built into the lecture file, so it still
opens offline. **At your own risk:** the engine's class names (`.slide-content`, `.layout-split`,
…) are not a promise and may change in any engine version; the theme names above are.

A token set on `:root` in custom.css wins on screen and in the PDF, over the engine's palettes
and the theme (their rules count as much as a plain `:root`, so the one loaded last wins). For the
screen only, write it under `:root:not([data-theme='print'])`; for the PDF only, under
`:root[data-theme='print']`. The colours the stylesheet also uses with transparency (`background`,
`surface`, `text`, `accent`, `accent-2`, `good`) have a twin with the colour's three numbers, which
custom.css sets along with it: `--accent: #0b6bcb; --accent-rgb: 11, 107, 203;` (theme.yaml makes
the twin itself).

## How the theme reaches the lecture

- `vite-plugin-course.ts` reads `theme.yaml`, checks it (`src/course/theme-file.ts`), and adds the
  CSS it makes (`themeCss`) to the end of the engine's stylesheet; it imports `custom.css` last of
  all, so its rules come after everything else. A light theme also sets `data-palette="light"` on
  the page, which turns the engine's light palette on (the block the PDF uses, src/styles.css);
  `initTheme` (src/theme.ts) sets it too, for the editor panel's page. The palettes' and the
  theme's rules have their conditions inside `:where()` (`:root:where([data-palette='light'])`),
  so each counts as much as a plain `:root` and the order they are loaded in decides; `:where()`
  is in every browser since 2021 (Chrome 88, Firefox 78, Safari 14).
- The engine's folders are compared without regard to letter case on Windows: Vite names files
  with the disk's case, and a course opened as `cd c:\users\...` has another, which would have
  dropped the theme without a word (found by the review, 2026-11-30).
- The editor runtime is a site of files, where Vite would make a file of each image or font over
  4 kB; the panel's page takes images only as `data:` (src/editor/panel-page.js). So in the
  editor runtime every image is built into its CSS, wherever the course keeps it, and so is every
  file in `lysark/`, as everything is in the lecture file (`config` in vite-plugin-course.ts);
  KaTeX's fonts stay files, which the panel takes from the course site. The panel's page also
  has a stylesheet of VS Code's that sets the body's font, so src/styles.css sets the theme's
  font on the body itself, and the runtime sets the page's `lang`, which the panel's page doesn't
  have from the build.
- Scripts read a colour or a font when they draw (`themeColor`, `themeFont` in src/theme.ts), so
  plots, the 3D background and the grid follow the theme; the plots' labels, which were always
  `11px system-ui`, now use the `text` font.
- The token names were reviewed for this (2026-11-30): the names that told what a lecture used
  them for became names of what they are. `--bg` is `--background` (and `--bg-rgb`
  `--background-rgb`), `--cheese` `--accent-2` (and `--cheese-rgb` `--accent-2-rgb`),
  `--surface-hi` and `--surface-hi2` `--control` and `--control-hover`, `--grid-major` `--grid`,
  `--frame-x/y/z` `--axis-x/y/z`, `--plot-v` `--plot-velocity`, `--plot-joint-1..6` `--plot-1..6`.
  New: `--surface` (the panels' colour as `#rrggbb`), `--link` (links had the browser's own link
  colour), and `--font-text`, `--font-headings`, `--font-code`. No colour changed: the demo and
  Baneplanlegging have the same computed style on every element of every slide, on screen and in
  the PDF's colours, but for the link's colour and the plots' font (the theme's text font,
  `system-ui` first, as uPlot's own was). A course whose slides used an old name in their HTML
  would lose that colour; AIS2105's don't, and the demo's one use is renamed.
  `theme-tokens.test.ts` (at the top of the repo, as it reads src/styles.css from disk) fails on
  any token the engine uses that the stylesheet doesn't define.
- The 3D scenes' own lights and materials take their colours from tokens too (step 15): the
  stage's lights and floor shadow and the pendulum's parts (`--light-*`, `--ground-shadow`,
  `--part-*`), not in a theme's names, so set in `custom.css` if at all, and never read by a
  course's own code, which has tokens of its own (course-scenes.md); the outline look's line
  is one (`outline`, [looks.md](looks.md)). The robots' colours
  are in their model files (the arm's URDF, the KUKA's meshes) and stay there. The objects in
  scene files follow the theme already.

## How the settings reach the lecture

- **The build.** `vite-plugin-course.ts` reads `<course>/lysark/course.yaml`, checks it
  (`src/course/course-settings.ts`, which, like the slide compiler, is given the text and never
  reads a file), and hands the settings to the deck as the module `virtual:lysark-course`. It
  also sets the page's `<html lang>`. `src/main.ts` sets the deck's language first thing
  (`src/course/language.js`), before any widget is made, and the robotics widgets take their
  words from `src/robotics/words.ts`.
- **The editor panel.** The editor runtime is built with the course's files too, so the panel
  shows a lecture as students get it: `lysark editor-build` uses the course it is run in (before,
  it built from the engine alone), and course CI's `lysark site` passes its course. A change in
  `lysark/` reaches the panel after a push, as any change to the editor runtime does.
- **Course CI.** A lecture's version now includes the `lysark/` folder (`lectureVersion` in
  `scripts/site.mjs`), so a change to any file there (the settings, the theme, custom.css and its
  fonts and images) rebuilds every lecture. The index page reads the language itself
  (`courseLanguage`): when the file can't be read or its `language` isn't one of the languages,
  the index page is in English, and the failed lectures' annotations name the problem.
- **`lysark dev`** loads the page again when course.yaml, theme.yaml or custom.css changes, or
  one of them is made or removed (vite-plugin-course.ts watches the folder itself: asking Vite to
  watch a file that isn't there, as the first version did, stopped the deck loading in dev for
  every course without course.yaml; engine CI now opens `lysark dev` for the demo and the test
  course, `scripts/check-dev.mjs`).
- **Engine CI** builds the engine's test course (`test/course`: course.yaml says `nb`, and it has
  a theme, a custom.css that sets a token the theme sets too and names two images, one in
  `lysark/` and one in `assets/`, and a logo) with the engine installed as a course installs it,
  and checks that each reaches its lecture, on screen and in the PDF's colours, and its editor
  runtime (`scripts/check-test-course.mjs`).

`src/course/language.js` is plain JavaScript, like `src/editor/panel-page.js`, because
`scripts/site.mjs` runs in Node, which doesn't run TypeScript from inside a course's
`node_modules`.

## Moved out of step 7

"One copy of three.js" was listed under step 7 in the proposal. Until step 17 only the engine
imported three.js, so a course's build had one copy already. Since step 17 a course's own code
may import it too, and Vite's `resolve.dedupe: ['three']` (vite.config.ts) gives that code the
engine's copy; `lysark check` fails a lecture file with a second one
([course-scenes.md](course-scenes.md), "One three.js").
