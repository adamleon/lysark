# Course lectures

Lecture slides built with [Lysark](https://github.com/adamleon/lysark). Each lecture is a folder
in `lectures/` with a `slides.md`. Every push to `main` rebuilds the lectures that changed and
publishes them on this repo's GitHub Pages site, each as one HTML file that works offline and as
a PDF.

## Setting up this course (once)

If this repo already has a failed run of Publish lectures in its Actions tab, that is expected:
Pages wasn't on yet ("Get Pages site failed"), or, in a copy of the engine's `template/` folder,
there is no `package-lock.json` yet ("Dependencies lock file is not found"). Then:

1. In this repo's **Settings**, open **Pages** and set **Source** to **GitHub Actions**. (On a
   free GitHub account, Pages needs the repo to be public: Settings, General, Danger Zone.)
2. Edit `package.json` (on GitHub: open the file and click the pencil):
   - set `"description"` to the course's title, which heads the site's index page;
   - add a line after it, `"homepage": "https://<account>.github.io/<repo>/",` with this repo's
     account and name. The site is published at that address, and the VS Code extension loads
     its preview from there.
3. In `lysark/course.yaml`, set `language` to `en` or `nb`: the language of the engine's own
   words, such as the index page's.
4. Put the course's name at the top of this README, and delete this section.
5. `LICENSE` covers the files that came from the template (MIT-0, which asks for no notice).
   Replace it with the licence you want for your lectures, or delete it.
6. Commit (with the pencil, each save already was one). That runs Publish lectures, which
   should now pass. The site is at the `homepage` address a minute or two later. (A repo with no `package-lock.json`, made by copying the
   engine's `template/` folder, fails here: run Update engine as below, which writes it.)

`lectures/01-example/` is a first lecture to read and replace. To get a newer engine, see
[Changing the engine version](#changing-the-engine-version).

## Editing

- **Quick fix from any computer:** press `.` on this repo's GitHub page to open it in the
  browser editor (github.dev). Edit, then commit from the Source Control view. The site updates
  about two minutes later; press F5 in the lecture tab to see it. The address keeps the slide
  number, so you stay on the same slide.
- **From a phone:** open the file on github.com and use the pencil icon.
- **With the Lysark extension (github.dev or VS Code):** accept the offer to install it when the
  repo opens, open a lecture's `slides.md`, and click ▷ in the editor's title bar (the first time,
  click **Load** when asked about the course's site). The panel beside the text shows the lecture,
  follows the cursor, and updates when you press Ctrl+S. To set a 3D camera view, move the camera
  with the mouse, click in it and press V (or click the panel's camera button); the view is written
  into that slide's `camera:`. The panel works once the site has been published.
- **Setting up a computer for the preview,** in github.dev or in desktop VS Code with a clone:
  see [SETUP.md](SETUP.md).

What a slide can hold, from text and images to scenes, sliders and plots, is in the engine's
[reference for slides.md](https://github.com/adamleon/lysark/blob/main/docs/slides.md), and what
else to read in its [README](https://github.com/adamleon/lysark#for-lecturers-what-to-read).

## Images

Put images in the lecture's folder, for example `lectures/01-example/images/`, and use them in
`slides.md` the normal Markdown way: `![Robot cell](images/cell.png)`. Paths are relative to
`slides.md`; images shared by several lectures can go in `assets/` (`../../assets/logo.png`).
The build copies every image into the lecture file, so it still works offline. A missing image
or a web address stops the build with a message naming the slide.

## Models

A 3D scene can show a part from a CAD program. Export it as a binary STL (or a GLB from
Blender), at most 5 MB, and put it in the lecture's folder, for example
`lectures/01-example/models/`, or in `assets/` when several lectures share it. Then add it as
an object to the lecture's scene file, for example `scenes/agilus.yaml` beside `slides.md` for a
lecture that uses the `agilus` scene (if the lecture has none, create it with `base: agilus` as
its first line):

```yaml
base: agilus

objects:
  part:
    model: models/part.stl   # from slides.md, as for images
    unit: mm                 # what the file is measured in; without it, metres
    up: z                    # the axis that is up in the file; without it, y
    at: [0.8, 0, 0]          # metres, y up: on the floor beside the robot
```

Every slide with `scene: agilus` shows it. SolidWorks writes millimetres with z up, as above.
To move it, press M in the editor panel and drag its ring; letting go writes `at` into the
scene file. The path's letter case must match the names on disk exactly (`part.STL` if that is
how it was saved), because the lectures are built on Linux. Commit the file to git itself, not
with Git LFS: the build doesn't fetch LFS files. More in the engine's
[scene files guide](https://github.com/adamleon/lysark/blob/main/docs/scene-files.md#models).

## When something breaks

A commit that breaks a lecture doesn't take it down: that lecture keeps its previous version,
the other lectures still publish, and the run is marked with a red ✗ in the Actions tab. To
publish again without a new commit, use **Run workflow** on "Publish lectures" in the Actions
tab rather than re-running an old run.

A green run can still show a "No artifacts named …" error. GitHub was slow to list the upload,
and the run tried the publish again and got it out. Only a red ✗ means something didn't publish.

## Changing the engine version

The engine version is pinned in `package.json` and `package-lock.json`. Editing the version in
`package.json` alone has no effect. To change it, open the Actions tab, pick **Update engine**,
press **Run workflow**, and type the version tag (for example `v2.30.2`). The engine's tags are
at https://github.com/adamleon/lysark/tags; its README says which tags can need a change here.

## When the course gets code

A course can have its own 3D scenes, widgets and scripts, in TypeScript, in `lysark/scenes/`,
`lysark/widgets/` and `lysark/scripts/`. That needs a clone and Node.js 24 on a computer; the
engine's [README](https://github.com/adamleon/lysark#for-lecturers-what-to-read) lists the docs.
`npx lysark typecheck` checks the code, and says which versions of TypeScript and three.js's
types to install. Install them with npm on that computer and commit `package.json` and
`package-lock.json` together: a dependency added to `package.json` by hand, in github.dev,
leaves the two out of step, and every publish then fails at `npm ci`.
