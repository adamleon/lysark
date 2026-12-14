# slides.md: the reference

Everything a lecture's `slides.md` can hold: how the file is cut into slides, what the text can
have, every setting a slide can give, the widget types, and the engine's scenes. This lists; how
each part works is in the doc it links to. A test, `slides-doc.test.ts`, holds its tables to the
engine's code (every key and which are required, the defaults the compiler fills in, the widget
types, layouts, profiles, scenes, channels, limits, anchors, and the file extensions), compiles every example here, and checks what it says the build stops at or lets
through, so it is true of the engine it came with. Step 19 of [lysark-v2.md](lysark-v2.md#6-work-order), its fourth change (2026-12-14).

A lecture is a folder in the course's `lectures/`, with its `slides.md` and the files it uses:
images, video and audio, and its scene files ([scene-files.md](scene-files.md)). The engine's
demo, [lectures/demo/slides.md](../lectures/demo/slides.md), is a whole lecture that uses most of
what is here.

## The file

```markdown
---
---
# Control of a robot arm

Lecture 3

---
scene: arm
camera: { lookAt: end_effector, distance: 0.8 }
joints: { joint2: -0.6 }
---
## Reaching the target

The end effector converges under PID control.

<!-- pause -->
$$\tau = K_p e + K_i \int e\,dt + K_d \dot e$$

---
layout: center
---
## Questions?
```

- Each slide starts with a `---` line, then its settings in YAML, then another `---` line, then
  its text in Markdown, which runs to the next slide's `---` line. A slide without settings still
  has both lines, as the first one above does.
- A `---` line has nothing else on it but spaces after. In the text, one inside a code block
  (```` ``` ```` or `~~~`) doesn't count; anywhere else it starts the next slide, so a
  horizontal rule in the text is `***`.
- Here, any line that starts with ```` ``` ```` or `~~~`, after any spaces, opens or closes a
  code block, so a code block that shows such a line (an example of a code block) is cut by it.
  Between two lines it shows, a `---` starts a slide, a `#` line is the title if no heading
  comes before it, and a pause starts a step. If it shows an odd number, the slides after
  it are run into its slide without a word, until a `---` with an even number of such lines
  before it in all, often the end of the file.
- Before the first slide's `---` there can only be blank lines.
- The settings are a YAML mapping, one key per setting ([below](#a-slides-settings)). Comments
  (`#`) are fine. YAML's `&name` and `*name` work only within one slide's settings, and `<<:`
  doesn't merge.
- A slide's title is its first line that starts with `#` to `######` and a space, outside code
  blocks, with `*`, `_`, `` ` `` and `$` taken out, and a `#` at its end too (`## C#` is
  titled C); a slide without one goes by its `id`. An
  indented heading, or one underlined with `===`, shows but isn't the title. The overview (O)
  lists the slides by it.
- The lecture's title is the first `# ` line in the file outside the settings and code blocks,
  with `*`, `_`, `` ` `` and `$` taken out: the browser tab's title and the site's list of
  lectures. Without one it is the folder's name.
- Slide 3 is `#3` in the address, counted from 1: `lecture.html#3` opens it, and
  `[the setup](#3)` in the text links to it ([links.md](links.md)).

## The text

The text is Markdown (CommonMark, read by markdown-it), with HTML allowed.

- **Headings:** a `##` is the slide's title, in the band at the top on the `panel`, `graph` and
  `split` layouts; `center` keeps it in the text. Every `##` outside a column goes to the band,
  so a slide has one, and `###` below it; a `##` inside a column stays in its column.
- **Reveal steps:** a `<!-- pause -->` line starts the next step, which → shows. **Columns:** a
  `<!-- column -->` line starts the next column; the text before the first one spans the slide
  ([layouts.md](layouts.md)). Each is a line of its own, from its first character, in lower
  case, outside code blocks. Each step and each piece of a column is read as Markdown on its own,
  so a reference link (`[docs][d]`) needs its `[d]: …` line in the same step, and on a slide
  with columns in the same column.
- **Math:** `$…$` in a line, `$$…$$` as a block (it may span lines), by KaTeX when the lecture is
  built. `\$` is a dollar sign. A `$` stays as written in `` `code` `` on one line, and in a
  ```` ``` ```` or `~~~` code block whose two fences each start their line and are the same; in
  any other code block (indented, in a list, one left open), write `\$`. A mistake in the TeX shows in red on the slide; it doesn't stop the
  build. Not in a link's address: `[x]($a$)` spoils the link.
- **Images:** `![what it shows](images/arm.svg)`, or `<img src="images/arm.png" width="300">`.
  The path is from the lecture's folder, inside it or in the course's `assets/`
  (`../../assets/kuka.png`), with `/`, and its capital letters as the file's. The build copies
  each image into the lecture file ([step-2-images-print.md](step-2-images-print.md)).

  | Image file | Type |
  | --- | --- |
  | `.png` | PNG |
  | `.jpg` | JPEG |
  | `.jpeg` | JPEG |
  | `.gif` | GIF |
  | `.svg` | SVG |
  | `.webp` | WebP |
  | `.avif` | AVIF |

- **Video and audio:** `<video src="videos/cell.mp4" controls></video>`,
  `<audio src="audio/intro.m4a" controls></audio>`, or a Markdown image of the file,
  `![The robot cell](videos/cell.mp4)`, which is a video with controls (an `.m4a` this way is
  audio). Built into the lecture file, up to `media-limit` megabytes a lecture, 100 unless the
  course's `lysark/course.yaml` says ([media.md](media.md)).

  | Media file | As |
  | --- | --- |
  | `.mp4` | video (H.264 with AAC), or audio (AAC) |
  | `.webm` | video (VP9 or VP8 with Opus), or audio (Opus) |
  | `.m4a` | audio (AAC) |

- **Links:** `[the course page](https://example.org)` opens in a new tab;
  `[back to the setup](#3)` goes to slide 3. A linked image of a YouTube video is a thumbnail
  with a play mark ([links.md](links.md)).
- **HTML:** only links, video and audio, and the widgets take clicks; the rest of the text lets
  them through to the 3D view, so a `<button>` or a `<details>` in the text can't be clicked.
  `<source>`, `<track>`, `<iframe>`, `<embed>`, `<object>`, an SVG `<image>`, a CSS `url()`
  in a tag (a `style=`, an SVG `fill=`) unless it is a `data:` one or an SVG `#id`, and `srcset`
  stop the build: the lecture file must work offline. A `style=` can use the
  theme's colours, `var(--accent)` ([course-files.md](course-files.md)).

## A slide's settings

| Slide key | Needs a scene | Carries on | What it is |
| --- | --- | --- | --- |
| `id` | no | no | the slide's name: [id](#id) |
| `scene` | no | no | the 3D scene behind the slide: [scene](#scene) |
| `layout` | no | no | where the text goes: [layout](#layout) |
| `joints` | yes | yes | where the joints go: [joints](#joints) |
| `camera` | yes | yes | where the camera goes: [camera](#camera) |
| `widgets` | yes | no | controls and plots under the text: [widgets](#widgets) |
| `anchored` | yes | no | labels on points of the scene: [anchored](#anchored) |
| `idle` | yes | no | joints that sway by themselves: [idle](#idle) |
| `script` | yes | no | a course's script the slide runs: [script](#script) |
| `trajectory` | yes | no | a path the robot follows: [trajectory](#trajectory) |

- **Needs a scene:** a slide without `scene:` can't have it, with one exception: `widgets: []`.
- **Carries on:** the slides after it in the same run of the scene keep it, until one sets it
  again ([scene](#scene) says what a run is). Every other setting is the slide's own.
- A key not in the table stops the build at its line, with the closest key. `look:` and
  `render:` say where they belong: in the slide's scene file
  ([looks.md](looks.md), [render-settings.md](render-settings.md)).

### id

```yaml
id: reaching
```

A name for the slide, as text: the editor and the build's messages use it, and a slide without a
heading is called by it. Without one, a slide is `slide-<n>`, its number. Two slides can't have
the same `id`, a written one and a `slide-<n>` either.

### scene

```yaml
scene: arm
```

- The name of a scene: one of the [engine's](#the-engines-scenes), a course's own in its
  `lysark/scenes/` ([course-scenes.md](course-scenes.md)), or one of the lecture's scene files,
  `scenes/<name>.yaml` beside `slides.md`, which builds on one of those
  ([scene-files.md](scene-files.md)). A lecture's scene file comes before a scene of the same
  name. Capital letters count: `Arm` stops the build, which lists the scenes there are.
- A slide without `scene:` has no scene: its text is on the page's background.
- **A run:** slides one after another with the same scene, or with scene files on the same base,
  are one run of it. The scene stays, and `joints:` and `camera:` carry on. A slide without a
  scene ends the run; the scene can come back after it, as a new run from its defaults. A scene
  can't come back after another scene has run, which stops the build at the slide that tries.

### layout

```yaml
layout: center
```

| `layout:` value | What it does |
| --- | --- |
| `panel` | the default: the text top left, over the scene |
| `center` | the text in the middle: a title, or a theory slide |
| `graph` | the text and a large plot on the left, the scene to the right, framed by the slide's camera |
| `split` | the text in the left half, and the 3D view moved to the middle of the right half |

[layouts.md](layouts.md) has more. A slide with no `layout:` is `panel`; it doesn't carry on.

### joints

```yaml
scene: arm
joints:
  joint1: 0.4
  joint2: -0.6
```

- Each key is a channel of the scene ([below](#the-engines-scenes)), with a number in the joint's
  own unit: radians in the engine's scenes, where every joint turns, and metres for a joint that
  slides, as a course's scene may have.
- The joints move there under their PID control, from wherever they are.
- `joints: <pose>` names a pose in the lecture's scene file for the slide's scene
  ([scene-files.md](scene-files.md#using-a-pose-in-a-slide)).
- Carries on: each slide's joints go over those before it in the run. A joint no slide of the run
  has set is where the scene starts it.
- A number isn't checked against the joint's limits (a pose is): the joint stops at its limit.

### camera

```yaml
scene: arm
camera:
  lookAt: end_effector
  distance: 0.8
  spring: { omega: 6, zeta: 1 }
```

| `camera:` key | Value |
| --- | --- |
| `lookAt` | the point the camera looks at: `[x, y, z]` in metres, y up; or the name of an anchor of the scene, or of an object in its scene file, which the camera follows on its way there |
| `offset` | where the camera is: `[x, y, z]` from that point |
| `distance` | how far the camera is from that point, looking from where it was; more than 0. Not with `offset` |
| `spring` | how the camera flies there: `{ omega, zeta }` |

| `spring:` key | Value |
| --- | --- |
| `omega` | how fast: the spring's natural frequency in rad/s, more than 0. Without a spring, 4 |
| `zeta` | how damped: 1 arrives without overshooting, less overshoots; more than 0. Without a spring, 1 |

- `camera: <view>` names a view in the lecture's scene file: the whole camera, in place of the
  one carried on ([scene-files.md](scene-files.md#using-a-view-in-a-slide)).
- Carries on: a block changes only the keys it has, over the camera before it in the run, the
  spring's too; a new `offset` drops a carried `distance`, and the other way round. A run starts
  from the scene's own view.
- In a run the camera flies to its new place; where the scene changes it cuts there.
- A camera that looks at an anchor follows it as it flies there, until it comes to rest on it;
  if the anchor keeps moving (`idle:`, a playing trajectory, a script), it follows for 2 s and
  then stays. After that it doesn't follow: a slider that moves the robot later moves the anchor
  out of the middle of the view ([features.md](features.md#a-feature)).

### widgets

```yaml
scene: pendulum
widgets:
  - type: slider
    bind: swing
  - type: plot
    bind: swing.error
```

A list of widgets, shown under the slide's text in the order written. Each has a `type`, and the
keys of that type: [Widget types](#widget-types).

### anchored

```yaml
scene: arm
anchored:
  - anchor: end_effector
    offset: [24, -12]
    content: "$x_e$"
  - anchor: base
    vector: { joints: [joint1, joint2, joint3] }
```

| `anchored:` key | Value |
| --- | --- |
| `anchor` | where the label is: an anchor of the scene, or an object in its scene file. Required |
| `offset` | `[dx, dy]` in pixels from the anchor, y down. Without it, `[0, 0]` |
| `content` | the label: Markdown and math, on one line |
| `vector` | in place of `content`: the live values of channels, as a column vector |

| `vector:` key | Value |
| --- | --- |
| `symbol` | the name before it, in TeX. Without it, `q` |
| `joints` | the channels, in order. Required |
| `digits` | how many decimals. Without it, 2 |

Each label has `content` or `vector`, not both. A label shows once the view is still: once the
camera and the joints have come to rest, or, where `idle:`, a playing trajectory or a script keeps
joints moving, once the camera has arrived ([features.md](features.md#still)). It can't have video or audio, and a link in it can't be clicked.

### idle

```yaml
scene: pendulum
idle:
  swing: { amp: 0.3, freq: 0.5 }
```

Each key under `idle:` is a channel of the scene, and has these:

| `idle:` key | Value |
| --- | --- |
| `amp` | how far it sways each way, in the channel's unit; 0 or more. Required |
| `freq` | how often, in Hz; more than 0. Required |
| `phase` | where in its sway it starts, in radians. Without it, 0 |
| `center` | the middle of the sway. Without it, where the slide's joints put the channel |

The channel's setpoint is center + amp · sin(2π · freq · t + phase), with t from when the slide
is shown, and the joint follows under PID. In the PDF it holds still at the middle
([features.md](features.md#in-the-pdf)).

### script

```yaml
scene: cart
script: { name: sway, amplitude: 0.3 }
```

A course's script, from its `lysark/scripts/`, with settings its description lists
([course-scripts.md](course-scripts.md#on-a-slide)): `script: sway`, or a mapping with `name`
and settings. The joints the script drives can't be set in the slide's `joints:`. The example is
the engine's test course's, whose `sway` drives the `cart` scene's `x`.

### trajectory

```yaml
scene: agilus
trajectory:
  from: { joint_1: -1.2, joint_2: -1.0 }
  to: { joint_1: 1.2, joint_2: -0.6 }
  profile: quintic
  duration: 2
```

| `trajectory:` key | Value |
| --- | --- |
| `from` | where it starts: joints with numbers, as in `joints:`, or a pose's name. Required |
| `to` | where it ends: the same joints. Required |
| `control` | what moves the robot along it: `auto`, back and forth by itself; `time`, the `transport` widget; or `slider`, the `path` widget. Without it, `auto` |
| `profile` | how it moves in time: a [profile](#profiles). Required, but for `control: slider` |
| `duration` | seconds from one end to the other; more than 0. Required, but for `control: slider` |
| `dwell` | seconds it waits at each end; 0 or more. Without it, 0.5 |
| `compare` | a second profile, which a second robot follows at the same time: only `agilus-duo` has one |
| `space` | `joint`, straight in the joints (the default); or `task`, the tool in a straight line |
| `trace` | the lines it draws in the scene: a list of `joint` (the tool's path when the joints go straight) and `task` (the straight line). Without it, none |

As the slide is shown, the robot first moves to `from`. In the PDF it is at `to`, but for
`control: slider` ([features.md](features.md#in-the-pdf)). `space: task` and `trace` need a
scene that can solve for its joints: `arm` and `agilus`.

## Widget types

| Widget type | What it is | Needs |
| --- | --- | --- |
| `slider` | sets a channel's setpoint | a channel |
| `plot` | a channel's value as it moves | a channel |
| `curve` | a profile's position, speed and acceleration over time | |
| `path` | a slider that moves the robot along its trajectory | `control: slider` |
| `toggle` | a button that swaps which of the two robots is solid | `agilus-duo` |
| `transport` | runs, pauses and scrubs the trajectory | `control: time` |
| `compare` | two profiles' curves, one quantity at a time | |
| `jointgraph` | the joints' values along the trajectory's path | a `trajectory:` |

The titles a widget makes itself are in the course's language (`language:` in
`lysark/course.yaml`, [course-files.md](course-files.md)); a `label` takes their place. A course
can add its own types, and take the place of one of these ([course-widgets.md](course-widgets.md)).

```yaml
scene: agilus-duo
trajectory:
  from: { joint_1: -1.2 }
  to: { joint_1: 1.2 }
  control: time
  profile: cubic
  compare: trapezoidal
  duration: 2
widgets:
  - type: transport
  - type: toggle
    labels: [cubic, trapezoidal]
  - type: compare
    profiles: [cubic, trapezoidal]
    labels: [cubic, trapezoidal]
    quantities: [v, a]
```

### slider

| `slider` key | Value |
| --- | --- |
| `type` | `slider` |
| `bind` | the channel it sets, by name. Required |
| `label` | its name on the slide. Without it, the channel's |
| `range` | `[min, max]`. Without it, the channel's limits |
| `pid` | the channel's gains on this slide: `{ kp, ki, kd }` |

| `pid:` key | Value |
| --- | --- |
| `kp` | the proportional gain; 0 or more |
| `ki` | the integral gain; 0 or more |
| `kd` | the derivative gain; 0 or more |

A gain the slide leaves out is the scene's. The next slide with a scene starts from the scene's
gains again.

### plot

| `plot` key | Value |
| --- | --- |
| `type` | `plot` |
| `bind` | the channel, and what of it: `swing` or `swing.measured` its value, `swing.setpoint` its setpoint, `swing.error` the setpoint less the value. Required |
| `label` | its title. Without it, the `bind` |
| `range` | `[min, max]` of the value axis. Without it, the axis fits the values |
| `window` | the seconds it shows; more than 0. Without it, 6 |

### curve

| `curve` key | Value |
| --- | --- |
| `type` | `curve` |
| `profile` | the [profile](#profiles). Required |
| `show` | which curves: a list of `s` (position), `v` (speed) and `a` (acceleration). Without it, all three |
| `label` | its title. Without it, "Time scaling – " and the profile |

Its marker is at the trajectory's time.

### path

| `path` key | Value |
| --- | --- |
| `type` | `path` |
| `label` | the slider's name. Without it, `s` |

### toggle

| `toggle` key | Value |
| --- | --- |
| `type` | `toggle` |
| `labels` | the two robots' names, which the button shows. Required |
| `label` | a caption above it |

### transport

| `transport` key | Value |
| --- | --- |
| `type` | `transport` |
| `label` | a caption above it |

### compare

| `compare` key | Value |
| --- | --- |
| `type` | `compare` |
| `profiles` | the two [profiles](#profiles). Required |
| `labels` | their names in the legend. Required |
| `quantities` | its tabs: a list of `s`, `v` and `a`. Without it, all three |
| `label` | its title. Without it, the quantity it shows, "vs. time" |

### jointgraph

| `jointgraph` key | Value |
| --- | --- |
| `type` | `jointgraph` |
| `label` | its title. Without it, "Joint values q(s)" |

## Profiles

How a trajectory moves in time, from rest at one end to rest at the other:

| Profile | How it moves |
| --- | --- |
| `cubic` | a cubic polynomial: smooth speed, the acceleration jumps at the ends |
| `quintic` | a quintic polynomial: smooth acceleration too |
| `trapezoidal` | speeds up at a constant rate, holds its speed, slows down at the same rate |
| `scurve` | as trapezoidal, with the acceleration ramped up and down too |

## The engine's scenes

| Scene | What it is | Anchors | Objects hang on | Solves for its joints |
| --- | --- | --- | --- | --- |
| `agilus` | a KUKA KR6 R900 (Agilus), six joints | `base`, `tool0` | `base`, `tool0` | yes |
| `agilus-duo` | two of them, the second drawn see-through, for comparing two profiles | `base`, `tool0` | none | no |
| `arm` | an arm with three joints | `base`, `end_effector` | `base`, `end_effector` | yes |
| `pendulum` | a pendulum on a stand, lightly damped | `pivot`, `bob` | `pivot`, `bob` | no |

- **Anchors** are the points a slide can look at (`lookAt:`) and label (`anchored:`) by name:
  a robot's `base` and its tool (`tool0` on `agilus`, `end_effector` on `arm`), and on
  `pendulum` its `pivot` and `bob`, the weight. On `agilus-duo` they are the first robot's.
- **Objects hang on**: the anchors an object in a scene file can hang on with `parent:`
  ([scene-files.md](scene-files.md#objects)).
- **Solves for its joints**: the scene can move its tool in a straight line, so a trajectory can
  have `space: task` and `trace:`, and the editor's tool drag works.

Each scene's channels, in order, and their limits. The joints are the ones a pose sets, and a
pose written as a list sets them in this order. All are in radians.

| `agilus` channel | Limits |
| --- | --- |
| `joint_1` | -2.967 to 2.967 |
| `joint_2` | -3.316 to 0.785 |
| `joint_3` | -2.094 to 2.723 |
| `joint_4` | -3.229 to 3.229 |
| `joint_5` | -2.094 to 2.094 |
| `joint_6` | -6.109 to 6.109 |

| `agilus-duo` channel | Limits |
| --- | --- |
| `joint_1` | -2.967 to 2.967 |
| `joint_2` | -3.316 to 0.785 |
| `joint_3` | -2.094 to 2.723 |
| `joint_4` | -3.229 to 3.229 |
| `joint_5` | -2.094 to 2.094 |
| `joint_6` | -6.109 to 6.109 |
| `ghost_joint_1` | the second robot's `joint_1`, not a joint a pose sets |
| `ghost_joint_2` | the second robot's `joint_2`, not a joint a pose sets |
| `ghost_joint_3` | the second robot's `joint_3`, not a joint a pose sets |
| `ghost_joint_4` | the second robot's `joint_4`, not a joint a pose sets |
| `ghost_joint_5` | the second robot's `joint_5`, not a joint a pose sets |
| `ghost_joint_6` | the second robot's `joint_6`, not a joint a pose sets |

| `arm` channel | Limits |
| --- | --- |
| `joint1` | -3.142 to 3.142 |
| `joint2` | -1.9 to 1.9 |
| `joint3` | -2.4 to 2.4 |

| `pendulum` channel | Limits |
| --- | --- |
| `swing` | -2.6 to 2.6 |

A course's own scenes are in its `lysark/scenes/`, each with a description of the same kind
([scene-catalogue.md](scene-catalogue.md), [course-scenes.md](course-scenes.md)).

## When the build stops

The build stops at the first mistake it finds, and says what is wrong. A message about a name
(a key, a layout, a scene coming back, a channel, an anchor, a pose or a view, an `id`), or about
a script, names the line in `slides.md`, the slide's number, and what to write instead:

```text
slides.md, line 7: slide 2 has layout: centre, which isn't a layout. Did you mean 'center'? The layouts are: panel, center, graph, split.
```

Most others, about a value or a key inside a setting, name the slide but not the line:

```text
slides: slide 4 camera has unknown key 'lookat'
```

A key written twice gives the YAML reader's own message, whose line 1 is the slide's first
settings line, the one after its `---`. A key with no space after its colon (`scene:arm`) is
text, not a key: at the start of a line the YAML reader or the build refuses it, though neither
says that a space is missing. Indented under a plain value (not quoted, not in `{ }` or `[ ]`),
it is joined to that value: under a text value (`id:`) it builds without a word, and under any
other, that value's own check refuses it. Under a quoted value, or one in `{ }` or `[ ]`, the YAML
reader refuses it. None of them says that a space is missing.

## What the build doesn't check yet

These build without a word, and behave as said:

- A heading inside an HTML comment (`<!--`, `# Draft` and `-->` each on a line of its own) is
  still the slide's title, and the lecture's, though it doesn't show.
- `space: task` or `trace:` on a scene that can't solve for its joints: the robot moves in its
  joints, and no line is drawn.
- A `path` widget without a `control: slider` trajectory, or a `transport` without a
  `control: time` one, doesn't move the robot; a `jointgraph` without a trajectory isn't shown,
  and a `toggle` outside `agilus-duo` does nothing.
- `idle:`, `script:` and `trajectory:` can drive the same joint, and fight over it.
- `scene: ""` builds, and the slide fails as it is shown, which `lysark check` finds.
- A code block that shows a ```` ``` ```` line is cut by it: what it shows can be the slide's
  title, a step or a new slide, and the slides after it can be run into its own
  ([the file](#the-file)).
- HTML that names a file in other ways (`<link href>`, an SVG `<use href>`, `@import` or
  `url()` in a `<style>`, a relative `<a href>`, a `url()` in a tag after a `>` inside quotes)
  builds, and doesn't work offline.
