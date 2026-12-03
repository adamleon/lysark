import type * as THREE from 'three'

/**
 * Frees every GPU resource under a scene root: geometries, materials, the
 * textures the materials and objects hold, an instanced mesh's own buffers,
 * and shadow maps. The CPU-side graph survives — typed arrays and image
 * sources stay usable, and three.js re-uploads lazily on the next render. Used
 * both for suspend (GPU-only, spec §4.1 v1 shortcut) and inside full teardown.
 *
 * What it finds (docs/course-scenes.md, "Freed and counted"): whatever draws
 * a geometry with a material (meshes, instanced, skinned and batched ones too;
 * lines; points; sprites), with the materials a mesh's shadow draws with (customDepthMaterial,
 * customDistanceMaterial); any texture-valued property of a material (map,
 * normalMap, … and whatever else a material type adds), a ShaderMaterial
 * uniform's texture, also in an array or a struct; the textures an object
 * holds itself (an instanced mesh's morph texture, a batched mesh's, a spot
 * light's map) and a skeleton's bone texture; an instanced mesh's matrices and
 * colours; a light's shadow map. What isn't in the graph, such as a render
 * target a scene keeps for itself, it can't find: lysark check counts the
 * WebGL objects left on a slide without a scene, and fails on it.
 *
 * Each geometry, material and texture is freed once, however many objects or
 * materials share it. One whose dispose() throws (a scene's own material, say)
 * doesn't stop the others: the first error is thrown once all are freed.
 */
export function disposeSceneGraph(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  const instanced: THREE.InstancedMesh[] = []
  const errors: unknown[] = []
  const free = (dispose: () => void) => {
    try {
      dispose()
    } catch (error) {
      errors.push(error)
    }
  }
  root.traverse((obj) => {
    // whatever draws a geometry with a material
    const drawn = obj as THREE.Mesh
    if (drawn.isMesh || (obj as THREE.Line).isLine || (obj as THREE.Points).isPoints || (obj as THREE.Sprite).isSprite) {
      if (drawn.geometry) geometries.add(drawn.geometry)
      const material = drawn.material
      for (const m of Array.isArray(material) ? material : [material]) if (m) materials.add(m)
      // the materials its shadow draws with, if it has its own
      for (const m of [drawn.customDepthMaterial, drawn.customDistanceMaterial]) if (m) materials.add(m)
    }
    // an instanced mesh's own buffers (its matrices and colours), which three frees when the mesh says it is disposed
    if ((obj as THREE.InstancedMesh).isInstancedMesh) instanced.push(obj as THREE.InstancedMesh)
    // a skinned mesh's bones, which three keeps as a texture
    const boneTexture = (obj as THREE.SkinnedMesh).skeleton?.boneTexture
    if (boneTexture) textures.add(boneTexture)
    // the textures it holds itself: an instanced mesh's morph texture, a batched mesh's, a spot light's map
    for (const value of Object.values(obj)) if (isTexture(value)) textures.add(value)
    const light = obj as THREE.DirectionalLight
    if (light.isLight && light.shadow) {
      free(() => light.shadow.dispose())
      // three only reallocates the shadow render target when map is null
      light.shadow.map = null
    }
  })
  for (const material of materials) {
    for (const value of Object.values(material)) if (isTexture(value)) textures.add(value)
    const uniforms = (material as THREE.ShaderMaterial).uniforms
    if (uniforms) for (const uniform of Object.values(uniforms)) texturesIn(uniform?.value, textures)
  }
  for (const geometry of geometries) free(() => geometry.dispose())
  for (const material of materials) free(() => material.dispose())
  for (const texture of textures) free(() => texture.dispose())
  // not InstancedMesh.dispose(), which also drops its morph texture from the CPU graph
  for (const mesh of instanced) free(() => mesh.dispatchEvent({ type: 'dispose' }))
  if (errors.length > 0) throw errors[0]
}

/**
 * Deletes the WebGL texture of each point light's shadow depth under `root`,
 * which three.js 0.185 never deletes: WebGLTextures makes a CubeDepthTexture's
 * texture itself (setupDepthTexture), outside the bookkeeping its
 * deallocateTexture looks in, so disposing the shadow map leaves the texture
 * on the GPU, a new one each time the scene is shown. The scene manager calls
 * this just before the sweep, which disposes the shadow map; only the
 * renderer knows the texture. lysark check counts the WebGL textures, so a
 * three.js that frees it itself, or makes it otherwise, shows there.
 */
export function freePointShadowDepths(root: THREE.Object3D, renderer: Pick<THREE.WebGLRenderer, 'properties' | 'getContext'>): void {
  root.traverse((obj) => {
    const depth = (obj as THREE.PointLight).shadow?.map?.depthTexture as (THREE.Texture & { isCubeDepthTexture?: boolean }) | null | undefined
    if (!depth?.isCubeDepthTexture || !renderer.properties.has(depth)) return
    const texture = (renderer.properties.get(depth) as { __webglTexture?: WebGLTexture }).__webglTexture
    if (texture) renderer.getContext().deleteTexture(texture)
  })
}

function isTexture(value: unknown): value is THREE.Texture {
  return (value as THREE.Texture | null)?.isTexture === true
}

/**
 * the textures in a uniform's value: the texture itself, or in an array of
 * them (a sampler array), or in a struct or an array of structs, as three's
 * uniforms can be; not deeper, nor inside three's own value types
 */
function texturesIn(value: unknown, into: Set<THREE.Texture>, depth = 0): void {
  if (isTexture(value)) {
    into.add(value)
    return
  }
  if (depth >= 2 || value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) texturesIn(item, into, depth + 1)
    return
  }
  // a plain object is a struct; a Vector3, Color or Matrix4 holds no texture
  if (Object.getPrototypeOf(value) !== Object.prototype) return
  for (const item of Object.values(value)) texturesIn(item, into, depth + 1)
}
