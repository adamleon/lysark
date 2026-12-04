import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LookEntry, LookRun } from '../looks'
import { isLit, seeThrough } from './lit'

/**
 * Outlines (docs/looks.md): a line around each solid thing in the scene,
 * as in a drawing. While a frame draws, each mesh that gets one has a hull as
 * a child: its shape with the faces turned inside out, pushed out a fixed
 * width on screen, in the outline's colour. Only the hull's back shows, so
 * the thing itself covers the hull but at its edges, where the line is. The
 * hulls are taken off again before the draw returns.
 */

/** the line's width as a share of the view's height: 2 px on the 1600 × 900 stage, and as wide on any screen */
const WIDTH = 2 / 900

const vertexShader = /* glsl */ `
uniform float width;
void main() {
  vec4 clip = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
  // the way the point moves on screen as it moves along its normal (the derivative of
  // clip.xy / clip.w, times clip.w squared), exact off the middle of the view too; behind the
  // eye (clip.w below 0) that points the other way, and the near plane, which cuts a face
  // reaching behind the camera, would make the push there many pixels wide, so it is turned back
  vec4 along = projectionMatrix * vec4( normalize( normalMatrix * normal ), 0.0 );
  vec2 direction = ( along.xy * clip.w - clip.xy * along.w ) * sign( clip.w );
  // in pixels, where a unit across is the view's width over its height (from the projection)
  // times one down, so the push is as wide whichever way it points; then back
  float aspect = projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ];
  vec2 screen = direction * vec2( aspect, 1.0 );
  float size = length( screen );
  if ( size > 1e-6 ) clip.xy += screen / size * vec2( 1.0 / aspect, 1.0 ) * width * 2.0 * clip.w;
  gl_Position = clip;
}
`

const fragmentShader = /* glsl */ `
uniform vec3 color;
void main() {
  gl_FragColor = vec4( color, 1.0 );
  #include <colorspace_fragment>
}
`

/**
 * a mesh that gets an outline: drawn as it is (not skinned, morphed,
 * instanced or batched), with lit, opaque, solid materials of one side only.
 * A see-through thing (the ghost robot, or glass, whose picture of the stage
 * behind it three draws the hull into), a cut-out one (a sign), a wireframe
 * (only its lines cover the hull) or a flat one seen from both sides would
 * show its hull through it. A batched mesh's hull would be its geometries
 * packed together at its origin, not its instances.
 */
export function outlined(mesh: THREE.Mesh): boolean {
  const moved = mesh as Partial<THREE.SkinnedMesh & THREE.InstancedMesh & THREE.BatchedMesh>
  if (moved.isSkinnedMesh || moved.isInstancedMesh || moved.isBatchedMesh) return false
  const geometry = mesh.geometry
  if (!geometry.getAttribute('position') || geometry.morphAttributes.position) return false
  const materials = [mesh.material].flat()
  return (
    materials.length > 0 &&
    materials.every(
      (m) =>
        isLit(m) &&
        m.visible &&
        !m.transparent &&
        !seeThrough(m) &&
        !m.wireframe &&
        m.alphaTest === 0 &&
        !m.alphaHash &&
        m.alphaMap === null &&
        m.side === THREE.FrontSide,
    )
  )
}

/**
 * The hull's normals, one for each welded corner: the faces' own normals at
 * the corner, each weighted by the face's angle there. A box's corner then
 * points out evenly between its three faces whatever its size. Weighting by
 * area (three.js's computeVertexNormals) leans it to whichever faces have more
 * triangle area at the corner: a face split in two triangles counts twice at
 * the two corners its triangles share, a long box's long sides outweigh its
 * ends, and a cylinder's cap, a fan of thin triangles, counts for little at its
 * rim.
 *
 * A face that fills a crack (below) counts only at a corner that has no other
 * face: a CAD model's sliver has nearly 180° at its middle corner, and its
 * normal, which the rounding of its corners sets, would turn that corner any
 * way at all.
 *
 * `stretch` is the mesh's world matrix without its size, when it stretches
 * the shape unevenly (a URDF's box or cylinder is a unit one, scaled): the
 * angles are taken on the shape as it is seen, stretched, and each normal is
 * stored so that the shader's normal matrix, which undoes the stretch, gives
 * it back.
 */
function cornerNormals(shape: THREE.BufferGeometry, stretch: THREE.Matrix3 | null): THREE.BufferAttribute {
  const position = shape.getAttribute('position')
  const index = shape.getIndex()!
  const sums = new Float32Array(position.count * 3)
  // the shape's size, unstretched (its box's diagonal): what a crack's needle is thin next to,
  // wherever the model's origin is
  const size = new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute).getSize(new THREE.Vector3()).length()
  const slivers = new Float32Array(position.count * 3)
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const ids = [0, 0, 0]
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  const face = new THREE.Vector3()
  const toNext = new THREE.Vector3()
  const toLast = new THREE.Vector3()
  for (let t = 0; t + 2 < index.count; t += 3) {
    for (let k = 0; k < 3; k++) {
      ids[k] = index.getX(t + k)
      corners[k].fromBufferAttribute(position, ids[k])
    }
    // taken unstretched (a stretched unit box's faces fill no crack): flat, its height under a
    // ten-thousandth of its longest side, and then whether it fills a crack
    const longest = Math.max(corners[0].distanceToSquared(corners[1]), corners[1].distanceToSquared(corners[2]), corners[2].distanceToSquared(corners[0]))
    const twiceArea = face.crossVectors(ab.subVectors(corners[1], corners[0]), ac.subVectors(corners[2], corners[0])).length()
    const filler = twiceArea < 1e-4 * longest && fillsACrack(corners, twiceArea / Math.sqrt(longest), size)
    if (stretch) for (const corner of corners) corner.applyMatrix3(stretch)
    face.crossVectors(ab.subVectors(corners[1], corners[0]), ac.subVectors(corners[2], corners[0]))
    // a face the weld folded to a line or a point has no normal
    if (face.lengthSq() === 0) continue
    face.normalize()
    const into = filler ? slivers : sums
    for (let k = 0; k < 3; k++) {
      const angle = toNext.subVectors(corners[(k + 1) % 3], corners[k]).angleTo(toLast.subVectors(corners[(k + 2) % 3], corners[k]))
      into[3 * ids[k]] += face.x * angle
      into[3 * ids[k] + 1] += face.y * angle
      into[3 * ids[k] + 2] += face.z * angle
    }
  }
  const back = stretch?.clone().transpose()
  const normal = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    normal.fromArray(sums, 3 * i)
    if (normal.lengthSq() === 0) normal.fromArray(slivers, 3 * i)
    if (back) normal.applyMatrix3(back)
    normal.normalize().toArray(sums, 3 * i)
  }
  return new THREE.BufferAttribute(sums, 3)
}

/**
 * whether a flat face, `height` under a ten-thousandth of its longest side,
 * fills a crack rather than being a thin part's side, told by its largest
 * angle, across from its longest side. Over 150°, a sliver, its third corner
 * along that side, does whatever its size (a CAD model's are mostly near
 * 180°). At 150° or under, a needle, its third corner near an end (a thin
 * cylinder's sides are needles, two corners near 90°), does only when it is
 * under 3e-5 of the shape's `size`, thinner than any part a lecture shows:
 * the KUKA's needles are all under 1.5e-5 of their mesh's size. A scene
 * file's rod, 48 sides, then keeps its line along its length up to about
 * 2,200 times as long as it is wide, wherever it is in its model; leaving
 * every flat face out lost it past about 650 times (a shaft of 128 sides past
 * 245).
 */
function fillsACrack(corners: THREE.Vector3[], height: number, size: number): boolean {
  if (height < 3e-5 * size) return true
  // the largest angle, across from the longest side
  const sides = [0, 1, 2].map((k) => corners[(k + 1) % 3].distanceToSquared(corners[(k + 2) % 3]))
  const k = sides.indexOf(Math.max(...sides))
  const toNext = corners[(k + 1) % 3].clone().sub(corners[k])
  const toLast = corners[(k + 2) % 3].clone().sub(corners[k])
  return toNext.angleTo(toLast) > (150 * Math.PI) / 180
}

/** how unevenly a mesh is stretched: a key for its hull shape, and the matrix that stretches it */
export interface Stretch {
  key: string
  stretch: THREE.Matrix3 | null
}

/**
 * how unevenly a mesh's world matrix stretches it: '' and null for an even
 * scale, which nearly every mesh has; else the matrix, without its size, and
 * as key the part of it a turn doesn't change (the matrix's transpose times
 * it: each axis's length and the angles between the axes), so a mesh that
 * turns keeps its key and its shape
 */
export function stretchOf(mesh: THREE.Object3D): Stretch {
  const linear = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld)
  const e = linear.elements
  const dot = (i: number, j: number) => e[3 * i] * e[3 * j] + e[3 * i + 1] * e[3 * j + 1] + e[3 * i + 2] * e[3 * j + 2]
  const size = (dot(0, 0) + dot(1, 1) + dot(2, 2)) / 3
  // an axis squashed to nothing: the mesh is flat, or not there, and nothing shows its line
  if (!(dot(0, 0) > 0 && dot(1, 1) > 0 && dot(2, 2) > 0) || !Number.isFinite(size)) return { key: '', stretch: null }
  const product = [dot(0, 0), dot(1, 1), dot(2, 2), dot(0, 1), dot(0, 2), dot(1, 2)].map((value) => value / size)
  if (product.every((value, i) => Math.abs(value - (i < 3 ? 1 : 0)) < 1e-3)) return { key: '', stretch: null }
  // a mirrored mesh (a URDF's left part as its right one, scaled by -1) turns its faces' corners
  // the other way round, so their normals would point in; turned all the way round as well it
  // keeps them, and stretches as before (the key is the same)
  const turn = linear.determinant() < 0 ? -1 : 1
  // each to a thousandth of itself, however thin the axis (a plate 0.5 mm thick and one 3.5 mm
  // thick are two stretches), as whole numbers, so a -0.0004 is the same as 0.0004
  const lengths = [0, 1, 2].map((i) => Math.round(Math.log(dot(i, i) / size) * 1000))
  const angles = [
    [0, 1],
    [0, 2],
    [1, 2],
  ].map(([i, j]) => Math.round((dot(i, j) / Math.sqrt(dot(i, i) * dot(j, j))) * 1000))
  return { key: [...lengths, ...angles].join(' '), stretch: linear.multiplyScalar(turn / Math.sqrt(size)) }
}

const EVEN: Stretch = { key: '', stretch: null }

/**
 * each geometry's hull shapes, one for each way its meshes stretch it (one,
 * nearly always): its positions alone, welded where they meet, with the
 * corners' normals above, so the hull pushes out in one piece instead of
 * splitting at a hard edge. Kept as long as the geometry is, for the scene's
 * next run: a run frees the hulls' GPU buffers, not these. Each geometry's
 * stretches in the order they were last asked for.
 */
const shapes = new WeakMap<THREE.BufferGeometry, Map<string, { version: number; shape: THREE.BufferGeometry }>>()
/**
 * the stretches kept for one geometry, more while the hulls draw more: a mesh
 * stretched anew each frame would otherwise add one each frame
 */
const STRETCHES = 4

/**
 * the hull shape of a geometry drawn with this stretch, from the cache unless
 * its positions changed; `drawing`, the shapes the hulls draw, which making a
 * shape never pushes out of the cache
 */
export function hullShape(
  geometry: THREE.BufferGeometry,
  { key, stretch }: Stretch = EVEN,
  drawing: ReadonlySet<THREE.BufferGeometry> = new Set(),
): THREE.BufferGeometry {
  const position = geometry.getAttribute('position')
  const version = (position as Partial<THREE.BufferAttribute>).version ?? 0
  let kept = shapes.get(geometry)
  if (!kept) shapes.set(geometry, (kept = new Map()))
  const cached = kept.get(key)
  if (cached && cached.version === version) {
    kept.delete(key)
    kept.set(key, cached)
    return cached.shape
  }
  // a plain copy of the positions: a model's may be interleaved or packed into integers
  const array = new Float32Array(position.count * 3)
  for (let i = 0; i < position.count; i++) {
    array[3 * i] = position.getX(i)
    array[3 * i + 1] = position.getY(i)
    array[3 * i + 2] = position.getZ(i)
  }
  const positions = new THREE.BufferGeometry()
  positions.setAttribute('position', new THREE.BufferAttribute(array, 3))
  if (geometry.index) positions.setIndex(geometry.index)
  const shape = mergeVertices(positions)
  shape.setAttribute('normal', cornerNormals(shape, stretch))
  cached?.shape.dispose()
  kept.delete(key)
  kept.set(key, { version, shape })
  // past the limit, the stretch asked for longest ago goes, but not one a hull draws
  for (const [old, entry] of kept) {
    if (kept.size <= STRETCHES) break
    if (old === key || drawing.has(entry.shape)) continue
    entry.shape.dispose()
    kept.delete(old)
  }
  return shape
}

function start(ctx: { root: THREE.Object3D; color(token: string): string }): LookRun {
  const material = new THREE.ShaderMaterial({
    name: 'look-outline',
    uniforms: { color: { value: new THREE.Color(ctx.color('--outline')) }, width: { value: WIDTH } },
    vertexShader,
    fragmentShader,
    side: THREE.BackSide,
    toneMapped: false,
    // a little further from the eye than it is: in a crease the hull's inside comes close to the
    // surface, and without this shows through it in specks (the KUKA's lettering and bolts)
    polygonOffset: true,
    polygonOffsetFactor: 1,
    polygonOffsetUnits: 4,
  })
  /** each outlined mesh's hull, made once */
  const hulls = new Map<THREE.Mesh, THREE.Mesh>()

  function hullOf(mesh: THREE.Mesh, drawing: Set<THREE.BufferGeometry>): THREE.Mesh {
    const shape = hullShape(mesh.geometry, stretchOf(mesh), drawing)
    drawing.add(shape)
    let hull = hulls.get(mesh)
    if (!hull) {
      hull = new THREE.Mesh(shape, material)
      hull.name = 'look-outline'
      // pushed out on screen, past the bounds three.js would cull it by
      hull.frustumCulled = false
      hulls.set(mesh, hull)
    }
    hull.geometry = shape
    return hull
  }

  /** the hull shapes the hulls draw: two hulls share one when their meshes share a geometry and stretch */
  const drawn = () => new Set([...hulls.values()].map((hull) => hull.geometry))

  return {
    render(frame) {
      // where each mesh is as this frame draws it, for its stretch: three.js works that out
      // inside the draw, and a scene's first frame has had none before it
      ctx.root.updateWorldMatrix(true, true)
      const meshes: THREE.Mesh[] = []
      ctx.root.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (mesh.isMesh && outlined(mesh)) meshes.push(mesh)
      })
      const before = drawn()
      // the shapes last frame drew and this one does: a mesh that comes later in the scene, or
      // one stretched anew, doesn't push out a shape a hull draws
      const drawing = new Set(before)
      const added: Array<[THREE.Mesh, THREE.Mesh]> = []
      try {
        for (const mesh of meshes) {
          const hull = hullOf(mesh, drawing)
          mesh.add(hull)
          added.push([mesh, hull])
        }
        frame.draw()
      } finally {
        for (const [mesh, hull] of added) mesh.remove(hull)
        // a mesh the scene no longer has, or that no longer gets an outline: its hull goes too
        const kept = new Set(meshes)
        for (const mesh of hulls.keys()) if (!kept.has(mesh)) hulls.delete(mesh)
        // and the GPU buffers of a hull shape no hull draws any more
        const now = drawn()
        for (const shape of before) if (!now.has(shape)) shape.dispose()
      }
    },
    dispose() {
      for (const shape of drawn()) shape.dispose()
      hulls.clear()
      material.dispose()
    },
  }
}

export const outline: LookEntry = { name: 'outline', start }
