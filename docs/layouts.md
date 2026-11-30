# Layouts and columns

Step 6 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (built 2026-11-30): a
misspelled layout is an error, and a slide's text can be in columns. The third part of the step,
a layout that puts the 3D view in its own region of the slide, is not built yet.

## A layout that isn't one is an error

A slide's `layout:` is `panel` (the default: text top left, over the scene), `center` (a title
or theory slide) or `graph` (text and a large plot on the left, the scene framed to the right).
Anything else stops the build at its line, with a guess, as a misspelled key does:

```
slides.md, line 7: slide 2 has layout: centre, which isn't a layout. Did you mean 'center'? The layouts are: panel, center, graph.
```

Before, a misspelled layout silently became `panel`. Both lectures use only `center` and
`graph`, so none of them changes.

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
