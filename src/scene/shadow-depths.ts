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
 * three hands each to the object it draws, as onBeforeShadow's depthMaterial:
 * watchShadowDepths has every object tell this module, but one with an
 * onBeforeShadow of its own, which runs as ever. freeShadowDepths, just before
 * the sweep, frees them, and three builds each afresh at the next shadow it
 * draws, with no texture.
 */
const depths = new Set<THREE.Material>()
let watching = false

/** has three.js tell this module each material its shadow map draws a caster with (once; the scene layer calls it) */
export function watchShadowDepths(): void {
  if (watching) return
  watching = true
  const before = THREE.Object3D.prototype.onBeforeShadow
  THREE.Object3D.prototype.onBeforeShadow = function (this: THREE.Object3D, ...args: Parameters<THREE.Object3D['onBeforeShadow']>) {
    depths.add(args[5])
    before.apply(this, args)
  }
}

/**
 * frees the materials the shadow map has drawn casters with since it last ran,
 * and lets go of the textures they were given: the scene manager calls it just
 * before the sweep (src/engine/scene-manager.ts)
 */
export function freeShadowDepths(): void {
  for (const material of depths) {
    const depth = material as THREE.MeshDepthMaterial
    depth.map = null
    depth.alphaMap = null
    depth.displacementMap = null
    material.dispose()
  }
  depths.clear()
}
