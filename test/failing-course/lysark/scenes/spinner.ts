// A course scene that keeps running after the deck leaves it, as scene code can by
// mistake (docs/course-scenes.md, "What else a scene leaves"): a frame loop of its own,
// an interval, and a timeout that sets itself again every 5 s, none of them stopped in
// serialize(). scripts/check-left-behind.mjs builds the lecture left-running with it and
// requires lysark check to name each as still running, and nothing as left on the page.
import { disposeSceneGraph, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:spinner'
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new THREE.MeshStandardMaterial({ color: sceneColor('--part-signal') }))
  box.position.y = 0.15
  root.add(box)

  const spin = () => {
    box.rotation.y += 0.01
    requestAnimationFrame(spin)
  }
  requestAnimationFrame(spin)
  let ticks = 0
  setInterval(() => ticks++, 100)
  const poll = () => {
    ticks++
    setTimeout(poll, 5000)
  }
  poll()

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

const scene: SceneModule = { id: 'spinner', build }
export default scene
