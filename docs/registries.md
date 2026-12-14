# Registries

Step 14 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built 2026-12-02).
What a slide can say used to be fixed tables in the compiler, and what builds it was fixed code
in `src/main.ts`. Now layouts are a table the engine fills, and slide keys and widget types are
lists the engine and its modules fill. Robotics fills its part of them as a module, and general
code under `src/` no longer imports robotics anywhere (`src/robotics/boundary.test.ts`'s list
is empty); only the build's plugin, `vite-plugin-scenes.ts`, names it, in its list of the
engine's modules. Since step 18 a course's widgets join the widget types the same way
([course-widgets.md](course-widgets.md)); a course adds no layouts or modules ("Not now",
below), and no slide keys of its own ([api.md](api.md), "What a course can't do yet").

Nothing a lecture or a student sees changed: the compiled slides of the demo, the test course's
lectures and Baneplanlegging are the same JSON as before step 13. One check is stricter: a
plot's `label` must be text, where the old check let any value through (`label: 2024` compiled
to the number); no lecture had one ([widgets.md](widgets.md)).

## Layouts

`src/engine/layouts.ts` lists the layouts a slide can name (`layout: split`) with how far each
moves the 3D view sideways (split: a quarter, so the scene is centred in its half). The compiler
checks a slide's layout against it, and `main.ts` asks it for the shift. Each layout's look is
CSS in `src/styles.css`, keyed by the overlay's class `.layout-<name>`; a test checks that every
layout has its CSS ([layouts.md](layouts.md)). Only the engine adds layouts until courses can.

## Slide keys

`compileLecture` reads the built-in keys itself: `id`, `scene`, `layout`, `joints`, `camera`,
`widgets` and `anchored`. Every other key is an entry (`src/compiler/slide-keys.ts`): the
engine's `idle:` and `script:` (a course's script, [course-scripts.md](course-scripts.md)), then
the modules' (robotics' `trajectory:`). An entry says:

- its `name`, and whether only a slide with a scene may have it (`sceneOnly`);
- `parse(raw, ctx)`: it reads what the slide wrote and gives what the compiled slide carries
  under its name, or an error. `ctx` gives the slide's number, the line a key is on, the
  slide's scene's poses by name (a trajectory's ends may be poses), and, from engine v2.21.0,
  `channel(name, key)`, which checks a channel the value names against the scene at that key's
  line, and `hasChannel(name)` (docs/scene-files.md, "Channel names are checked too"). With
  `nested`, its own keys get their lines too (`trajectory.from`);
- what the editor asks, for a key that moves the robot (`src/editor/slide-motion.ts`): `moves`,
  the note the joint sliders show when the slide can't be posed ("this slide moves the robot
  itself (idle:)"); `drives`, the joints it sets, which a saved pose leaves to it; and
  `inPlace`, the parts of its value that may change without the panel loading afresh (a
  trajectory's `from` and `to`).

The compiler asks the entries in order and puts their values in the compiled slide in the same
order, right after `anchored`, so the student file's JSON keeps its key order. An unknown key's
error and the ban on scene-only keys on a slide without a scene list the entries with the
built-in keys. A name given twice is an error, so a module can't take a built-in key. So is
the name of a field the compiler writes itself (`title`, `columns`, `effective`, `render`,
`fragments`), which the key's value would overwrite or lose.

## Widget types

A widget type has a check, which the compiler runs, and a builder, which the page runs
([widgets.md](widgets.md)). The checks are entries too (`src/compiler/widget-checkers.ts`):
the slider's, then the engine's described widgets' (plot, made from `plot.yaml`), then a
course's own ([course-widgets.md](course-widgets.md)), then the modules' (robotics' six). The
page adds the builders the slider's first, then the modules', then the deck's, plot's and the
course's, each of the course's in the place of the one before it of its type
(`src/overlay/widgets.ts`, `src/main.ts`).

## Modules

Robotics is a module, with three halves, kept apart because they run in different places. The
engine lists its modules in `ENGINE_MODULES` (`vite-plugin-scenes.ts`), each with its folder.

- `compile.ts`, the compile half (`CompileModule`, `src/compiler/modules.ts`): its slide keys
  and its widget checks. It runs wherever slides compile: in the build, in the editor panel and
  in the tests. Nothing it imports leads to three.js, uPlot or the URDF loader, the packages
  only the page runs, nor to the compiler itself (`src/compiler/stays-out.test.ts` follows its
  imports); it touches no DOM, since the build loads it in Node. The checks it shares with the
  compiler are in `src/compiler/checks.ts`.
- `runtime.ts`, the page half (`EngineModule`, `src/engine/modules.ts`): it adds its features
  and widget builders to the page ([features.md](features.md)).
- `editor.ts`, the editor half (`EditorModule`, `src/editor/modules.ts`): what it adds to the
  VS Code panel. Robotics' gives the drag of the robot's tool (`toolDrag`), which steps the
  scene's inverse kinematics; the ring itself is general (`src/editor/tool-handle.ts`).

The types a module adds to a compiled slide join the engine's by declaration merging.
`src/robotics/types.ts` adds its six widgets to `WidgetSpecs` and `trajectory` to
`CompiledSlide` (`src/engine/slide-types.ts`), so general code keeps exact types without
importing robotics.

## How each place gets them

The compiler never reads files, and the registries are lists in the compiler's own modules, so
each place that compiles fills them first, as it fills the scene catalogue:

- the build: `vite-plugin-scenes.ts` reads the scene and widget descriptions and gives them and
  the modules' compile halves to the compiler when the plugin is made;
- the editor runtime and the tests compile in the browser. They import virtual modules the
  plugin makes: `virtual:lysark-scene-descriptions`, `virtual:lysark-widget-descriptions` and
  `virtual:lysark-modules/compile` (`src/editor/runtime.ts`, `src/test-setup.ts`).

Something that compiled before that would fail loudly, not quietly drop a key: a slide with a
trajectory would be an error, "slide 1 has the key 'trajectory', which a slide doesn't have" (a
test pins this, `src/compiler/slide-keys.test.ts`).

The page halves come with the deck. A lecture's file carries only what its slides use: the
builder of a described widget only if a slide has that widget, and a module's page half only
if a slide has one of its keys or widget types (`modulesUsedBy`, `vite-plugin-scenes.ts`). The
demo has no trajectory and no robotics widget, so it carries none of robotics' page half (its
trajectory and six widgets); its arm scene is robotics' too, and comes because a slide names it,
as any scene does. Baneplanlegging and the test course's curve slide carry the page half. The
editor runtime can show any lecture, so it gets
every page half, builder and editor half (`virtual:lysark-modules/runtime`,
`virtual:lysark-widgets`, `virtual:lysark-modules/editor`).

## Looks

From step 15, the looks are a registry too, in the same shape: `LOOKS` in `src/scene/looks.ts`,
a name and an entry each, with `LOOK_NAMES` for the build and a test keeping the two the same
([looks.md](looks.md)). Every lecture carries every look, unlike the modules and widgets: a
look can come from the course's token `--render-look` in `custom.css`, which the build doesn't
read, so the build can't tell which looks a lecture's slides will draw. All of them are 7 kB of
the file.

## Not now

- Course layouts and course modules. Step 17 gave a course its scenes, and step 18 its widgets
  ([course-widgets.md](course-widgets.md)), a widget's `.yaml` beside its `.ts` in
  `lysark/widgets/`.

## Checks

- Unit tests: the layouts and their CSS (`src/engine/layouts.test.ts`), the slide keys
  (`src/compiler/slide-keys.test.ts`), the widget checks and their order
  (`src/compiler/widget-checkers.test.ts`, `widget-descriptions.test.ts`), the editor's
  questions (`src/editor/slide-motion.test.ts`), the tool drag (`src/editor/modules.test.ts`,
  `src/robotics/editor.test.ts`), the modules a deck carries (`vite-plugin-lecture.test.ts`,
  `vite-plugin-scenes.test.ts`), the packages the compile halves stay clear of
  (`src/compiler/stays-out.test.ts`), and the robotics line (`src/robotics/boundary.test.ts`).
- The root plugins (`vite-plugin-scenes.ts`, `vite-plugin-lecture.ts`) run in their tests, and
  from 2026-12-03 `tsconfig.node.json` type-checks them too ([typecheck.md](typecheck.md)).
- The compiled slides of every lecture are the same JSON as before step 13; `lysark check`,
  `check-trajectories`, `check-test-course`, `check-editor` in Chromium and Firefox, and
  `check-extension` pass.
