import * as THREE from 'three'
import { sceneColor } from '../scene/scene-color'

export { disposeSceneGraph } from '../scene/dispose'

/**
 * Shared stage furniture (lights, grid, shadow catcher) built INTO each
 * scene's root so suspend/dispose covers it (spec §4.1) — the persistent
 * SceneLayer owns none of the world. Its colours are the theme's tokens, read
 * as the scene is built (src/styles.css).
 */
export function buildStage(): THREE.Group {
  const stage = new THREE.Group()
  stage.name = 'stage'

  const hemi = new THREE.HemisphereLight(sceneColor('--light-sky'), sceneColor('--light-ground'), 0.9)
  const key = new THREE.DirectionalLight(sceneColor('--light-key'), 2.2)
  key.position.set(2.5, 4, 1.5)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.camera.near = 0.5
  key.shadow.camera.far = 12
  key.shadow.camera.left = -3
  key.shadow.camera.right = 3
  key.shadow.camera.top = 3
  key.shadow.camera.bottom = -3
  key.shadow.bias = -0.0002
  key.shadow.normalBias = 0.02
  stage.add(hemi, key)

  const grid = new THREE.GridHelper(5, 25, sceneColor('--grid'), sceneColor('--grid-minor'))
  stage.add(grid)

  // shadow catcher just below the grid to avoid z-fighting
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 10),
    new THREE.ShadowMaterial({ color: sceneColor('--ground-shadow'), opacity: 0.35 }),
  )
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.001
  ground.receiveShadow = true
  stage.add(ground)

  return stage
}
