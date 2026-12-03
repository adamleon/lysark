import * as THREE from 'three'

/**
 * The picture of the stage three.js draws a see-through material from. A
 * material whose `transmission` is above 0 (a MeshPhysicalMaterial's, or a
 * model's with KHR_materials_transmission) is drawn over a picture of what is
 * behind it: a render target the size of the view, which three.js 0.185 makes
 * on the GPU and keeps in its renderer's state for the scene and camera
 * (WebGLRenderer's renderTransmissionPass), for the rest of the page. The
 * sweep never finds it, as no object of the scene's holds it, and lysark check
 * found it left: 1 texture, 2 framebuffers, 3 renderbuffers.
 *
 * three gives the material that picture's texture as it draws it (its
 * `transmissionSamplerMap` uniform, WebGLMaterials.js), and the texture knows
 * its render target. watchTransmissionTargets has the renderer tell this
 * module each one, and freeTransmissionTargets, just before the sweep, frees
 * them; three makes the target on the GPU again when a scene next draws a
 * see-through material.
 */
const targets = new Set<THREE.RenderTarget>()
const watched = new WeakSet<THREE.WebGLRenderer>()

/** has the renderer tell this module each picture it draws a see-through material from (once for each; the scene layer calls it) */
export function watchTransmissionTargets(renderer: THREE.WebGLRenderer): void {
  if (watched.has(renderer)) return
  watched.add(renderer)
  const draw = renderer.renderBufferDirect
  renderer.renderBufferDirect = function (this: THREE.WebGLRenderer, ...args: Parameters<THREE.WebGLRenderer['renderBufferDirect']>) {
    draw.apply(this, args)
    const [, scene, , material] = args
    // a scene's own draw (the shadow map's have none) of a see-through material, whose uniform three has just set
    if (scene === null || !((material as THREE.MeshPhysicalMaterial).transmission > 0)) return
    const uniforms = (renderer.properties.get(material) as { uniforms?: Record<string, { value?: unknown } | undefined> }).uniforms
    const target = (uniforms?.transmissionSamplerMap?.value as THREE.Texture | null | undefined)?.renderTarget
    if (target) targets.add(target)
  }
}

/**
 * frees the pictures see-through materials were drawn from since it last ran:
 * the scene manager calls it just before the sweep (src/engine/scene-manager.ts).
 * Each is freed though one before it throws, and the first error is thrown after
 */
export function freeTransmissionTargets(): void {
  let first: unknown
  let threw = false
  try {
    for (const target of targets) {
      try {
        target.dispose()
      } catch (error) {
        if (!threw) first = error
        threw = true
      }
    }
  } finally {
    targets.clear()
  }
  if (threw) throw first
}
