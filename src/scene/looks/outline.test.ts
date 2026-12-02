import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { hullShape, outline, outlined } from './outline'

const lit = (options: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial(options)

/** a scene with things that get an outline (two sharing a geometry) and things that don't */
function scene() {
  const root = new THREE.Group()
  const box = new THREE.BoxGeometry()
  const meshes = {
    box: new THREE.Mesh(box, lit()),
    twin: new THREE.Mesh(box, new THREE.MeshLambertMaterial()),
    phong: new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshPhongMaterial()),
    ghost: new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.36 })),
    axis: new THREE.Mesh(new THREE.ConeGeometry(), new THREE.MeshBasicMaterial()),
  }
  meshes.phong.visible = false
  root.add(meshes.box, meshes.ghost, meshes.axis)
  meshes.box.add(meshes.twin)
  meshes.box.add(meshes.phong)
  return { root, meshes }
}

const run = (root: THREE.Object3D) => outline.start({ root, color: (token) => (token === '--outline' ? '#102030' : '#ff00ff') })
const hullsOf = (node: THREE.Object3D) => node.children.filter((child) => child.name === 'look-outline') as THREE.Mesh[]

describe('the outline look', () => {
  it('outlines a lit, opaque thing with one side, and nothing it would show through', () => {
    const mesh = (material: THREE.Material | THREE.Material[]) => new THREE.Mesh(new THREE.BoxGeometry(), material)
    expect(outlined(mesh(lit()))).toBe(true)
    expect(outlined(mesh(new THREE.MeshPhongMaterial()))).toBe(true)
    expect(outlined(mesh([lit(), new THREE.MeshLambertMaterial()]))).toBe(true)
    // the ghost robot, a cut-out sign, a flat thing seen from both sides, a hidden material
    expect(outlined(mesh(lit({ transparent: true })))).toBe(false)
    expect(outlined(mesh(lit({ alphaTest: 0.5 })))).toBe(false)
    expect(outlined(mesh(lit({ alphaHash: true })))).toBe(false)
    expect(outlined(mesh(lit({ alphaMap: new THREE.Texture() })))).toBe(false)
    expect(outlined(mesh(lit({ side: THREE.DoubleSide })))).toBe(false)
    expect(outlined(mesh(lit({ visible: false })))).toBe(false)
    // what isn't lit: a frame's axes; and a mesh with any material that isn't
    expect(outlined(mesh(new THREE.MeshBasicMaterial()))).toBe(false)
    expect(outlined(mesh([lit(), new THREE.MeshBasicMaterial()]))).toBe(false)
    expect(outlined(mesh([]))).toBe(false)
    // what three.js draws otherwise than as it stands
    expect(outlined(new THREE.SkinnedMesh(new THREE.BoxGeometry(), lit()))).toBe(false)
    expect(outlined(new THREE.InstancedMesh(new THREE.BoxGeometry(), lit(), 2))).toBe(false)
    const morphed = new THREE.BoxGeometry()
    morphed.morphAttributes.position = [morphed.getAttribute('position').clone()]
    expect(outlined(new THREE.Mesh(morphed, lit()))).toBe(false)
  })

  it('gives each outlined mesh a hull while the frame draws, and takes it off after', () => {
    const { root, meshes } = scene()
    const look = run(root)
    let during: Record<string, THREE.Mesh[]> = {}
    look.render({ draw: () => (during = Object.fromEntries(Object.entries(meshes).map(([name, mesh]) => [name, hullsOf(mesh)]))) })
    // a hidden mesh too, so its hull isn't made again when it shows
    for (const name of ['box', 'twin', 'phong']) expect(during[name], name).toHaveLength(1)
    for (const name of ['ghost', 'axis']) expect(during[name], name).toHaveLength(0)
    const hull = during.box[0]
    const material = hull.material as THREE.ShaderMaterial
    expect(material.side).toBe(THREE.BackSide)
    expect(material.toneMapped).toBe(false)
    expect(material.polygonOffset && material.polygonOffsetFactor > 0 && material.polygonOffsetUnits > 0).toBe(true)
    expect((material.uniforms.color.value as THREE.Color).getHexString()).toBe('102030')
    expect(material.uniforms.width.value).toBeCloseTo(2 / 900)
    expect(hull.castShadow).toBe(false)
    // one material for every hull, and one shape for two meshes of one geometry
    expect(during.phong[0].material).toBe(material)
    expect(during.twin[0].geometry).toBe(hull.geometry)
    for (const mesh of Object.values(meshes)) expect(hullsOf(mesh)).toHaveLength(0)
    expect(meshes.box.children).toEqual([meshes.twin, meshes.phong])
  })

  it('takes the hulls off when the draw throws', () => {
    const { root, meshes } = scene()
    expect(() =>
      run(root).render({
        draw: () => {
          throw new Error('context lost')
        },
      }),
    ).toThrow('context lost')
    for (const mesh of Object.values(meshes)) expect(hullsOf(mesh)).toHaveLength(0)
  })

  it("welds a geometry's corners into one hull shape with smooth normals, made once", () => {
    // a box has each corner three times, one for each face's own normal
    const box = new THREE.BoxGeometry()
    const shape = hullShape(box)
    expect(box.getAttribute('position').count).toBe(24)
    expect(shape.getAttribute('position').count).toBe(8)
    expect(shape.getAttribute('normal')).toBeDefined()
    expect(shape.index!.count).toBe(36)
    // each corner's normal points out of all three of its faces, so the hull pushes out in one piece
    for (let i = 0; i < 8; i++) {
      const corner = new THREE.Vector3().fromBufferAttribute(shape.getAttribute('position') as THREE.BufferAttribute, i)
      const normal = new THREE.Vector3().fromBufferAttribute(shape.getAttribute('normal') as THREE.BufferAttribute, i)
      expect([normal.x * corner.x, normal.y * corner.y, normal.z * corner.z].every((out) => out > 0), `corner ${i}`).toBe(true)
    }
    expect(hullShape(box)).toBe(shape)
    // made again when the positions change, and the old shape freed
    const freed = vi.fn()
    shape.addEventListener('dispose', freed)
    box.getAttribute('position').needsUpdate = true
    expect(hullShape(box)).not.toBe(shape)
    expect(freed).toHaveBeenCalledTimes(1)
    // a model's packed positions are read as numbers
    const packed = new THREE.BufferGeometry()
    packed.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Float32Array([0, 0, 0, 9, 1, 0, 0, 9, 0, 1, 0, 9]), 4), 3, 0))
    expect([...hullShape(packed).getAttribute('position').array]).toEqual([0, 0, 0, 1, 0, 0, 0, 1, 0])
  })

  it('frees the shape no hull draws any more, and everything it made when it stops, but nothing of the scene', () => {
    const { root, meshes } = scene()
    const look = run(root)
    let boxShape: THREE.BufferGeometry | undefined
    let sphereShape: THREE.BufferGeometry | undefined
    let material: THREE.Material | undefined
    look.render({
      draw: () => {
        boxShape = hullsOf(meshes.box)[0].geometry
        sphereShape = hullsOf(meshes.phong)[0].geometry
        material = hullsOf(meshes.box)[0].material as THREE.Material
      },
    })
    const boxFreed = vi.fn()
    const sphereFreed = vi.fn()
    boxShape!.addEventListener('dispose', boxFreed)
    sphereShape!.addEventListener('dispose', sphereFreed)
    // one of two meshes sharing the box goes: its shape stays for the other; the sphere's mesh goes
    meshes.twin.removeFromParent()
    meshes.phong.removeFromParent()
    look.render({ draw: () => undefined })
    expect(boxFreed).not.toHaveBeenCalled()
    expect(sphereFreed).toHaveBeenCalledTimes(1)

    const materialFreed = vi.fn()
    material!.addEventListener('dispose', materialFreed)
    const sceneFreed = vi.fn()
    meshes.box.geometry.addEventListener('dispose', sceneFreed)
    ;(meshes.box.material as THREE.Material).addEventListener('dispose', sceneFreed)
    look.dispose()
    expect(boxFreed).toHaveBeenCalledTimes(1)
    expect(materialFreed).toHaveBeenCalledTimes(1)
    expect(sceneFreed).not.toHaveBeenCalled()
  })
})
