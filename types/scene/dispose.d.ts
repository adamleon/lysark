// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type * as THREE from 'three';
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
export declare function disposeSceneGraph(root: THREE.Object3D): void;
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
export declare function freePointShadowDepths(root: THREE.Object3D, renderer: Pick<THREE.WebGLRenderer, 'properties' | 'getContext'>): void;
