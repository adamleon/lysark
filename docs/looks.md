# Named looks

Step 15 of [lysark-for-others-proposal.md](lysark-for-others-proposal.md) (the author's decision
1b): ways of drawing the 3D view beyond the renderer's settings, such as toon shading or
outlines, which a course or a scene names. Built 2026-12-02, not yet in a tagged engine. A
course that names no look looks as it did.

## Naming a look

A look is the renderer's setting `look`, beside tone mapping and shadows
([render-settings.md](render-settings.md)): for the whole course in `lysark/theme.yaml`, for
one scene in its scene file, or in `custom.css` as the token `--render-look`.

```yaml
# scenes/workshop.yaml
base: agilus
render:
  look: toon
```

The engine's looks so far:

- `none`, the default: the scene as the renderer's settings alone draw it.
- `toon`: the scene's lit surfaces in flat bands of light instead of a smooth fall-off, as in a
  drawing (below).
- `outline`: a line around each solid thing, in the colour `--outline` (below).

A slide can't name a look itself: its look is its scene's, so the look changes only
where the scene does, or where the slides move to another scene file of the same scene. A slide
that tries is told so:

```
slides.md, line 3: slide 1 has the key 'look', which a slide doesn't have. … A slide's look comes from its scene: give the slide a scene file with the look under render: (docs/looks.md).
```

## How it works

- **The names.** `LOOK_NAMES` in `src/compiler/render-types.ts`, which the build checks a look
  against, as it does a tone mapping. `look` is the fifth render setting, so it travels as the
  others do: the theme's becomes the token, a scene file's goes into each of its slides
  (`CompiledSlide.render`), and the page reads them when a slide is shown.
- **The entries.** `LOOKS` in `src/scene/looks.ts`: each look by name, with what it does. A test
  keeps the two lists the same. A look's entry starts a *run* for the scene shown; the run draws
  each frame and frees what it made. A run changes the scene only while it draws, and puts
  everything back before the draw returns, so between frames the scene is as it was built: the
  scene's own code, the trajectory's ghost and the GPU sweep never see a look's materials.
- **The one place a look draws.** `src/scene/look-slot.ts`, which the scene layer draws every
  frame through. With no look, or with no scene shown, it draws the scene as it always did,
  with the same single call. With a look, it starts the run at the first frame of the scene
  shown, and frees it when the scene is put away, before the scene's own sweep (so two scenes'
  GPU resources are still never alive together, lysark-design.md §4.1), or when a slide asks for
  another look. A look that doesn't draw the scene exactly once in a frame is an error in the
  console, once each time the slides change to that look.

## toon

`src/scene/looks/toon.ts`. While a frame draws, each lit material in the scene (three.js's
standard, Phong and Lambert: the pendulum, the arm, the KUKA, a scene file's objects, a model's
own materials) is swapped for a toon twin, three.js's `MeshToonMaterial`, with the material's
colour, textures and settings. What isn't lit stays as it is: the grid, the traces, a frame's
axes, the floor's shadow. The ghost robot stays see-through and takes its tint each frame, as the
twin copies the colours and the opacity every frame and the rest when the material says it
changed (`needsUpdate`). Glass, a material three.js draws from a picture of the stage behind it
(`transmission` above 0: a physical material's, a model's `KHR_materials_transmission`), stays as
it is too, as a toon material has no transmission and would draw it opaque; what shows through
it is drawn in toon.

The bands are a gradient of four steps over the angle between a surface and the key light: a
surface turned away gets none of the key light, one 60° to 90° off it half, one within 60° of it
0.9. The first try, three steps (0.4, 0.75, 1), lit the dark side too and washed the scene out;
the fourth step at 0.9 keeps the white KUKA no brighter than it is without the look. The sky and
ground light (the hemisphere light) stays smooth, so a surface turned away still shades from sky
to ground. Flattening it would mean rewriting a piece of three.js's shader, which a three.js
update can break, and the look reads as toon without it.

A twin is made once for each material and kept while the scene has the material and it isn't
glass; one the scene no longer has, or that turns to glass, loses its twin at the next frame, and
gets a new one if it comes back. three.js compiles one toon shader program for each
variant (with a texture, cut out, see-through): one to three on the test lecture's slides. A
frame with the look took 0.2 to 0.6 ms in headless Chromium, about as long as without it.

## outline

`src/scene/looks/outline.ts`. While a frame draws, each mesh that gets an outline has a *hull*
as a child: its shape with the faces turned inside out, pushed out along its normals a fixed
width on screen, in the colour `--outline`. Only the hull's inside shows, so the thing covers its
own hull but at its edges, where the line is. The hulls are taken off before the draw returns.

- **What gets one.** A mesh whose materials are all lit (standard, Phong, Lambert), opaque,
  solid and one-sided, drawn as it stands. Not the see-through ghost robot, glass (`transmission`
  above 0, which three.js draws from a picture of the stage behind it, the hull in it), a cut-out
  sign, a wireframe, a flat thing seen from both sides (each would show its hull through it), a
  frame's axes or the
  grid, which aren't lit, or a skinned, morphed, instanced or batched mesh, which three.js moves
  in its shader.
- **A surface with no inside.** The hull works for a thing with an inside, as nearly everything
  in a robot scene is. A one-sided sheet seen from behind, which is invisible without the look,
  shows its whole hull, in the line's colour; from the front it gets no line. Telling such a
  sheet from a closed thing by its edges doesn't work: 18 of the KUKA's 20 meshes, and the
  demo's bracket, have edges only one face uses (up to half of a part's edges, where the model
  closes across two meshes or has cracks) and are drawn right. A model that has such a sheet can
  make its material two-sided (glTF's `doubleSided`) and be shown with `material: file`, which
  takes it out of the outline; a colour, or no `material:`, puts a one-sided material in place
  of the file's. An STL can't say so, so a sheet is better as a GLB shown with `material: file`.
- **The width.** 2 px on the 1600 × 900 stage, as a share of the view's height, so it is as wide
  on a projector, in the editor's small view and in the PDF. The hull's shader pushes each
  corner out on screen, after the projection, so the line is as wide near and far: the way the
  corner moves on screen as it moves along its normal, measured in pixels, so a slanted edge's
  line is as wide as a level one's on the wide stage, and taken where the corner is, not as if
  it were in the middle of the view. Behind the camera that way points backwards, so it is
  turned round there: with the camera close, a part that reaches past it keeps its 2 px line
  where the near plane cuts it. An edge whose two ends push different ways can still widen
  where the near plane cuts it, as it did before the push was measured in pixels. The hull is
  drawn a little further from the eye than it is
  (a polygon offset): in a crease its inside comes close to the surface, and without it showed
  through in specks, on the KUKA's lettering and bolts most. A larger offset takes specks away
  and real lines with them (with four times the slope's share, the KUKA's wrist cover loses its
  edge), so it stays small.
- **The hull's shape.** A copy of the geometry's positions alone, welded where corners meet,
  with one normal for each corner: a box's corners have three normals each and a model's hard
  edges are split, and pushed out along those the hull would open at every edge. The weld joins
  corners in the same cell of a grid a ten-thousandth of the model's units across, 0.1 mm in
  metres (the cell at each axis's zero is twice that), not corners closer than a distance: two
  corners however close can fall either side of a cell's edge and stay apart, and a 2 mm rod's
  rim, its corners 0.13 mm apart, still loses 4 of its 48. A scene file's rod 0.5 mm across
  keeps 16 of its rim's 48 corners and a line along its length, 1.5 to 1.9 px; one 0.1 mm
  across welds to a line and has no outline at all.
- **The corners' normals.** The faces' normals at the corner, each weighted by the face's angle
  there, so a box's corner points out evenly between its faces whatever its size. three.js's
  own average weights them by area, so a face split in two triangles counts double at the two
  corners its triangles share, a long box's long sides outweigh its ends, and a cylinder's cap,
  a fan of thin triangles, counts for little at its rim (the part's rim pointed 13° up from its
  side, where the angles give 44°). Where that turns a corner's push along an edge on screen,
  the edge loses its line: the pendulum's column top had almost none. A rim's push still
  crosses the rim, so the part kept its line, and the test lecture's table, nearly a cube, kept
  one too, under 1 px at worst on a side edge, where it is now 1.6 px. A cylinder's rim now
  pushes out halfway between its side and its cap, so the line along its side, which only the
  rim's corners push, is under 2 px: 1.5 to 1.7 px on the arm's upper cylinder.
- **Flat faces.** A face whose height is under a ten-thousandth of its longest side is one of
  two kinds, told apart by its largest angle, across from that side. A sliver has over 150°
  there, its third corner along the side (65 of the KUKA's 76 are over 170°): a CAD model fills
  its cracks with them, and their normals, which the rounding of their corners sets, would turn
  that corner any way at all, on the KUKA up to straight into the surface. A needle has 150° or
  less, its third corner near an end; a thin cylinder's sides are needles, two corners near
  90°, and the rim needs them. So a sliver counts only at a corner with no other face, and so
  does a needle thinner than any part a lecture shows: under 3e-5 of its shape's size (the
  box's diagonal), where the KUKA's needles are all under 1.5e-5 of their mesh's. A needle's
  distance from the model's origin doesn't come into it: a part modelled about its middle and
  one far from it are the same. Leaving every flat face out took a scene file's rod's line
  along its length past about 650 times as long as it is wide (48 sides); now that takes about
  2,200 times.
- **A stretched mesh.** A mesh its world matrix stretches unevenly gets a shape of its own,
  with the angles taken as it is seen: a URDF's box and cylinder are unit ones, scaled to size
  (its sphere is scaled evenly), and the shader's normal matrix, which undoes the stretch, would
  otherwise lean the corners (the arm's upper cylinder, 0.06 by 0.13, had its rim at 17° where
  it needs 43°, and little line at its caps). A turn doesn't change the shape, nor does a mirror
  (a URDF's left part scaled by -1 from its right), which would otherwise turn the normals in.
  Two stretches are told apart to a thousandth of each axis's length and by the angles between
  the axes, so a plate 0.5 mm thick and one 3.5 mm thick get a shape each, as does a part turned
  inside a model that is stretched unevenly. Four stretches of one geometry are kept, the ones
  last asked for, and more while the hulls draw more, as every stretch a hull draws is kept (a
  mesh stretched anew each frame would otherwise add one each frame).
- **The cost.** A shape is made once for each geometry and stretch and kept for the scene's
  next run; a run frees the shapes' GPU buffers when it ends. The cost is in the first frame of
  a scene with the look: the KUKA's 116,000 corners make that frame about 80 ms in headless
  Chromium (the weld, then the upload and the shader), where it is about 1 ms after; the arm's
  2,500, 25 to 40 ms.
- **The KUKA's specks.** Weighting by angle draws the KUKA's 1-to-3-pixel specks inside its
  outline on the two-robot slide 97 to 107 times in two counts, where weighting by area drew
  them 78 to 89 times: where its meshes have cracks or meet, the hull's far side can show
  through. Leaving the slivers out of the weighting turns 119 of each robot's 21,763 welded
  corners by more than a degree (45 by more than 45°, the most a full 180° on link_2), and
  changed the count little (105 to 108 before). Counting a thin rod's needles changes none of
  the KUKA's corners. The boxes and cylinders, which are most of what a lecture outlines, gain
  whole lines, so the angle stays.
- **The colour.** The token `--outline`, read when the scene's run starts, and a theme's name
  (`outline` in theme.yaml, and under `print:` for the PDF). On the dark screen palette it is a
  warm mid grey (#8f8896), which shows around dark parts against the page and still draws on
  light ones; near-black hid the silhouette of anything dark, such as the arm's base, and a light
  grey drew a halo and lost the lines on the KUKA's white parts. On the light palette and in the
  PDF it is near-black (#0b0a0d), as ink.

## Two looks at once

`look: toon outline` draws both: names apart by a space, in either order. The build writes them
in the order of `LOOK_NAMES`, which a test keeps the same as `LOOKS`, the order they nest: toon
draws inside outline. So the
outline puts its hulls on the scene's own materials, toon then swaps those for its twins, and
leaves the hulls' material, which isn't lit, as it is. `none` goes alone.

## Checked

- Unit tests: the look's name in the build (`src/compiler/render.test.ts`), the slot
  (`src/scene/look-slot.test.ts`), and the two lists (`src/scene/looks.test.ts`).
- `lysark check` counts the shader programs left on a slide without a scene, after every scene
  has been shown, as it counts geometries and textures: a look's materials that aren't freed
  fail it (scripts/check-offline.mjs). Before this step a material that wasn't freed failed no
  count; with `src/scene/dispose.ts`'s `material.dispose()` left out, the demo fails with eight
  programs left.
- The colours the 3D view reads are checked to be ones three.js reads (`src/scene/scene-color.ts`,
  `theme-tokens.test.ts`): a token three.js can't read, such as `oklch(…)` in a course's
  `custom.css`, is an error in the console, which fails the offline check, where three.js only
  warned and drew another colour.
- The engine's test course has a lecture for the looks (`test/course/lectures/looks`): each look
  and the two together on each kind of material a look meets (the pendulum's standard
  materials, the arm's Phong ones with objects, a frame's unlit axes and models with their own
  materials, one with a texture and one cut out, the KUKA's Lambert ones, the see-through ghost
  robot), and the arm in toon, then without a look, then in toon, outline and both, within one
  running scene. Engine CI builds it, runs `lysark check` on it, and runs
  `scripts/check-looks.mjs`, which draws a frame on each slide and checks that between frames
  the scene is as it was built; that while a toon slide draws every lit material is toon and
  what isn't lit stays; that while any slide draws each mesh's materials keep their texture,
  cut-out, sides and see-through; that while an outline slide draws each mesh that gets an
  outline has one hull and no other mesh has; and that a look's programs are there while it
  shows and gone once it is switched off and once the scene is put away. With the toon run's or
  the outline run's freeing left out, both it and `lysark check` fail; with toon's twins left
  without the material's texture, it fails on the arm's three toon slides.
- Unit tests for the looks (`src/scene/looks/toon.test.ts`, `outline.test.ts`,
  `src/scene/looks.test.ts`, `src/scene/look-slot.test.ts`): toon's twins and what they take
  (colours and the glow's strength, textures and the normal map's scale, cut-out, sides, anew
  when the material changes), outline's choice of meshes, its hulls and their welded shapes,
  the corners' normals on the column, on the part's cylinder, at a sliver, on a thin rod and a
  CAD model's moved shaft, at a needle folded into a crack, and on stretched boxes and a URDF's
  cylinder (that a turn and a mirror keep the shape, and that two thin plates and a sheared
  box get a shape each), a stretched mesh under a turned joint drawn with its own shape on a
  scene's first frame, the shape a hull draws once its mesh is stretched anew or its positions
  change, the stretches kept while five meshes draw one geometry and a sixth before them is
  stretched anew each frame, the scene's own back after a draw and after a draw that throws,
  what a run made freed with what it was for and when it stops, the slot's error, and the two
  looks drawn together. Each of these fails with what it checks broken: three.js's area-weighted
  normals, a sliver weighted as a face, a thin rod's sides left out or a crack's needle
  counted, the stretch left out of the normals or of the draw, the world matrices not brought
  up to date before the first frame, the key rounded in thousandths of the stretch's overall
  size or without the angles between the axes, a hull keeping its first shape, a drawn shape
  pushed out of the cache or last frame's shapes not kept from it, a twin without its texture,
  side, cut-out, glow's strength or normal map's scale, the slot's error said once a page. The
  push's turn behind the camera is in the shader, which no unit test runs; a review checked it
  with a software rasteriser.
- The scenes' lights and the pendulum's parts take their colours from tokens, at the values they
  had: `--light-sky`, `--light-ground`, `--light-key`, `--ground-shadow`, `--part-dark`,
  `--part-steel` and `--part-signal` (`src/styles.css`). The demo's pendulum page is the same PDF
  pixels as before.
