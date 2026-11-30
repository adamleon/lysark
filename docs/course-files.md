# A course's own files: lysark/

Step 7 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), "course plumbing and
the theme", built in parts from 2026-11-30. A course keeps the files that change the engine for
it in one folder, `lysark/` at the top of the course repo, next to `lectures/`. Every file in it
is optional: without it, the engine's defaults. So far it has the course setting file; the theme
files come next.

## The course setting file: lysark/course.yaml

```yaml
# lysark/course.yaml
language: nb
```

- **`language`**: the language of the engine's own words, `en` (English, the default) or `nb`
  (Norwegian Bokmål). They are:
  - the robotics widgets' words: the transport's ▶ Run / ▶ Kjør, the toggle's Highlighted: /
    Fremhevet:, the comparison's title and tabs (position vs. time / posisjon vs. tid), and the
    titles `curve` and `jointgraph` get when the slide gives none (Time scaling – cubic /
    Tidsskalering – cubic, Joint values q(s) / Leddverdier q(s));
  - the page's `<html lang>`, which the browser uses for hyphenation and screen readers;
  - the course site's index page (Open, Download / Åpne, Last ned).

  Words written in the slides stay as written. The presenter's keyboard help, the debug panel
  (d) and the editor panel stay in English: they are the lecturer's tools, not the lecture.

AIS2105's course.yaml says `nb`, so its lectures keep the words they have always had. Before
this setting the engine's words were a mix: the robotics widgets' in Norwegian, everything else
in English. The engine's demo lecture has none of those widgets, so it looks as before.

A mistake stops the build, with the file and the line, as a mistake in `slides.md` does:

```
lysark/course.yaml, line 2: 'langauge' isn't a course setting. Did you mean 'language'? The only one is: language
lysark/course.yaml, line 2: language 'no' isn't one the engine's words come in. Did you mean 'nb'? The languages are: en (English), nb (Norwegian Bokmål)
```

The settings to come from later steps live here too: the logo's place on slides (step 8) and the
size limit for video (step 9).

## How it reaches the lecture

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
  `scripts/site.mjs`), so a change there rebuilds every lecture. The index page reads the
  language itself (`courseLanguage`); on a file the build refuses it stays in English, and the
  failed lectures' annotations name the problem.
- **`lysark dev`** reloads the page when course.yaml changes.
- **Engine CI** builds the engine's test course (`test/course`, whose course.yaml says `nb`) with
  the engine installed as a course installs it, and checks that the setting reaches its lecture
  and its editor runtime (`scripts/check-test-course.mjs`).

`src/course/language.js` is plain JavaScript, like `src/editor/panel-page.js`, because
`scripts/site.mjs` runs in Node, which doesn't run TypeScript from inside a course's
`node_modules`.

## Moved out of step 7

"One copy of three.js" was listed under step 7 in the proposal. Today only the engine imports
three.js, so a course's build has one copy already; the risk is a course's own code (step 17)
importing it from the course's `node_modules`. Vite's `resolve.dedupe: ['three']` is the fix,
and it is added in step 17, where course code exists to check it with.
