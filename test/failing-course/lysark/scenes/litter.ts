// A course scene that leaves things on the page after the deck leaves it, as scene code
// can by mistake (docs/course-scenes.md, "What else a scene leaves"): a listener on the
// window, one set as a property of the document, an element in the body, a style in the
// head, and an object in the 3D world beside its root, none of them taken away in
// serialize(). scripts/check-left-behind.mjs builds the lecture left-on-page with it and
// requires lysark check to name each as left on the page, and nothing as still running.
import { disposeSceneGraph, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:litter'
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: sceneColor('--part-signal') }))
  box.position.y = 0.15
  root.add(box)

  // an object put in the world beside the root, as the root is put there
  const marker = new THREE.Object3D()
  marker.name = 'marker'
  root.addEventListener('added', () => root.parent?.add(marker))

  let presses = 0
  window.addEventListener('keydown', () => presses++)
  document.onvisibilitychange = () => presses++
  const hud = document.createElement('div')
  hud.className = 'litter-hud'
  document.body.appendChild(hud)
  const style = document.createElement('style')
  style.textContent = '.litter-hud { position: absolute; }'
  document.head.appendChild(style)

  return {
    root,
    anchors: { box },
    channels: {},
    defaults: { joints: {}, camera: { lookAt: [0, 0.2, 0], offset: [0.4, 0.5, 1.4] } },
    defaultGains: {},
    serialize: () => null,
    restore: () => undefined,
    dispose() {
      disposeSceneGraph(root)
    },
  }
}

const scene: SceneModule = { id: 'litter', build }
export default scene
