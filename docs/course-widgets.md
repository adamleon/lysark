# A course's own widgets

Step 18 of [lysark-v2.md](lysark-v2.md), its first part, built 2026-12-04: a course can have
widgets of its own, beside the engine's, and its slides list them under `widgets:` as they list
a plot. A widget is the course's code, run on the page when its slide is shown, and a
description of what slides may write in it, which the build checks slides against. It follows a
course's own scenes ([course-scenes.md](course-scenes.md)) in where it is, the rules the build
holds it to and the files it may bring. Its second part, planned next: `lysark check` on what a
widget leaves behind when its slide goes (below, "Not yet"). Course and lecture scripts, step
18's other half, wait for the author's answers to questions about their format
([handover.md](handover.md), "Proposals (not built)").

## Where they are

A course's widgets are in its `lysark/widgets/` folder: each widget is its builder,
`<name>.ts`, with its description, `<name>.yaml`, beside it, as the engine's plot is
(`src/overlay/widgets/plot.ts` beside `plot.yaml`). The file's name is the widget's type, which
slides write in `type:`:

```
lysark/
  widgets/
    gauge.ts       the widget's builder
    gauge.yaml     what slides may write in it
    shared/        code the widgets share, in a folder of its own
```

The description is the same as plot's ([widgets.md](widgets.md), "A description: plot"): its
parameters, each `text`, `number`, `range` or `channel`, required or with a default. The build
checks every slide's widget of the type against it, with the same messages ("slide 3 gauge range
must be [min, max]"), and a `channel` parameter's name against the slide's scene.

The engine's test course has one, `test/course/lysark/widgets/gauge.ts`: a bar that shows a
channel of the slide's scene within a range the slide gives. Its slide (`id: gauge` in the
`course-files` lecture) shows the cart's place:

```yaml
widgets:
  - { type: gauge, bind: x, range: [-0.6, 0.6], label: The cart }
```

It is the example to copy.

## Writing one

A widget's builder is written against `lysark/api` ([api.md](api.md)) and nothing else of the
engine's. Its file's default export is a `WidgetBuilder`: a function the page calls with the
widget's spec, as the build checked it, and a context, when the widget's slide is shown. The
spec has the widget's `type`, then each parameter the slide gave or that has a default, in the
description's order. The context has `scene()`, the slide's scene, or null when it couldn't be
built, and `wake()`, which starts the frames again should they have stopped (below). The builder
returns the widget, or null (and says why in the console) when it can't make one:

- `el`, the widget's element, which the page puts under the slide's text;
- `onFrame(t)`, optional, run in each frame, `t` in seconds from an arbitrary start;
- `dispose()`, optional, run when the slide goes, to stop what the widget started.

```ts
import { channelNamed, parseBinding, readField, themeColor, type WidgetBuilder } from 'lysark/api'

interface GaugeSpec {
  type: 'gauge'
  bind: string
  range: [number, number]
  label?: string
}

const buildGauge: WidgetBuilder<GaugeSpec> = (spec, ctx) => {
  const { channel: name, field } = parseBinding(spec.bind)  // 'x', or 'x.error'
  const channel = channelNamed(ctx.scene()?.channels ?? {}, name)
  if (!channel) return null
  const el = document.createElement('div')
  // … the bar
  const draw = () => {
    const now = readField(channel, field)                    // measured, setpoint or error
    bar.style.background = themeColor('--accent')
    // …
  }
  draw()
  return { el, onFrame: draw }
}

export default buildGauge
```

`parseBinding` and `readField` are what the engine's plot reads a channel with, handed out for
a course's widgets ([api.md](api.md)). The widget names its own spec's type (`GaugeSpec`): the
build has checked the slide against the `.yaml`, so the spec has that shape, and the engine's
`WidgetSpec` needn't list it. Nor should a course add it there by declaration merging
(`declare module 'lysark/api'`, as robotics adds its six): no code of the course's reads a
compiled slide's widgets, and a course that took the engine's `plot` with a spec of its own
would declare `plot` twice with two types, which TypeScript refuses (TS2717).

A widget is on a slide with a scene (the build refuses `widgets:` on one without), and the
frames run as long as the scene is shown, so `onFrame` runs in every frame of its slide. Draw it
in the builder as well, as the gauge does, and it shows its value from the moment its slide's
text is in, before the first frame. The frames stop only on a slide whose scene couldn't be built
(course-scenes.md, "A scene that fails"), where `scene()` is null; a widget that works without
the scene and changes something there, from its own controls, calls `ctx.wake()`.

The hard rules hold for a course's widget as for the engine's: it never fetches anything and
never imports anything while it runs, so the lecture file still opens from disk, and its colours
are the theme's tokens, read with `themeColor()` when it draws, never as its module loads, or
the PDF's print theme isn't its. Its look goes in the course's `lysark/custom.css`
([course-files.md](course-files.md)), as the gauge's does: a stylesheet the widget imports
stops the build (below).

## The rules the build holds a course to

- **Every `.ts` directly in `lysark/widgets/` is a widget** and has its `.yaml` beside it, and
  every `.yaml` there has its `.ts`. Either missing stops the build, naming the file. Code the
  widgets share goes in a folder inside `lysark/widgets/`; a `.d.ts` isn't a widget. A
  widget's code ends in `.ts` in lower case, and a link counts as the file it links to, as for
  a course's scenes ([course-scenes.md](course-scenes.md), "The rules the build holds a course
  to").
- **A course's widget with the type of one of the engine's takes its place**, with a warning
  in the build (and, in GitHub Actions, on the run's page): "lysark/widgets/curve.yaml takes the
  place of the engine's widget 'curve': slides with a 'curve' widget get the course's". That
  holds for every type the engine has: the described `plot`, the `slider`, whose check is code,
  and robotics' six, whose checks are robotics' compile half. The course's description checks
  the slides' widgets of the type, and its builder builds them; the engine's check and builder
  for it are left out, and a lecture whose only robotics is that widget no longer carries
  robotics' page half. So an engine update that adds a widget type a course already has never
  changes what the course's slides show.
- **A description's mistakes** stop the build with the file and the line, as plot's would
  ([widgets.md](widgets.md)).

## A widget that fails

A widget's builder, `onFrame` or `dispose()` can fail as it runs, where no build can see it.
Then one widget's failure doesn't take the slide or the others with it:

- **Its builder throws, or gives what isn't a widget** (its element itself, or nothing, which
  only a type check would have caught): the slide is shown without that widget, with its text
  and its other widgets.
- **Its `onFrame` throws**: the slide's other widgets still get the frame, and the frames go
  on.
- **Its `dispose()` throws**: the slide's other widgets are still put away, and the next slide
  is shown.

Each is said as an uncaught error, naming the widget's type and when it failed: "the widget
'gauge' failed as it was built: TypeError: Cannot read properties of undefined (reading
'toFixed')", "the widget 'gauge' failed as it was built: TypeError: its builder gave no element:
a builder gives { el }, or null", "… failed in a frame: …", "… failed as it was put away: …",
with the widget's own error as its cause. So it is in the browser's console and `lysark check`
fails the lecture on it. An error in a frame is said once on a slide, though the widget throws it
in every frame, and each widget's is said, though two fail; on the slide shown again, it is said
again. The VS Code panel's banner shows an error on the slide whose widget it is: a widget put
away as the next slide comes in is the slide left's, which the banner no longer shows (VS Code's
status bar still says it). The engine's own widgets are held the same way.

A widget whose code throws as it is imported, a statement outside its builder that fails, is
different, as a scene's is ([course-scenes.md](course-scenes.md), "Writing one"). The VS Code
panel has every widget of the course, so it stops the panel for every lecture until it is fixed.
In the lecture files it stops only those of lectures with that widget, which `lysark check`
fails.

## Files a widget brings

A widget's code can bring files of its own, and the build holds them to the same rules as a
scene's ([course-scenes.md](course-scenes.md), "Files a scene brings"): a file with `?inline`
or `?raw`, at most 5 MB; never a file as an address (`?url`), a worker, a stylesheet or an
import from the network; and no `import.meta.url`, `new Worker(…)` or `import()` in the code.
The check holds the code in `lysark/widgets/` and the course's own code it imports, wherever it
is in the course, and a link elsewhere in the course that leads into `lysark/widgets/` (a
widget's file, or a folder there) is a widget's code as what it leads to is. Its messages say
"widget" where a scene's say "scene", and point here. Code in `lysark/scenes/` or
`lysark/widgets/` is worded for its folder, whoever imports it; the course's other code, a
helper in `lysark/lib/` say, for whichever imported it first.

## In the lecture file and the panel

A lecture's file carries the builder of a course's widget only if one of its slides has that
widget, as it carries plot's (`vite-plugin-lecture.ts`). The page adds the deck's widget
builders after the engine's and the modules', and a course's takes the place of the one before
it of its type (`src/main.ts`). The VS Code panel can show any lecture, so its build carries
every widget of the course (`virtual:lysark-widgets`). In `lysark dev` a change to a widget's
code loads the page again, and a widget's `.yaml` changed, or a widget added or removed, starts
the dev server afresh, as for a course's scenes.

## Type-checked, if the course wants

`npx lysark typecheck` checks a course's widgets with its scenes: with no `tsconfig.json` of the
course's own it checks everything in `lysark/` ([api.md](api.md), "How course code is
type-checked"). The test course's gauge is checked so in engine CI.

## Not yet

- **What a widget leaves behind.** `lysark check` fails a lecture whose scene leaves a timer, a
  listener or an element behind when the deck leaves it ([course-scenes.md](course-scenes.md),
  "What else a scene leaves"). A widget can leave the same, a timer its `dispose()` doesn't
  stop; the check sees it on a slide without a scene, as it looks for a scene's, but its
  message blames a scene. Step 18's second part makes the check say a widget may have left it,
  with a test course lecture that fails it.
- **A parameter that is a choice or a list.** A description's parameters are `text`, `number`,
  `range` and `channel`. A widget that wants one of a few words (robotics' `profile`) or a list
  takes `text` and reads it itself, and a slide's mistake in it shows on the page, not in the
  build. Robotics' six would need both to move onto descriptions; that is for when a course's
  widget needs them.

## Checks

- Unit tests: the folder rules, the replacement and its warning, the refusals worded for a
  widget, through a real build too, and through a link from elsewhere in the course into
  `lysark/widgets/` (`vite-plugin-scenes.test.ts`, "a course's own widgets"; the link to a file
  itself only where one can be made, so not on Windows without developer mode); the deck
  importing a course's builder from the course's folder (`vite-plugin-lecture.test.ts`); the
  compiler taking a course's description in place of an engine's or a module's check
  (`src/compiler/widget-checkers.test.ts`), and a parameter named as every object's members are,
  `constructor` say (`src/compiler/widget-descriptions.test.ts`); the page's builders
  (`src/overlay/widgets.test.ts`); widgets that fail each way, with the frame loop saying each
  (`src/overlay/overlay.test.ts`, `src/engine/frame-loop.test.ts`).
- Engine CI builds the test course with the engine installed as a course installs it:
  `check-test-course` shows the gauge's slide and checks its label, value, bar and colour, the
  print theme's colour in the PDF's page too, and that the panel's build carries the gauge;
  `lysark check` runs the lecture with it; and `lysark typecheck` checks `gauge.ts`.
  `check-editor` names the widget that throws in every frame of a slide in the panel's banner.
