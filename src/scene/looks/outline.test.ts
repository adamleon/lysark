import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { hullShape, outline, outlined, stretchOf } from './outline'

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

/**
 * each corner of a hull shape as the mesh draws it: where it is in the
 * geometry; and where it is from the mesh's middle, and the way it pushes out
 * (its normal through the normal matrix), along the mesh's own axes in the
 * world, turned and mirrored with it but not scaled
 */
function corners(shape: THREE.BufferGeometry, mesh?: THREE.Object3D) {
  const world = mesh?.matrixWorld ?? new THREE.Matrix4()
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  world.extractBasis(axes[0], axes[1], axes[2])
  for (const axis of axes) axis.normalize()
  const along = (v: THREE.Vector3) => new THREE.Vector3(v.dot(axes[0]), v.dot(axes[1]), v.dot(axes[2]))
  const middle = new THREE.Vector3().setFromMatrixPosition(world)
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(world)
  const position = shape.getAttribute('position') as THREE.BufferAttribute
  const normal = shape.getAttribute('normal') as THREE.BufferAttribute
  return Array.from({ length: position.count }, (_, i) => {
    const local = new THREE.Vector3().fromBufferAttribute(position, i)
    return {
      local,
      at: along(local.clone().applyMatrix4(world).sub(middle)),
      out: along(new THREE.Vector3().fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize()),
    }
  })
}
const EVENLY = 1 / Math.sqrt(3)

/** a box's corners as the mesh draws them each push out evenly between its three faces: all 8 */
function expectEven(list: ReturnType<typeof corners>, digits = 5) {
  expect(list).toHaveLength(8)
  for (const { at, out } of list) {
    expect(out.x * Math.sign(at.x)).toBeCloseTo(EVENLY, digits)
    expect(out.y * Math.sign(at.y)).toBeCloseTo(EVENLY, digits)
    expect(out.z * Math.sign(at.z)).toBeCloseTo(EVENLY, digits)
  }
}

/** the angle a cylinder's rim corners push out at, above its side (along its own axis), for each rim corner */
function rimAngles(shape: THREE.BufferGeometry, mesh: THREE.Object3D, radius = 1) {
  return corners(shape, mesh)
    .filter(({ local }) => Math.hypot(local.x, local.z) > 0.99 * radius)
    .map(({ out }) => Math.atan2(Math.abs(out.y), Math.hypot(out.x, out.z)))
}
/** where a cylinder of so many sides needs its rim to push: by its cap's angle there, π − 2π/n, against its side's π, the side's two faces 2π/n apart */
const rimFor = (sides: number) => Math.atan2(Math.PI - (2 * Math.PI) / sides, Math.PI * Math.cos(Math.PI / sides))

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
    // a wireframe, whose lines leave the hull showing between them
    expect(outlined(mesh(lit({ wireframe: true })))).toBe(false)
    // what isn't lit: a frame's axes; and a mesh with any material that isn't
    expect(outlined(mesh(new THREE.MeshBasicMaterial()))).toBe(false)
    expect(outlined(mesh([lit(), new THREE.MeshBasicMaterial()]))).toBe(false)
    expect(outlined(mesh([]))).toBe(false)
    // what three.js draws otherwise than as it stands
    expect(outlined(new THREE.SkinnedMesh(new THREE.BoxGeometry(), lit()))).toBe(false)
    expect(outlined(new THREE.InstancedMesh(new THREE.BoxGeometry(), lit(), 2))).toBe(false)
    // a batched mesh with a box in it: its geometry the boxes packed together, not where they stand
    const batched = new THREE.BatchedMesh(1, 24, 36, lit())
    batched.addInstance(batched.addGeometry(new THREE.BoxGeometry()))
    expect(outlined(batched)).toBe(false)
    // glass, which three draws from a picture of the stage behind it, with the hull in it
    expect(outlined(mesh(new THREE.MeshPhysicalMaterial({ transmission: 1 })))).toBe(false)
    expect(outlined(mesh(new THREE.MeshPhysicalMaterial({ transmission: 0 })))).toBe(true)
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
    expect(shape.index!.count).toBe(36)
    // each corner pushes out of its three faces evenly, so the hull pushes out in one piece
    expectEven(corners(shape))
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

  it("pushes a long box's corners and a cylinder's rim out by their faces' angles, not their areas", () => {
    // the pendulum's column: weighting by area leaned its corners to its long sides and left its
    // top almost no line
    expectEven(corners(hullShape(new THREE.BoxGeometry(0.1, 1.2, 0.1))))
    // the test lecture's part, a cylinder of 48 sides: by area its rim leaned to its side, 13° up
    const part = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 48), lit())
    const rims = rimAngles(hullShape(part.geometry), part, 0.035)
    expect(rims).toHaveLength(96)
    for (const rim of rims) expect(rim).toBeCloseTo(rimFor(48), 4)
  })

  it("leaves out a sliver filling a crack, unless a corner has nothing else", () => {
    // a CAD model's crack filled with a sliver: its middle corner, M, is also a real face's
    // corner, at 53°; the sliver's normal, set by a 1e-4 bump, points the other way. The bump is
    // 4.5e-5 of the shape's size (its box's diagonal, 2.24), over the 3e-5 under which any flat
    // face fills a crack, so only the sliver's 180° marks it
    const M = [0, 1e-4, 0]
    const positions = [[-1, 0, 0], M, [1, 0, 0], M, [0.5, 1, 0], [-0.5, 1, 0]].flat()
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
    const shape = hullShape(geometry)
    const at = (x: number, y: number) =>
      corners(shape).find(({ local }) => Math.abs(local.x - x) < 1e-6 && Math.abs(local.y - y) < 1e-6)!.out
    expect(at(0, 1e-4).toArray().map((v) => +v.toFixed(6))).toEqual([0, 0, 1])
    // the sliver's ends have no other face: it gives them a normal, not none
    expect(at(-1, 0).length()).toBeCloseTo(1, 6)
  })

  it("keeps a thin rod's sides, long thin faces, but not a needle folded into a crack", () => {
    // a scene file's rod 3 mm across and 2 m long: its sides' faces are needles, two corners at
    // 90°, under a ten-thousandth as wide as they are long, and its rim needs them
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 2, 48), lit())
    const rims = rimAngles(hullShape(rod.geometry), rod, 0.0015)
    expect(rims).toHaveLength(96)
    for (const rim of rims) expect(rim).toBeCloseTo(rimFor(48), 4)
    // a CAD model's shaft in millimetres, 4 by 1000, turned and moved inside the model
    const shaft = new THREE.CylinderGeometry(2, 2, 1000, 128)
    const turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.3, 0.7, 0.2))
    const middle = new THREE.Vector3(250, 400, -120)
    shaft.applyMatrix4(turn).translate(middle.x, middle.y, middle.z)
    const axis = new THREE.Vector3(0, 1, 0).applyMatrix4(turn)
    const shaftRims = corners(hullShape(shaft))
      .filter(({ local }) => local.clone().sub(middle).projectOnPlane(axis).length() > 1)
      .map(({ out }) => Math.asin(Math.abs(out.dot(axis))))
    expect(shaftRims).toHaveLength(256)
    for (const rim of shaftRims) expect(rim).toBeCloseTo(rimFor(128), 3)
    // a needle folded back over a face, as a CAD model's crack has: 0.7 µm wide in a shape 42 mm
    // across, 1.65e-5 of it, just over the KUKA's widest (1.45e-5), and under 3e-5, so it fills a
    // crack. A, its 90° corner, is the face's 45° one, and counted it would turn A's normal into
    // the face; far from the model's origin and near it alike
    for (const x of [1000, -15]) {
      const A = [x, 0, 0]
      const B = [x + 30, 0, 0]
      const positions = [A, B, [x + 30, 30, 0], A, [x, 0.0007, 0], B].flat()
      const folded = new THREE.BufferGeometry()
      folded.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3))
      const at = corners(hullShape(folded)).find(({ local }) => local.x === x && local.y === 0)!
      expect(at.out.toArray().map((v) => +v.toFixed(6)), `x ${x}`).toEqual([0, 0, 1])
    }
  })

  it('pushes a stretched mesh out as it is seen, stretched, and keeps its shape while it turns', () => {
    // a URDF's box: a unit box, scaled to the link's size
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const link = new THREE.Mesh(geometry, lit())
    link.scale.set(0.09, 0.09, 0.32)
    link.updateMatrixWorld()
    const stretch = stretchOf(link)
    expect(stretch.key).not.toBe('')
    const shape = hullShape(geometry, stretch)
    expect(shape).not.toBe(hullShape(geometry))
    expectEven(corners(shape, link))
    // the same link turned by its joint, and its parent's even scale, change nothing
    const joint = new THREE.Group()
    joint.rotation.set(0.4, -1.1, 0.7)
    joint.scale.setScalar(0.001)
    joint.add(link)
    const unturned = link.matrixWorld.clone()
    link.updateWorldMatrix(true, false)
    expect(link.matrixWorld.equals(unturned)).toBe(false)
    expect(stretchOf(link).key).toBe(stretch.key)
    expect(hullShape(geometry, stretchOf(link))).toBe(shape)
    expectEven(corners(shape, link))
    // a box made first under the turned joint: the same normals
    const turnedGeometry = new THREE.BoxGeometry(1, 1, 1)
    const turned = new THREE.Mesh(turnedGeometry, lit())
    turned.scale.copy(link.scale)
    joint.add(turned)
    turned.updateWorldMatrix(true, false)
    expectEven(corners(hullShape(turnedGeometry, stretchOf(turned)), turned))
    // a URDF's cylinder, as urdf-loader makes it (30 sides, turned on its own mesh, scaled):
    // the rim pushes out at 43.2°, where with the stretch left in the normals it was 8.9°
    // (6.3° by area), and the caps had almost no line
    const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 30), lit())
    cylinder.rotation.set(Math.PI / 2, 0, 0)
    cylinder.scale.set(0.05, 0.3, 0.05)
    cylinder.updateMatrixWorld()
    const rims = rimAngles(hullShape(cylinder.geometry, stretchOf(cylinder)), cylinder)
    expect(rims).toHaveLength(60)
    for (const rim of rims) expect(rim).toBeCloseTo(rimFor(30), 4)
    // the link mirrored, as a URDF's left part is its right one, its shape made first: out, and
    // the shape the link would have, which shares the key
    const left = new THREE.BoxGeometry(1, 1, 1)
    const mirrored = new THREE.Mesh(left, lit())
    mirrored.scale.set(-0.09, 0.09, 0.32)
    mirrored.updateMatrixWorld()
    expect(stretchOf(mirrored).key).toBe(stretch.key)
    const mirroredShape = hullShape(left, stretchOf(mirrored))
    expectEven(corners(mirroredShape, mirrored))
    expect([...mirroredShape.getAttribute('normal').array].map((x) => +x.toFixed(6))).toEqual(
      [...shape.getAttribute('normal').array].map((x) => +x.toFixed(6)),
    )
    // an even scale and a turn: no stretch, the one shape
    const even = new THREE.Mesh(geometry, lit())
    even.scale.setScalar(3)
    even.rotation.set(0.3, 0.2, 0.1)
    even.updateMatrixWorld()
    expect(stretchOf(even)).toEqual({ key: '', stretch: null })
    expect(hullShape(geometry, stretchOf(even))).toBe(hullShape(geometry))
    // and an even mirror: the normal matrix keeps the shape's normals out
    even.scale.set(-3, 3, 3)
    even.updateMatrixWorld()
    expect(stretchOf(even).key).toBe('')
    expectEven(corners(hullShape(geometry, stretchOf(even)), even))
  })

  it('tells two thin plates apart, however thin', () => {
    // one model's plate mesh used twice, 0.5 mm and 3.5 mm thick: each gets its own shape
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const plates = [0.0005, 0.0035].map((thickness) => {
      const plate = new THREE.Mesh(geometry, lit())
      plate.scale.set(0.2, 0.2, thickness)
      plate.updateMatrixWorld()
      return plate
    })
    const [thin, thick] = plates.map((plate) => hullShape(geometry, stretchOf(plate)))
    expect(thin).not.toBe(thick)
    expectEven(corners(thin, plates[0]), 3)
    expectEven(corners(thick, plates[1]), 3)
  })

  it('tells a sheared mesh from one with the same axis lengths', () => {
    // a part turned inside a model that a URDF's <mesh scale> stretches unevenly: its axes are as
    // long as the plain box's, but not at right angles, and it pushes out its own way
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const parent = new THREE.Group()
    parent.scale.set(1, 1, 0.2)
    const sheared = new THREE.Mesh(geometry, lit())
    sheared.rotation.x = Math.PI / 4
    parent.add(sheared)
    parent.updateMatrixWorld(true)
    const length = Math.hypot(Math.SQRT1_2, 0.2 * Math.SQRT1_2)
    const plain = new THREE.Mesh(geometry, lit())
    plain.scale.set(1, length, length)
    plain.updateMatrixWorld()
    expect(hullShape(geometry, stretchOf(sheared))).not.toBe(hullShape(geometry, stretchOf(plain)))
  })

  it('draws a stretched mesh with its stretched shape, on a scene\'s first frame too', () => {
    // no updateMatrixWorld: three.js works out where things are inside the draw
    const root = new THREE.Group()
    const joint = new THREE.Group()
    joint.rotation.set(0.4, -1.1, 0.7)
    root.add(joint)
    const geometry = new THREE.BoxGeometry(1, 1, 1)
    const link = new THREE.Mesh(geometry, lit())
    link.scale.set(0.09, 0.09, 0.32)
    joint.add(link)
    let drawn: THREE.BufferGeometry | undefined
    run(root).render({ draw: () => (drawn = hullsOf(link)[0].geometry) })
    expect(drawn).not.toBe(hullShape(geometry))
    root.updateMatrixWorld(true)
    expectEven(corners(drawn!, link))
  })

  it('draws the shape the mesh has now: stretched anew, or its positions changed', () => {
    const root = new THREE.Group()
    const geometry = new THREE.BoxGeometry()
    const mesh = new THREE.Mesh(geometry, lit())
    root.add(mesh)
    const look = run(root)
    const drawn = () => {
      let shape: THREE.BufferGeometry | undefined
      look.render({ draw: () => (shape = hullsOf(mesh)[0].geometry) })
      return shape!
    }
    const first = drawn()
    mesh.scale.set(1, 1, 3)
    const stretched = drawn()
    expect(stretched).not.toBe(first)
    expect(stretched).toBe(hullShape(geometry, stretchOf(mesh)))
    // and not the shape hullShape freed when the positions changed
    geometry.getAttribute('position').needsUpdate = true
    const moved = drawn()
    expect(moved).not.toBe(stretched)
    expect(moved).toBe(hullShape(geometry, stretchOf(mesh)))
  })

  it('keeps the four stretches last asked for, more while the hulls draw more, and frees the one asked for longest ago that no hull draws', () => {
    const geometry = new THREE.BoxGeometry()
    const mesh = new THREE.Mesh(geometry, lit())
    const shapeAt = (stretch: number) => {
      mesh.scale.set(1, 1, stretch)
      mesh.updateMatrixWorld()
      return hullShape(geometry, stretchOf(mesh))
    }
    const shapes = [2, 3, 4, 5].map(shapeAt)
    const freed = shapes.map((shape) => {
      const spy = vi.fn()
      shape.addEventListener('dispose', spy)
      return spy
    })
    // asked for again, the first is the newest: a fifth stretch frees the second
    expect(shapeAt(2)).toBe(shapes[0])
    shapeAt(6)
    expect(freed.map((spy) => spy.mock.calls.length)).toEqual([0, 1, 0, 0])

    // five meshes of one geometry, each stretched its own way: each frame draws the same five
    const root = new THREE.Group()
    const box = new THREE.BoxGeometry()
    // and one before them stretched anew each frame, as no lecture does yet: its new stretch is
    // made before the parts ask for theirs, so only last frame's shapes keep theirs in the cache
    const growing = new THREE.Mesh(box, lit())
    root.add(growing)
    for (const stretch of [2, 3, 4, 5, 6]) {
      const part = new THREE.Mesh(box, lit())
      part.scale.set(1, 1, stretch)
      root.add(part)
    }
    const look = run(root)
    const frames: THREE.BufferGeometry[][] = []
    const disposed = vi.fn()
    for (let i = 0; i < 8; i++) {
      growing.scale.set(1, 1, 10 + i)
      look.render({ draw: () => frames.push(root.children.slice(1).map((part) => hullsOf(part)[0].geometry)) })
      if (i === 0) for (const shape of frames[0]) shape.addEventListener('dispose', disposed)
    }
    for (const frame of frames) expect(frame).toEqual(frames[0])
    expect(new Set(frames[0]).size).toBe(5)
    expect(disposed).not.toHaveBeenCalled()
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
