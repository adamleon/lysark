// A course scene with a sign whose text is drawn into a texture, which the rule that
// text is never drawn in the 3D scene forbids (lysark-design.md §4.2, docs/course-scenes.md,
// "What else a scene leaves"). The sweep frees the texture with the rest.
// scripts/check-left-behind.mjs builds the lecture left-text with it and requires lysark
// check to name the canvas, and nothing as still running or left on the page.
import { disposeSceneGraph, themeColor, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:signboard'

  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 64
  const context = canvas.getContext('2d')!
  context.fillStyle = themeColor('--text')
  context.font = '32px sans-serif'
  context.fillText('a sign', 16, 44)
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas) }))
  sign.position.set(0, 0.3, 0)
  root.add(sign)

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

const scene: SceneModule = { id: 'signboard', build }
export default scene
