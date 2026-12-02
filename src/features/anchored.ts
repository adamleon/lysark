import type { Feature } from '../engine/features'
import { AnchorLayer } from '../overlay/anchor-layer'
import type { SceneLayer } from '../scene/scene-layer'

/**
 * Anchored labels, a feature (src/engine/features.ts, docs/features.md): a
 * slide's `anchored:` labels, HTML over the 3D view (text is never drawn in
 * WebGL, §4.2), built when the slide is entered, taken away when it is left,
 * and moved onto their anchors after each render, when the camera's matrices
 * are fresh. They show once the view is still. Their layer is its own element
 * in `host`, so the per-frame projection never disturbs the slide's text.
 */
export function createAnchoredLabels(host: HTMLElement, sceneLayer: SceneLayer): { feature: Feature; layer: AnchorLayer } {
  const el = document.createElement('div')
  el.className = 'anchor-layer'
  host.appendChild(el)
  const layer = new AnchorLayer(el)
  const feature: Feature = {
    name: 'anchored',
    start: ({ slide, scene }) => layer.show(slide.anchored, scene),
    stop: () => layer.clear(),
    afterRender: (_now, still) => layer.update(sceneLayer.camera, sceneLayer.width, sceneLayer.height, still),
  }
  return { feature, layer }
}
