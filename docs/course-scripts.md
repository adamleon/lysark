# A course's own scripts

Step 18 of [lysark-v2.md](lysark-v2.md), the second half, built 2026-12-07 from the author's six
answers (lysark-v2.md section 8, 2026-12-04): a course can have scripts of its own, and a slide
runs one with `script:`. A script is the course's code, run while its slide is shown: it starts as
the slide is entered, hears each reveal step, works in each frame, and stops as the slide is left.
It moves the robot as the slide teaches, in ways no slide key says: a joint swung to a beat, a
controller switched at a reveal step, a demonstration that answers a slider. Its description, a
`.yaml` beside it, says the joints it drives and the settings a slide may give it, which the
build checks slides against. It follows a course's own widgets
([course-widgets.md](course-widgets.md)) in where it is, the rules the build holds it to and the
files it may bring.

## Where they are

A course's scripts are in its `lysark/scripts/` folder: each is its code, `<name>.ts`, with its
description, `<name>.yaml`, beside it. The file's name is the script's, which slides write in
`script:`. A name is lower-case letters, digits and dashes, starting with a letter:

```
lysark/
  scripts/
    sway.ts        the script
    sway.yaml      the joints it drives, and the settings slides may give it
    shared/        code the scripts share, in a folder of its own
```

The folder holds to a course's scenes' and widgets' rules: each `.ts` directly in it is a script
with its `.yaml` beside it, and each `.yaml` has its `.ts`; code they share goes in a folder
inside it; a `.d.ts` isn't a script. Only a course has scripts (the author's answer 2): a
lecture's folder holds none, and the engine has none of its own, so no script takes another's
place.

The engine's test course has one, `test/course/lysark/scripts/sway.ts`: it keeps the cart where
the slides before put it, and from the slide's second reveal step sways it to and fro. Its slide
is `id: sway` in the `course-files` lecture.

## The description

```yaml
# sway.yaml
drives: [x]
params:
  amplitude: { type: number, default: 0.2, atLeast: 0, unit: m }
  period: { type: number, default: 2, above: 0, unit: seconds }
```

`drives` lists the joints the script moves (answer 4), by name, as the slide's scene names them;
it may be left out for a script that moves none. It may name another of the scene's channels too
(agilus-duo's ghost joints), which no pose sets and the panel has no slider for. `params` are the
settings a slide may give it, written as a widget's parameters are ([widgets.md](widgets.md), "A
description: plot"): each `text`, `number`, `range` or `channel`. With `required: true` a slide
must give it; otherwise a slide may leave it out, and it then has its `default`, or, without one,
isn't in the script's settings at all (an optional field in its settings' type). A setting can't
be called `name`, which is the script's own in `script:`. An empty file is a script that drives nothing and
takes no settings. Anything else in the file is refused, at its line, with a guess for a
misspelling ("'drive' isn't part of a script's description. Did you mean 'drives'?").

## On a slide

```yaml
script: sway                                  # its settings' defaults
script: { name: sway, amplitude: 0.3 }        # some of its own
```

A slide runs one script (answer 1), and only a slide with a scene. The build checks the value
against the script's description, with the line of what is wrong: a name the course has no
script of (with the closest name, or how to make one when the course has none); a setting the
description doesn't have (with the closest); a required one missing; a value of the wrong kind
("slide 3's script 'sway' period must be a positive number of seconds"); a `channel` setting the
slide's scene doesn't have. The compiled slide carries `{ name, ...settings }`, the settings in
the description's order with the defaults filled in; one the slide leaves out that has no default
isn't there.

Each joint in `drives` must be one the slide's scene has, and the slide may not set it itself in
`joints:` (answer 4), as a block or by naming a pose that sets it:

```
slides.md, line 7: slide 3 sets the joint 'x' in joints:, which its script 'sway' drives
(lysark/scripts/sway.yaml). Leave it to the script, or set it on the slide before: the script
starts from the joints the slides before set.
```

What the slides before set is carried over as always, and is the pose the script starts from.
Every pose the panel saves sets every joint, so a script's slide can't name one; name it on the
slide before instead, which the message says too.

## Writing one

A script's default export is a `Script` from `lysark/api`, an object with four calls, each
optional:

```ts
import { channelNamed, type PidChannel, type Script } from 'lysark/api'

interface SwaySettings {
  name: 'sway'
  amplitude: number
  period: number
}

const sway: Script<SwaySettings> = {
  start({ scene, settings, step, steps, printing, now }) { … },
  reveal(step, now) { … },
  frame(now, dt) { … },
  stop() { … },
}
export default sway
```

- **`start(entry)`**: the slide is entered, its scene in place and its joints set. The entry has
  what every engine feature gets (`slide`, `scene`, `boundary`, `now`), with the scene never
  null, and the script's own: `settings`, the slide's `script:` as the build checked it (a copy,
  the script's own for this entry); `step`, the reveal step the slide is entered at, from 0
  (forward 0, backward its last); `steps`, its last step (0 on a slide without a pause); and
  `printing`, whether the page is the PDF (below).
- **`reveal(step, now)`**: the slide's reveal step changed, with → or ← (answer 3). Not while
  the slide is being entered, whose `start` has the step, and never in the PDF.
- **`frame(now, dt)`**: each frame, before the motion is stepped, so a setpoint or a playback it
  sets is what the motion reads this frame. It comes after the engine's own features and the
  modules' (idle's, a trajectory's), so a setpoint a script sets wins over idle's. A joint a
  trajectory plays back follows its playback (`PidChannel.playback`), not any setpoint, so there
  the trajectory wins (below, "Not yet").
- **`stop()`**: the slide is left. Stop what `start` started, and take away what the script put
  on the page or in its scene (below, "What a script leaves"). It is given nothing.

`now` is the frame clock's time in milliseconds, which `start` (as `entry.now`), `reveal` and
`frame` get: time a motion against it, never against `performance.now()`, or the PDF's clock
([pdf-clock.md](pdf-clock.md)) can't hold it. `dt` is the frame's seconds. `reveal` and `frame` go to the script only while its scene is the
one shown: between a navigation and the next slide's entry the scene can already be put away.
`stop()` comes either way.

None of the calls may give back a promise, so none may be `async`: a script works in the frame
it is called in, as the engine's features do. TypeScript doesn't catch it (a call that gives back
a promise fits one that gives back nothing), so the engine does, as a failure (below).

**What the engine puts back.** When the slide is left, the next slide's joints are already set
(the engine sets them before any feature stops), so a `stop()` that puts its joint back home would
move the next slide's robot. The engine therefore keeps the joints' setpoints and gains as they
are before `stop()`, and puts them back after it: whatever `stop()` does to them, the next slide
shows what its own text says. It also ends any playback on the scene's joints
(`PidChannel.playback`, which nothing else clears and a scene keeps when it is put away), so no
joint goes on replaying what the script set, on the slides after or when the scene comes back.

**Moving.** While a script that drives joints runs, its slide counts as moving the robot on
purpose, as idle does: the motion doesn't settle, labels show once the camera has arrived, and a
camera view that follows an anchor stops following it after a while
([features.md](features.md)). That holds for the whole slide, also while the script happens to
rest (until a reveal step, say): the engine reads it from `drives`, not from the script.

## In the PDF

The PDF's page of a slide shows all its reveal steps, so a script there is started at its slide's
last step, with `printing` true, and gets no reveal steps after (answer 5). It holds one still
state: what it does in `start`, or in the frames that follow, must come to rest, as the trajectory
holds its pose. The PDF's clock ([pdf-clock.md](pdf-clock.md)) steps the slide until its motion
has settled, or for 4 s of its own time, and takes the picture then, so every export makes the
same page; the slide doesn't count as moving there. `sway` puts the cart at the end of its sway,
still. A script that runs on its own timers, or reads the wall clock or `Math.random`, is outside
what the clock reaches.

## In the panel

The VS Code panel's joint sliders (J) on a script's slide turn off only the joints it drives,
with a note ("The script 'sway' drives x, so it can't be posed here."); the others stay posable
(answer 4). P never writes a driven joint, nor does Save pose as offer what would set one: a pose
that sets one, or a new pose, which sets every joint; it starts on "Only this slide" there. The
ring at the robot's tool is off on such a slide, as it moves every joint the tool needs. A channel
the script drives that isn't a joint has no slider, so it turns nothing off.

A pose saved on a slide before moves where the script's slide starts, which Save pose as counts
among the slides that change with it. When the script's slide is the one shown, a save that moves
a joint it drives loads the panel afresh, so the script starts again from the new place rather
than go on from the old one. The panel has every script of the course, as it has every widget.

## A script that fails

A script's calls can fail as they run, where no build can see them (answer 6). Then the script is
stopped at once: its `stop()` is called, what the engine puts back after a stop is put back, its
slide stays shown with its text and widgets, and the deck goes on. Nothing more of it is called on
that entry; entering the slide again starts it afresh. The same holds for a call that gives back
a promise, and for a default export that isn't a script, or whose calls aren't functions or are
`async` or generators, which fails before any of it is called. The engine reads the four calls
from the default export once, as the slide is entered, so a call that is a getter that throws
fails the script then, not the slide.

The error is said once, as an uncaught one is, naming the script and when it failed: "the script
'sway' failed in a frame: TypeError: …", "… as it was started", "… at a reveal step", "… as it was
stopped", with the script's own error as its cause. When the `stop()` that follows a failure
throws too, that is added to the one error ("; its stop() threw too: …"). So it is in the
browser's console, `lysark check` fails the lecture on it, and the VS Code panel's banner shows it
on the script's slide; one stopped as the next slide comes in is the slide left's, which the
banner no longer shows (VS Code's status bar still says it), as with a widget. `lysark check`
steps through a script's slide to its last reveal step, back to its first and to its last again,
then leaves it; going back over the lecture, it enters the slide at its last step, steps back to
its first and leaves it there. The lecture's last slide, which the pass back never enters, is
stepped back to its first step before it is left. So the script gets every step both ways after a
start forward, and every step back after one backward, and is stopped after its last step and
after its first, as → and ← leave the slide in class: a script that fails at a step, or as it is
stopped after one, fails the check, not the class.

`lysark pdf` stops on the first script error, as on a widget's, naming the script's slide and
writing no PDF: "slide 4: the script 'sway' failed in a frame: …". A script that fails as it is
stopped is its slide's: the export stops after the next page's picture, naming the slide before.
When a widget and a script both failed before a picture, both are named, in the slides' order.

What a script hands to three.js to run later (an object's `onBeforeRender`), or runs on its own
timers, isn't guarded: an error there is said as the page says any, and the PDF doesn't stop on
it. A script whose code throws as it is imported, outside its calls, stops the VS Code panel for
every lecture, as a widget's does, and the lecture files of lectures that run it.

## What a script leaves

The engine stops a script by calling its `stop()` as its slide is left; what the script's own
code started, or put anywhere, stays, unless its `stop()` stops it or takes it away. And a script
is started afresh each time its slide is entered: an interval its `stop()` doesn't stop is one
more each time. So a script stops what it starts, and takes away what it puts on the page, in its
`stop()`. A metronome that beats in an interval, swings in a frame loop of its own, listens for
keys on the window and puts its mark in the page's body
(test/failing-course/lysark/scripts/metronome.ts has the whole of it):

```ts
start() {
  beating = setInterval(beat, 500)
  frame = requestAnimationFrame(swing)          // swing() asks for the next frame itself
  window.addEventListener('keydown', hold)
  window.addEventListener('keyup', hold)
  mark = document.body.appendChild(document.createElement('div'))
},
stop() {
  clearInterval(beating)
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', hold)
  window.removeEventListener('keyup', hold)
  mark?.remove()
},
```

Motion a script makes in its `frame` needs none of that: the engine stops calling it as the slide
is left. Nor do the joints' setpoints and gains, and their playback, which the engine puts back
after `stop()` (above, "What the engine puts back").

`lysark check` looks for what a script leaves where it looks for a scene's and a widget's, on the
lecture's last slide without a scene, once every slide has been shown, forward and back, and put
away ([course-scenes.md](course-scenes.md), "What else a scene leaves"). What a script's code was
seen to start or put there is said on a line of the script's own, after the scenes' lines and the
widgets', which fails the lecture:

```
Left behind by the script 'beacon': 2 intervals (setInterval), 2 timeouts waiting to run
(setTimeout), 120 frame callbacks in 1 s, 56 timer callbacks in 1 s; 5 listeners: window keydown,
document visibilitychange, window keydown, document visibilitychange, window onresize; 2 elements:
div.beacon-note in body, div.beacon-note in body — a script stops what it starts, and takes away
what it puts on the page, in its stop(), …
```

Two of each, as the check enters the beacon's slide twice, forward and back; the handler set as
the window's property is one, the second start's in the first's place. A script's code is its
four calls as the engine makes them, the engine's reading of them as it starts the script with
them, and the timers and frame callbacks they set, and what those set in turn. What starts then is
the script's, a timer, a frame callback, a listener on the window or the document, and so is what
is put on the page then, the first time it is there: an element in the head, the body or the
stage, a handler set as a property, an object in the 3D world outside every scene. What its code
only puts back, a scene's handler it had set its own in place of, stays whose it was. A script and
a widget of one name are two. Before engine v2.30.0 what a script left was said on the scenes'
lines, and failed the check just the same.

The check can't tie to a script what its code starts from anywhere else, where it doesn't follow
it: a listener of the script's when its event comes, an observer's callback, a promise's, and a
three.js object's that the script set (`onBeforeRender`, `onAfterRender`), which three.js calls as
it draws. That is said on the scenes' lines, which, in a lecture with a script, end "if no scene
did, a script did, from code the check couldn't tie to it" ("a widget or a script", in one with
both). What a script's file does as it loads, outside its calls, is as a scene file's top level
(course-scenes.md, "What the check can't see"). GPU memory isn't tied to anyone's code: a failing
GPU line, in a lecture with a script, ends the same way. A script that makes a geometry, a material
or a texture frees it (its `dispose()`) when it takes it away; what is still in its scene when the
scene is put away, the engine's sweep frees with it.

Nor does the check look inside a scene. What a script changes in its scene (an object's `visible`,
a material's colour, a position no joint drives) or adds to it (an object under its root) stays
when the script is stopped, and shows on the scene's later slides and whenever it comes back, as
the engine keeps a scene and puts it back. A script puts those back, and takes away what it added,
in its `stop()`: the engine puts back only the joints' setpoints and gains after it (below, "Not
yet", for a proposal). The rest of what the check can't see, of a scene's, a widget's or a
script's, is in course-scenes.md, "What the check can't see".

Two of the scripts of engine CI's test course for failures are for this. `beacon` leaves
intervals, frame loops, timeouts that set themselves again, listeners on the window and the
document, a handler and elements behind, the document's listener from its `reveal()` (the lecture
`left-by-script`). `metronome` puts away what it starts: it is on the slides of `left-nothing`,
which the check passes, and of `left-on-page`, whose scene leaves what it starts and whose verdict
names nothing of the metronome's, and ends saying a widget or a script may have left it.
`scripts/check-left-behind.mjs` requires each line. First, in a page of its own with a stand-in
for the deck's runner of scripts, it requires what no lecture shows: the start as the entered
slide's script's, none started on a slide whose scene couldn't be shown, the stop as the running
one's though it ends it, the runner's own work with none running as no one's, and a widget and a
script of one name as two; and the lines' wording (`whatWasLeft` and `whatGpuHolds`,
scripts/check-offline.mjs) in each case.

## Files a script brings

A script brings files as a scene does ([course-scenes.md](course-scenes.md), "Files a scene
brings"): a file as its text with `?raw` or its bytes as a data: URL with `?inline`, at most
5 MB; never as an address (`?url`), a worker or a stylesheet; and its code asks for nothing as it
runs (`import.meta.url`, a worker, `import()`, an import from the network). The build's messages
say it of a script ("a script's code runs in the page").

## Type-checked, if the course wants

`lysark typecheck` checks a script as it checks a course's scenes and widgets
([api.md](api.md), "How course code is type-checked"): `Script<SwaySettings>` gives `start` the
settings' own type.

## Not yet

- **What a script leaves in its scene.** `lysark check` doesn't look inside a scene (above, "What
  a script leaves"), so an object a script adds to its scene's root and never takes away passes,
  though it shows on the scene's later slides from the moment the script stops, and again each
  time the scene comes back; one the script makes afresh in `start()` is one more each time. A
  proposal: as the engine starts a script, the check notes the objects under its scene's root,
  and after its `stop()` names on the script's line those under the root that weren't there
  before and that the script's code put there ("1 object left in its scene: ArrowHelper"), as it
  ties an element to a widget or a script. A widget can do the same with the scene its context
  hands it, and the same would do for it. What a script changes in its scene, rather than adds,
  stays out of reach.
- **Other keys on a driven joint.** The build refuses only `joints:` on a joint a script drives,
  as answer 4 says. `idle:` on it, a slider widget bound to it, or a `trajectory:` that moves it
  would fight the script; a trajectory even wins, as it plays its joints back. A proposal: refuse
  those too.
- **Scripts of the engine's own.** The author's rule (2026-12-03) puts their own scripts in the
  engine repo, written against `lysark/api`; the engine has no scripts folder yet. A proposal, for
  when the author writes one: an engine folder merged as widgets' is, a course's script of the
  same name taking the engine's place with the build's warning.

## Checks

- `src/compiler/script-descriptions.test.ts`: the description and the slide key, every message.
- `src/features/scripts.test.ts`: the runner, its calls, what it puts back, every failure.
- `src/engine/slide-engine.test.ts`: the reveal step, said only when it changes.
- `vite-plugin-scenes.test.ts`, `vite-plugin-lecture.test.ts`: the folder, the panel's modules,
  the lecture file carrying only the scripts its slides run.
- `src/editor/slide-motion.test.ts`, `src/editor/pose-edit.test.ts`: the panel's driven joints.
- `scripts/check-test-course.mjs`: `sway` on screen at each step, still in the PDF, and in the
  editor runtime.
- `scripts/check-failed-script.mjs`: the failing course's `faulty` script failing at each call,
  and as the lecture's last slide is left from its first step; the deck goes on, `lysark check`
  fails it, `lysark pdf` stops on it.
- `scripts/check-left-behind.mjs`: the failing course's `beacon` leaving things behind, named as
  its; `metronome` leaving nothing; whose code runs, in a page of its own; the lines' wording.
