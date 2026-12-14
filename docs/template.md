# The course template

Step 19 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md), its second change:
`template/`, the files a new course starts from. Built 2026-12-14. The template repo the author
is to make from it, `adamleon/lysark-course-template` (lysark-v2.md section 8, 2026-12-14),
doesn't exist yet; until it does, a course starts from a copy of this folder (README.md,
"Starting a course").

## What is in it

Everything a course needs and nothing it has to delete, taken from AIS2105's repo with its names
taken out:

```
template/
  package.json        the engine's version, and a placeholder title
  lysark/course.yaml  the language of the engine's own words: en
  lectures/01-example/slides.md
                      a first lecture: a title over the pendulum, a text slide with pauses and
                      an equation, the pendulum with a slider and a plot, two columns, and a
                      closing slide
  README.md           a once-only setup list, then how to edit, add images and models, what to
                      do when something breaks, and how to change the engine version
  SETUP.md            setting up github.dev or VS Code for the preview, as AIS2105's, worded so
                      a course never edits it
  LICENSE             MIT-0, for the template's own files
  .github/workflows/  Publish lectures (build.yml) and Update engine (update-engine.yml),
                      AIS2105's but for the comments at their top
  .gitignore, .gitattributes, .vscode/   as AIS2105's
```

What a new course edits is the README's setup list: Pages on, then `description` and `homepage`
in `package.json`, `language` in `lysark/course.yaml`, the README's title, and the licence, then
one commit.

Three things are left out on purpose:

- **`homepage`.** It is the course's own address. Without it the VS Code extension says plainly
  that it is missing; with a placeholder, the panel would try to load a site that isn't there.
- **`package-lock.json`.** It records the commit the engine's tag pointed to, so it can't be
  written in the engine before that commit exists. The template repo gets its own from its Update
  engine run, and a course made from the template repo has it from the start. A copy of this
  folder has none until it runs Update engine.
- **A `tsconfig.json`, and TypeScript.** A course with no code passes `lysark typecheck` with
  nothing installed. The README's last section says what to add when the course gets code.

The lecture uses the pendulum, an engine scene with no robotics in it, and nothing from outside
the lecture file: no images, no models.

## How it is held to the engine

`template.test.ts`, with the unit tests:

- `template/package.json` pins `github:adamleon/lysark#v<the engine's version>`, so a release
  that doesn't move the pin with the version fails the tests. It has a description, no
  `homepage`, and the two scripts.
- `lysark/course.yaml` reads as the engine reads it and sets `language`, and every lecture goes
  through the build's own step, which also refuses a scene the engine doesn't have.
- The two workflows parse, run Node 24, call only `lysark` commands the engine has, and read only
  `pdfTodo` from `lysark-state.json`, which `lysark site` writes.
- Every link in the template's README and SETUP, and in the engine's README, reaches a file and
  heading that exist. A relative link from the template stays inside `template/`, which is all a
  course has; links into the engine are whole addresses, and never name a tag or a commit, as a
  course keeps them long after the engine's docs move on.

Its first lecture builds and passes `lysark check` like any other (checked 2026-12-14). Engine CI
making a whole course from it, as a course installs the engine, is step 19's next change.

## Keeping the template repo in step

A course made from the template repo never gets the template's later changes: GitHub copies the
files, not the history. What would need fixing in many courses at once belongs in the `lysark`
commands, which every course gets with Update engine, not in the workflows.

At each engine release (step-1-split.md, "Releasing a new engine version"), the release commit
moves `template/package.json`'s pin with the version. After tagging, the author runs the template
repo's Update engine with the tag, which moves its `package.json` and `package-lock.json`
together and publishes its own copy of the first lecture. Then, if `template/` changed in other
files, the author copies those from the tag, not from `main`, so they never ask for an engine
newer than the lock's. Copying `package.json` before Update engine would leave it naming the new
tag while `package-lock.json` still installs the old engine. npm follows the lock without a word,
so the publish would pass on the old engine and nothing would say so; Update engine sets the pin
itself, so copy `package.json` only after it, and only for its other fields.

A major tag whose release note changes the workflows or the first lecture needs both at once: the
publish Update engine starts would run the old workflows on the new engine. For such a tag the
author refreshes the template repo in one commit from a clone of it: copy the changed files from
the tag, run `npm install github:adamleon/lysark#<tag>`, and commit everything together. How such
a tag is announced is step 19's next change (the versioning rule in api.md).
