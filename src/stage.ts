/**
 * The stage: the box the deck is drawn in (docs/stage.md). The 3D view, the
 * labels anchored in the scene and the slide layout follow the stage's size,
 * not the window's. In the student file the stage fills the window, so it
 * looks as it always did; the editor panel can give it a fixed 16:9 size.
 *
 * The page has #scene-layer and #overlay-layer directly in <body>: index.html,
 * editor.html and the panel page of every released extension
 * (src/editor/panel-page.js). So the stage is made here, around them, rather
 * than in the HTML, and works with all of them.
 */
export function mountStage(doc: Document = document): HTMLElement {
  const existing = doc.getElementById('stage')
  if (existing) return existing
  const stage = doc.createElement('div')
  stage.id = 'stage'
  const layers = ['scene-layer', 'overlay-layer']
    .map((id) => doc.getElementById(id))
    .filter((el): el is HTMLElement => el !== null)
  const first = layers[0]
  if (first?.parentNode) first.parentNode.insertBefore(stage, first)
  else doc.body.appendChild(stage)
  for (const layer of layers) stage.appendChild(layer)
  return stage
}
