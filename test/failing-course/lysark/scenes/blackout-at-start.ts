// A course scene whose module makes the browser lose the deck's WebGL context as three.js makes the
// engine's renderer, as a browser may on its own as it starts (docs/course-scenes.md, "Freed and
// counted"): a course's modules run before the deck's, so it wraps getContext, and the first WebGL
// context asked for, the engine's, is lost at once. three.js then reads the shaders' precision
// from the lost context, gets none, and throws, so the deck never starts.
// scripts/check-lost-context.mjs builds the lecture lost-at-start with it and requires lysark
// check to see the loss though the deck never started, in both its runs.
import { disposeSceneGraph, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

const getContext = HTMLCanvasElement.prototype.getContext
let done = false
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
  const context = (getContext as (type: string, ...rest: unknown[]) => RenderingContext | null).call(this, type, ...rest)
  if (!done && context && type === 'webgl2') {
    done = true
    ;(context as WebGL2RenderingContext).getExtension('WEBGL_lose_context')?.loseContext()
  }
  return context
} as typeof HTMLCanvasElement.prototype.getContext

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:blackout-at-start'
  return {
    root,
    anchors: {},
    channels: {},
    defaults: { joints: {}, camera: { lookAt: [0, 0, 0], offset: [0.3, 0.3, 1.2] } },
    defaultGains: {},
    serialize() {
      return null
    },
    restore() {},
    dispose() {
      disposeSceneGraph(root)
    },
  }
}

const scene: SceneModule = { id: 'blackout-at-start', build }
export default scene
