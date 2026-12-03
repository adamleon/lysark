// A course scene that moves by itself and puts away what it starts (docs/course-scenes.md,
// "What else a scene leaves"): a fan whose blades turn in a frame loop of its own, faster
// while a key is held. serialize(), which the engine calls each time the deck leaves the
// scene, stops the loop and takes the listeners away; restore(), called each time the deck
// comes back, starts and adds them again. scripts/check-left-behind.mjs builds the lecture
// left-nothing with it and requires lysark check to pass it.
import { disposeSceneGraph, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:fan'
  const material = new THREE.MeshStandardMaterial({ color: sceneColor('--part-signal') })
  const hub = new THREE.Group()
  hub.position.y = 0.3
  root.add(hub)
  for (let i = 0; i < 3; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.01), material)
    blade.position.x = 0.14
    const arm = new THREE.Group()
    arm.rotation.z = (i * 2 * Math.PI) / 3
    arm.add(blade)
    hub.add(arm)
  }

  let speed = 1
  let frame = 0
  let last: number | undefined
  const turn = (now: number) => {
    // turns per second, whatever the frame rate
    if (last !== undefined) hub.rotation.z += speed * 2 * Math.PI * ((now - last) / 1000)
    last = now
    frame = requestAnimationFrame(turn)
  }
  const faster = () => (speed = 3)
  const slower = () => (speed = 1)
  const start = () => {
    // a key let go while the scene was put away went unheard: the fan starts at its own speed
    speed = 1
    last = undefined
    frame = requestAnimationFrame(turn)
    window.addEventListener('keydown', faster)
    window.addEventListener('keyup', slower)
  }
  const stop = () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', faster)
    window.removeEventListener('keyup', slower)
  }
  start()

  return {
    root,
    anchors: { hub },
    channels: {},
    defaults: { joints: {}, camera: { lookAt: [0, 0.3, 0], offset: [0.3, 0.3, 1.2] } },
    defaultGains: {},
    // nothing to keep: the blades turn on from where they are
    serialize() {
      stop()
    },
    restore() {
      start()
    },
    dispose() {
      stop()
      disposeSceneGraph(root)
    },
  }
}

const scene: SceneModule = { id: 'fan', build }
export default scene
