// A course scene that makes the browser lose the deck's WebGL context, as a browser may on its own
// as it starts (docs/course-scenes.md, "Freed and counted"; docs/context-loss-proposal.md): each
// time it is shown, in the third frame of a loop of its own, it loses the context of the engine's
// canvas, and gives it back as soon as the browser lets it. three.js draws it again after.
// scripts/check-lost-context.mjs builds the lecture lost-context with it and requires lysark check
// to fail it on the loss alone, in both its runs, its GPU lines not checked.
import { disposeSceneGraph, sceneColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:blackout'
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 8), new THREE.MeshStandardMaterial({ color: sceneColor('--part-signal') }))
  lamp.position.y = 0.3
  root.add(lamp)

  let frame = 0
  let frames = 0
  const loseIt = () => {
    // the engine's canvas, whose context getContext gives again; its extension, kept while the
    // context is live (once lost, getExtension gives none)
    const canvas = document.querySelector<HTMLCanvasElement>('#scene-layer > canvas')
    const gl = canvas?.getContext('webgl2')
    const lose = gl?.getExtension('WEBGL_lose_context')
    if (!canvas || !lose) return
    // given back once the loss's event is over: three.js has then asked for it back (preventDefault)
    canvas.addEventListener('webglcontextlost', () => setTimeout(() => lose.restoreContext(), 0), { once: true })
    lose.loseContext()
  }
  const tick = () => {
    frames++
    // once the engine has drawn the scene, with its programs
    if (frames === 3) loseIt()
    else frame = requestAnimationFrame(tick)
  }
  const start = () => {
    frames = 0
    frame = requestAnimationFrame(tick)
  }
  const stop = () => cancelAnimationFrame(frame)
  // never as it is built: the engine's first draw of it would then fail
  start()

  return {
    root,
    anchors: { lamp },
    channels: {},
    defaults: { joints: {}, camera: { lookAt: [0, 0.3, 0], offset: [0.3, 0.3, 1.2] } },
    defaultGains: {},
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

const scene: SceneModule = { id: 'blackout', build }
export default scene
