// A course scene whose module never stops running as it loads, so the page never finishes loading
// and its main thread never comes free. scripts/check-lost-context.mjs builds the lecture
// never-loads with it and requires lysark check to come back all the same, failing it for a deck
// that didn't start: as the check reads the losses of the deck's WebGL context, it waits for the
// page for a few seconds only (scripts/check-offline.mjs, lostSoFar).
import { disposeSceneGraph, THREE, type SceneInstance, type SceneModule } from 'lysark/api'

let spins = 0
while (spins >= 0) spins++

function build(): SceneInstance {
  const root = new THREE.Group()
  root.name = 'scene:endless'
  // read, so a build can't drop the loop as code whose result nothing uses
  root.userData.spins = spins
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

const scene: SceneModule = { id: 'endless', build }
export default scene
