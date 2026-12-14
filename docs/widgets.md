# Widgets

A slide's widgets are the controls and plots under the text, listed under `widgets:` in the
slide's front matter. Each has a `type`. The engine has `slider` and `plot`. Robotics adds
`curve`, `path`, `toggle`, `transport`, `compare` and `jointgraph` (docs/robotics.md). A course
adds its own in `lysark/widgets/`, described as plot is, and one with the type of the engine's
takes its place ([course-widgets.md](course-widgets.md)).

A widget type has two halves:

- a **check**, which the compiler runs on each widget of that type in the slides. It reads what
  the slide wrote, refuses what doesn't fit, fills in defaults, and gives the spec the compiled
  slide carries.
- a **builder**, which the page runs when the slide is shown. It turns the spec into the widget
  on the page (`src/overlay/widgets.ts`, [features.md](features.md)).

There are two ways to write the check.

## A description: plot

Most widgets show a channel of the scene with a few settings, and their check is the same work
every time. Such a widget can be described instead of checked by code. A `.yaml` file beside the
builder says what a slide may write. Plot is described this way in
`src/overlay/widgets/plot.yaml`, beside its builder `plot.ts`:

```yaml
params:
  bind: { type: channel, fields: [measured, setpoint, error], required: true }
  label: { type: text }
  range: { type: range }
  window: { type: number, above: 0, default: 6, unit: seconds }
```

The file's name is the type slides write (`type: plot`). Each parameter has a type:

- `text`: a string.
- `number`: a number. It may have `above` or `atLeast`, a `unit` the messages name, and a
  `default`.
- `range`: `[min, max]`.
- `channel`: the name of a channel of the scene. A field may follow it (`joint2.error`) if the
  description lists the field in `fields`. From engine v2.21.0 the name before the field must
  be one of the slide's scene's channels, as its description lists them (docs/scene-files.md,
  "Channel names are checked too"); the check is the compiler's, after the parameters' own.

`required: true` means a slide must give the parameter. Otherwise a slide may leave it out, and
then it takes its `default` if it has one.

The compiler makes the check from the description (`src/compiler/widget-descriptions.ts`,
`describedChecker`). A widget with a key that isn't a parameter, or with a value of the wrong
type, is an error that names the slide, the widget and the parameter, for example "slide 3 plot
window must be a positive number of seconds". The compiled widget carries its type, then each
parameter the slide gave or that has a default, in the description's order. For plot that is
exactly what its check written as code gave before, so the student files are unchanged. The
checks are the same too but for one: `label` must be text, where the old check let any value
through (`label: 2024` compiled to the number); no lecture had one.

A mistake in a description itself is an error with the file and the line:
"src/overlay/widgets/plot.yaml, line 6: the parameter 'window' has no type 'numbr'. Did you
mean 'number'?"

## Code: slider and robotics' six

A check written as code is a `WidgetChecker` (`src/compiler/widget-checkers.ts`): the type and
a function from what the slide wrote to the spec. The function also gets `channel(name, key)`,
which checks a channel the widget names under its `key` against the slide's scene (the slider
checks its `bind:` so). The slider's is code because its `pid` is a
mapping of gains, which the slide engine applies to the channel. Robotics' six are code in its
compile half (`src/robotics/compile.ts`), because their parameters include a choice of a few
words (a profile's name) and lists (which curves to draw), which a description can't say yet
([course-widgets.md](course-widgets.md#not-yet)). The keys each takes are listed in
[slides.md](slides.md#widget-types).

Each of robotics' six takes a `label`. The three plots, `curve`, `compare` and `jointgraph`,
show it as their title, in place of the one they make in the course's language
([course-files.md](course-files.md)); `compare`'s own title names the quantity its tabs show.
`path` names its slider with it, and `toggle` and `transport` show it as a caption above.
Until 2026-12-03 `compare`'s check carried its `label` and its builder dropped it, so a
comparison showed its own title, never the slide's.

The label must be text, as a plot's is: "slides: slide 4 curve label must be text". A number is
quoted (`label: "2024"`). Until engine v2.22.0 the six took whatever was written, and a list or
a mapping showed "[object Object]" on the slide with nothing to say why (the author's yes,
2026-12-03). No lecture had such a label.

The compiler takes the checks in this order: the slider's, then the engine's described
widgets', then the course's ([course-widgets.md](course-widgets.md)), then the modules'; a type
the course has is dropped from the engine's and the modules'. An unknown type's error lists them in that order: "unknown widget type 'gauge'
on slide 1 (supports: slider, plot, curve, path, toggle, transport, compare, jointgraph)". A
type there twice is an error.

## Where the descriptions are read

The compiler never reads files, so it is given the descriptions:

- in the build, `vite-plugin-scenes.ts` reads every `.yaml` in `src/overlay/widgets/`, and in
  the course's `lysark/widgets/` (a course's in the place of the engine's of its type,
  [course-widgets.md](course-widgets.md)), and gives them to the compiler, as it does for the
  scenes' descriptions;
- the editor runtime and the tests compile in the browser. They get the descriptions from
  `virtual:lysark-widget-descriptions` (`src/editor/runtime.ts`, `src/test-setup.ts`).

## What a lecture file carries

A lecture's file carries the builder of a described widget only if one of its slides has that
widget. The deck generator (`vite-plugin-lecture.ts`) imports `plot.ts` for a lecture with a
plot and gives it to the deck as `widgets: { plot }`, and a course's widget's builder from the
course's folder. `src/main.ts` adds the deck's builders after the slider's and the modules', so
a course's takes the place of the one before it of its type. The editor runtime can show any lecture, so it gets
every builder from `virtual:lysark-widgets`.

If a slide has a type that nothing builds, the console says "this lecture file has nothing that
builds it", and `lysark check` fails on that.

## Checks

- Unit tests: the reader and the checker it makes (`src/compiler/widget-descriptions.test.ts`),
  plot's messages through the compiler (`src/compiler/compile-slides.test.ts`), the order and the
  unknown type's message (`src/compiler/widget-checkers.test.ts`), the deck carrying `plot.ts`
  only for a lecture with a plot (`vite-plugin-lecture.test.ts`), and `compare`'s title, with a
  `label` and without (`src/robotics/trajectory/widgets.test.ts`).
- The compiled slides of the demo, the test course's lectures and Baneplanlegging are the same
  JSON as before plot was described. The demo's three plots run in `lysark check` and
  `check-editor`.
