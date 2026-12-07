# A course's own widgets

Step 18 of [lysark-v2.md](lysark-v2.md), built 2026-12-04: a course can have widgets of its
own, beside the engine's, and its slides list them under `widgets:` as they list a plot. A
widget is the course's code, run on the page when its slide is shown, and a description of what
slides may write in it, which the build checks slides against. It follows a course's own scenes
([course-scenes.md](course-scenes.md)) in where it is, the rules the build holds it to and the
files it may bring, and `lysark check` says what a widget leaves behind when its slide goes, as
it says a scene's (below, "What a widget leaves"; the step's second part). Course scripts, step
18's other half, came with engine v2.29.0 ([course-scripts.md](course-scripts.md)).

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

In the PDF, `onFrame` runs only while the slide's motion steps, from its first step until it
rests, and `t` is the PDF's own clock ([pdf-clock.md](pdf-clock.md)); the page shows what the
widget drew last. One that draws from its channel, as the gauge does, shows where the motion came
to rest, the same in every export. One that times itself (its own `requestAnimationFrame`, as the
clock below does) shows wherever it is when the picture is taken.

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

`lysark pdf` stops on the first widget error, as it stops on a scene that fails, naming the
widget's slide and writing no PDF: "slide 4: the widget 'gauge' failed as it was built: …". A
widget that fails as it is built or in a frame would be on its page missing, or stopped as it
was; one that fails as it is put away may leave what it didn't stop running on the pages after.
The deck keeps that first error, with the widget's slide (the overlay's `failure`,
src/overlay/overlay.ts), and the export asks for it after each slide's picture, so an error up
to the picture is found on every slide, the last one too. A widget that fails as it is put away
is its slide's: the export stops after the next page's picture, naming the slide before. `lysark
site` runs `lysark check` first, which fails such a lecture already.

A widget whose code throws as it is imported, a statement outside its builder that fails, is
different, as a scene's is ([course-scenes.md](course-scenes.md), "Writing one"). The VS Code
panel has every widget of the course, so it stops the panel for every lecture until it is fixed.
In the lecture files it stops only those of lectures with that widget, which `lysark check`
fails.

## What a widget leaves

The engine puts a widget away by calling its `dispose()` and taking its slide's text off the page,
its element with it; what the widget's own code started, or put anywhere else, stays. And a
widget is built again each time its slide is shown, where a scene is built once and put away and
back ([course-scenes.md](course-scenes.md), "What else a scene leaves"): an interval its
`dispose()` doesn't stop is one more each time. So a widget stops what it starts, and takes away
what it puts outside its element, in its `dispose()`. A clock that counts in an interval, turns
its hand in a frame loop of its own, listens for keys on the window and puts a tip in the page's
body (test/failing-course/lysark/widgets/clock.ts has the whole of it):

```ts
const counting = setInterval(count, 1000)
let frame = requestAnimationFrame(turn)          // turn() asks for the next frame itself
window.addEventListener('keydown', hold)
window.addEventListener('keyup', hold)
const tip = document.body.appendChild(document.createElement('div'))
return {
  el,
  dispose() {
    clearInterval(counting)
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', hold)
    window.removeEventListener('keyup', hold)
    tip.remove()
  },
}
```

Motion a widget draws in its `onFrame` needs none of that: the engine stops calling it as the
slide goes.

`lysark check` looks for what a widget leaves where it looks for a scene's, on the lecture's last
slide without a scene, once every slide has been shown, forward and back, and put away. What a
widget's code was seen to start or put there is said on a line of the widget's own, after the
scenes' lines, which fails the lecture:

```
Left behind by the widget 'ticker': 2 intervals (setInterval), 2 timeouts waiting to run
(setTimeout), 140 frame callbacks in 1 s, 56 timer callbacks in 1 s; 5 listeners: window keydown,
document visibilitychange, window keydown, document visibilitychange, window onresize; 2 elements:
div.ticker-tip in body, div.ticker-tip in body — a widget stops what it starts, and takes away
what it puts outside its element, in its dispose(), …
```

Two of each, as the ticker's slide was shown twice; the handler set as the window's property is
one, the second build's in the first's place. A widget's code is its builder, its `onFrame` and
its `dispose()` as they run, and the timers and frame callbacks they set, and what those set in
turn. What starts then is the widget's, a timer, a frame callback, a listener on the window or the
document, and so is what is put on the page then, the first time it is there: an element in the
head, the body or the stage, a handler set as a property, an object in the 3D world. What a
widget's code only puts back, a scene's handler it had set its own in place of, stays whose it
was. The check reads a widget's `onFrame` and `dispose()` from what its builder gave each time,
as the engine does, so one it gives or takes away after it is built counts as the engine sees it.
The engine's frame loop, when a widget's `wake()` starts it, counts as the widget's in its first
frame, so a widget left behind that wakes the engine shows it; what runs in the engine's frames,
the scene's code too, isn't the widget's. The engine's own widgets are watched the same way, and
leave nothing on the demo or the test course's lectures.

The check can't tie to a widget what its code starts from anywhere else, where it doesn't follow
it: a listener of the widget's when its event comes (a click on its button, a key), an observer's
callback (a `ResizeObserver`'s), a promise's (`.then`, or after an `await`), and the like. That is
said on the scenes' lines, which, in a lecture with a widget, end "if no scene did, a widget did,
from code the check couldn't tie to it" ("a widget or a script", in one with a course's script
too, [course-scripts.md](course-scripts.md), "What a script leaves"); a failing GPU line ends so
too, as GPU memory isn't tied to anyone's code. What a widget's file does as it loads, outside its
builder, is as a scene file's top level: it runs before the first slide, so it is in the page the
check compares with, and only what keeps running in the second the check watches is said, on the
scenes' line. That, and what the check can't see at all, from a scene or a widget (an observer, a
listener on an element, and the rest), is in course-scenes.md, "What the check can't see".

Two of the widgets of engine CI's test course for failures are for this. `ticker` leaves
intervals, frame loops, timeouts that set themselves again, listeners on the window and the
document, a handler and elements behind, the document's listener from its `onFrame` (the lecture
`left-by-widget`).
`clock` puts away what it starts: it is on the slides of `left-nothing`, which the check passes,
and of `left-on-page`, whose scene leaves what it starts and whose verdict names nothing of the
clock's, and ends saying a widget or a script may have left it (the slide has a script too), where
`left-running`'s, without either, doesn't. `scripts/check-left-behind.mjs` requires each line. First, in a page of its own with a
stand-in for the deck, it requires what no lecture shows: the engine's frames a widget's
`wake()` starts, a `dispose()` given and an `onFrame` taken away after the build, a scene's
handler a `dispose()` puts back, and an object put in the 3D world; and the lines' wording
(`whatWasLeft`, scripts/check-offline.mjs) in each case, the scenes' two lines with a widget on
the lecture and without. Tried: with any one of the check's rules left out (twelve of them, the
hook on the overlay and each line's ending among them), the script fails.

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
- `check-failed-widget` (engine CI) builds the failing test course's lecture `failed-widget`,
  whose widget `faulty` throws as its slide goes, in a frame, or as it is built, as each slide
  says. It requires each slide shown and the deck going on, each error said once, the deck
  keeping the first with its widget's slide, and `lysark pdf` stopping on it, naming that slide
  (the one before for a widget put away) and writing no PDF. Its lecture `failed-widget-last` has
  a widget that fails in each frame of the last slide, on which the export stops too, asking
  after that slide's picture; and `lysark pdf` makes the PDF of `left-nothing`, whose widget
  doesn't fail. The deck keeping the first error, each way, is a unit test too
  (`src/overlay/overlay.test.ts`).
- `check-left-behind` (engine CI) builds the failing test course's lectures with `ticker` and
  `clock` (`left-by-widget`, `left-on-page`, `left-nothing`) and requires `lysark check` to say
  what `ticker` leaves as its, and nothing of `clock`'s, with the rules of whose code runs tried
  in a page of its own (above, "What a widget leaves"). The
  failing course's widgets are type-checked against `lysark/api` with its scenes
  (`scripts/api-types.test.mjs`).
