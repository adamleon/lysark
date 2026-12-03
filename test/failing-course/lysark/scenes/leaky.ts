// A course scene that leaves things behind when the deck leaves it, as scene
// code can by mistake (docs/course-scenes.md, "Freed and counted"): a frame loop
// and an interval of its own, a listener on the window, an element in the page,
// an object in the 3D world outside its root, and a sign whose text is drawn into
// a texture. The engine puts a scene away by taking its root out of the world and
// freeing what that holds; everything else here stays. scripts/check-left-behind.mjs
// builds a lecture with it and requires lysark check to name each.
import { disposeSceneGraph, sceneColor, themeColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:leaky'

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: sceneColor('--part-signal') }))
  box.position.y = 0.15
  root.add(box)

  // text drawn into a texture, which the rule against text in the 3D scene forbids (lysark-design.md §4.2)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const context = canvas.getContext('2d')!
  context.fillStyle = themeColor('--text')
  context.font = '32px sans-serif'
  context.fillText('a sign', 16, 44)
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas) }))
  sign.position.set(0, 0.45, 0)
  root.add(sign)

  // an object put in the world beside the root, and a frame loop that turns the box and puts it there
  const marker = new THREE.Object3D()
  marker.name = 'marker'
  const spin = () => {
    box.rotation.y += 0.01
    if (root.parent && !marker.parent) root.parent.add(marker)
    requestAnimationFrame(spin)
  }
  requestAnimationFrame(spin)

  // an interval, a listener on the window and an element in the page
  let ticks = 0
  setInterval(() => ticks++, 100)
  window.addEventListener('keydown', () => ticks++)
  const hud = document.createElement('div')
  hud.className = 'leaky-hud'
  document.body.appendChild(hud)

  return {
    root,
    anchors: { sign },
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

const scene: SceneModule = { id: 'leaky', build }
export default scene
