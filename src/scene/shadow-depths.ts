import * as THREE from 'three'

/**
 * The materials three.js's shadow map draws casters with, which only it holds
 * (WebGLShadowMap, three.js 0.185): one for most casters, one for those a
 * point light's shadow takes, and a copy for each cut-out material. It gives
 * the one drawing a caster that caster's texture (`map`). But three builds a
 * material's shader anew only when the material's version changes, not its
 * texture, and keeps the last texture in its uniforms when a caster has none.
 * So once a scene's textured mesh has cast a shadow, a later scene's caster is
 * drawn with a shader that reads that texture, and three loads it onto the
 * GPU again after the sweep freed it, for good: lysark check found one texture
 * left after the test course's parts scene, whose model casts a shadow.
 *
 * The shadow map draws every caster through the renderer's renderBufferDirect
 * with no scene (null), whatever the caster: watchShadowDepths has the
 * renderer tell this module each depth or distance material it draws one with
 * there, but a caster's own (`customDepthMaterial`, `customDistanceMaterial`),
 * which are the scene's and swept with it. freeShadowDepths, just before the
 * sweep, frees them, and three builds each afresh at the next shadow it draws,
 * with no texture.
 */
const depths = new Set<THREE.Material>()
const watched = new WeakSet<THREE.WebGLRenderer>()

const isShadowDepth = (material: THREE.Material) =>
  (material as THREE.MeshDepthMaterial).isMeshDepthMaterial === true || (material as THREE.MeshDistanceMaterial).isMeshDistanceMaterial === true

/** has the renderer tell this module each material its shadow map draws a caster with (once for each; the scene layer calls it) */
export function watchShadowDepths(renderer: THREE.WebGLRenderer): void {
  if (watched.has(renderer)) return
  watched.add(renderer)
  const draw = renderer.renderBufferDirect
  renderer.renderBufferDirect = function (this: THREE.WebGLRenderer, ...args: Parameters<THREE.WebGLRenderer['renderBufferDirect']>) {
    const [, scene, , material, object] = args
    // the shadow map's draws have no scene; the main pass, and a scene of the engine's, give theirs
    if (scene === null && isShadowDepth(material) && material !== object.customDepthMaterial && material !== object.customDistanceMaterial) {
      depths.add(material)
    }
    draw.apply(this, args)
  }
}

/**
 * frees the materials the shadow map has drawn casters with since it last ran,
 * and lets go of the textures they were given: the scene manager calls it just
 * before the sweep (src/engine/scene-manager.ts). Each is freed though one
 * before it throws, and the first error is thrown after
 */
export function freeShadowDepths(): void {
  let first: unknown
  let threw = false
  try {
    for (const material of depths) {
      try {
        const depth = material as THREE.MeshDepthMaterial
        depth.map = null
        depth.alphaMap = null
        depth.displacementMap = null
        material.dispose()
      } catch (error) {
        if (!threw) first = error
        threw = true
      }
    }
  } finally {
    depths.clear()
  }
  if (threw) throw first
}
