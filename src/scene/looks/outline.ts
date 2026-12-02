import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import type { LookEntry, LookRun } from '../looks'
import { isLit } from './lit'

/**
 * Outlines (docs/looks.md): a dark line around each solid thing in the scene,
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
  // the normal's direction on screen, pushed out by the width, the same at any distance
  vec2 direction = ( projectionMatrix * vec4( normalize( normalMatrix * normal ), 0.0 ) ).xy;
  float size = length( direction );
  if ( size > 1e-6 ) {
    // the view's width over its height, from the projection, so the line is as wide across as down
    float aspect = projectionMatrix[ 1 ][ 1 ] / projectionMatrix[ 0 ][ 0 ];
    clip.xy += direction / size * vec2( 1.0 / aspect, 1.0 ) * width * 2.0 * clip.w;
  }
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
 * a mesh that gets an outline: drawn as it is (not skinned, morphed or
 * instanced), with lit, opaque materials of one side only. A see-through
 * thing (the ghost robot), a cut-out one (a sign) or a flat one seen from
 * both sides would show its hull through it.
 */
export function outlined(mesh: THREE.Mesh): boolean {
  if ((mesh as Partial<THREE.SkinnedMesh>).isSkinnedMesh || (mesh as Partial<THREE.InstancedMesh>).isInstancedMesh) return false
  const geometry = mesh.geometry
  if (!geometry.getAttribute('position') || geometry.morphAttributes.position) return false
  const materials = [mesh.material].flat()
  return (
    materials.length > 0 &&
    materials.every(
      (m) =>
        isLit(m) && m.visible && !m.transparent && m.alphaTest === 0 && !m.alphaHash && m.alphaMap === null && m.side === THREE.FrontSide,
    )
  )
}

/**
 * each geometry's hull shape, made once: its positions alone, welded where
 * they meet, with normals averaged over the faces that share a corner, so the
 * hull pushes out in one piece instead of splitting at a hard edge. Kept as
 * long as the geometry is, for the scene's next run: a run frees the hulls'
 * GPU buffers, not these.
 */
const shapes = new WeakMap<THREE.BufferGeometry, { version: number; shape: THREE.BufferGeometry }>()

/** the hull shape of a geometry, from the cache unless its positions changed */
export function hullShape(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const position = geometry.getAttribute('position')
  const version = (position as Partial<THREE.BufferAttribute>).version ?? 0
  const cached = shapes.get(geometry)
  if (cached && cached.version === version) return cached.shape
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
  shape.computeVertexNormals()
  cached?.shape.dispose()
  shapes.set(geometry, { version, shape })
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

  function hullOf(mesh: THREE.Mesh): THREE.Mesh {
    let hull = hulls.get(mesh)
    if (!hull) {
      hull = new THREE.Mesh(hullShape(mesh.geometry), material)
      hull.name = 'look-outline'
      // pushed out on screen, past the bounds three.js would cull it by
      hull.frustumCulled = false
      hulls.set(mesh, hull)
    }
    hull.geometry = hullShape(mesh.geometry)
    return hull
  }

  /** the hull shapes the hulls draw: two hulls share one when their meshes share a geometry */
  const drawn = () => new Set([...hulls.values()].map((hull) => hull.geometry))

  return {
    render(frame) {
      const meshes: THREE.Mesh[] = []
      ctx.root.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (mesh.isMesh && outlined(mesh)) meshes.push(mesh)
      })
      const before = drawn()
      const added: Array<[THREE.Mesh, THREE.Mesh]> = []
      try {
        for (const mesh of meshes) {
          const hull = hullOf(mesh)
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
