# Layouts and columns

Step 6 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built 2026-11-30): a
misspelled layout is an error, a slide's text can be in columns, and the `split` layout puts the
text in the left half and the 3D view in the right half.

## A layout that isn't one is an error

A slide's `layout:` is `panel` (the default: text top left, over the scene), `center` (a title
or theory slide), `graph` (text and a large plot on the left, the scene framed to the right) or
`split` (below). Anything else stops the build at its line, with a guess, as a misspelled key
does:

```
slides.md, line 7: slide 2 has layout: centre, which isn't a layout. Did you mean 'center'? The layouts are: panel, center, graph, split.
```

Before, a misspelled layout silently became `panel`. Both lectures use only `center` and
`graph`, so none of them changes.

The layouts are one table, `src/engine/layouts.ts` (step 14, 2026-12-02): each has its name and
what it does to the 3D view (`split` moves it a quarter of the screen right). The compiler takes
only its names, and the page moves the view by it. Where a layout puts the text is its CSS,
`.layout-<name>` in `src/styles.css`, which a test checks each layout has.

## Columns

A `<!-- column -->` line in a slide's text starts the next column. The text before the first one
(a heading, an introduction) spans the slide; two column lines make two columns, three make
three. The columns share the width equally, and the panel and centre layouts widen to hold them
(up to 1100 px).

```markdown
## Open and closed loop

The text before the first column line spans the slide.

<!-- column -->
**Open loop**

The input is worked out ahead of time.

<!-- pause -->
$$u(t) = f(t)$$

<!-- column -->
**Closed loop**

The controller acts on the error.
```

A `##` heading outside the columns is the slide's title, in the title band at the top, as on
any slide of the `panel`, `graph` and `split` layouts (`center` keeps it in the text); a `##`
inside a column stays at the top of its column. Every `##` outside a column goes to the band, so
a slide has one.

Reveal steps work as before: a `<!-- pause -->` line starts the next step. A column line only
moves on to the next column, so the steps run in reading order, down a column and then the next:
above, the first step shows the heading, the spanning text and the left column's first part; the
second shows `u(t) = f(t)` and, with it, the right column. Lines inside a code block don't count,
as for pauses. The demo lecture's `columns` slide shows it.

How it works:

- The compiler (`src/compiler/compile-slides.ts`, `splitColumns`) cuts the text at pause and
  column lines. Each reveal step is still one entry in the slide's `fragments`, so the step count,
  images and the PDF work as before; inside it, each piece is a `<div class="slide-piece"
  data-column="n">`, and the slide says how many columns it has (`columns`).
- The overlay (`src/overlay/overlay.ts`) sorts the pieces into a spanning box and the columns
  (`.slide-span`, `.slide-columns > .slide-column`, styled in src/styles.css). Each piece of a
  later step is a fragment that knows its step (`data-step`), so a step shows its pieces in every
  column at once.

## The split layout

`layout: split` puts the slide's text in the left half, below the title, and centres the 3D view
in the right half: the point the camera looks at sits in the middle of the right half. The demo's
`split` slide shows it.

The view is shifted, not cropped or squeezed: the whole window is still the 3D view, the robot
is as large as on a `panel` slide, and orbiting, the labels anchored in the scene and the editor's
handles see the same picture. `src/scene/scene-layer.ts` (`setViewShift`) moves the camera's
picture right by a quarter of its width (three.js's `setViewOffset`). Between two slides of the
same scene the shift moves on the camera's spring, with its flight (`view.shift`, a motion
channel in `src/main.ts`), so the picture glides rather than jumps; where the scene changes it
jumps under the crossfade. The PDF export waits for it to settle, as for the camera. The `graph`
layout keeps its old way of putting the scene on the right, by the slide's own camera.

The scene is still drawn behind the text in the left half, as on a `panel` slide: the view is
shifted, not cut to the right half. A layout with the left half kept clear of the scene (the 3D
view in a region of its own) would be a different change; whether it is wanted is a question for
the author.

Columns work in the split layout too, within the left half.
