import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { KEPT, toon } from './toon'

/** a scene with a mesh of each kind of material: lit (standard, Phong, Lambert, in an array) and not */
function scene() {
  const root = new THREE.Group()
  const box = new THREE.BoxGeometry()
  const standard = new THREE.MeshStandardMaterial({ color: '#383c44', roughness: 0.6 })
  const phong = new THREE.MeshPhongMaterial({ color: '#f5c542' })
  const lambert = new THREE.MeshLambertMaterial({ color: '#e7e7e7', emissive: '#102010', transparent: true, opacity: 0.36, depthWrite: false })
  const basic = new THREE.MeshBasicMaterial({ color: '#ff5c5c', toneMapped: false })
  const shadow = new THREE.ShadowMaterial({ opacity: 0.35 })
  const shader = new THREE.ShaderMaterial()
  const meshes = {
    standard: new THREE.Mesh(box, standard),
    phong: new THREE.Mesh(box, phong),
    lambert: new THREE.Mesh(box, lambert),
    array: new THREE.Mesh(box, [standard, basic]),
    basic: new THREE.Mesh(box, basic),
    shadow: new THREE.Mesh(box, shadow),
    shader: new THREE.Mesh(box, shader),
  }
  const line = new THREE.Line(box, new THREE.LineBasicMaterial())
  meshes.lambert.visible = false
  root.add(...Object.values(meshes), line)
  return { root, meshes, line, materials: { standard, phong, lambert, basic, shadow, shader } }
}

const run = (root: THREE.Object3D) => toon.start({ root, color: () => '#000000' })

describe('the toon look', () => {
  it('draws the lit materials as toon twins with their colours, and puts the originals back', () => {
    const { root, meshes, line, materials } = scene()
    const look = run(root)
    let seen: Record<string, unknown> = {}
    look.render({
      draw: () => {
        seen = Object.fromEntries(Object.entries(meshes).map(([name, mesh]) => [name, mesh.material]))
      },
    })
    const twin = (name: string) => seen[name] as THREE.MeshToonMaterial
    for (const name of ['standard', 'phong', 'lambert']) expect(twin(name).isMeshToonMaterial, name).toBe(true)
    // a hidden mesh too, so its twin isn't made again when it shows
    expect(twin('lambert').color.getHexString()).toBe('e7e7e7')
    expect(twin('lambert').emissive.getHexString()).toBe('102010')
    expect(twin('lambert').opacity).toBe(0.36)
    expect(twin('lambert').transparent).toBe(true)
    expect(twin('lambert').depthWrite).toBe(false)
    expect(twin('phong').color.getHexString()).toBe('f5c542')
    // one twin for a material however many meshes share it, element by element in an array
    expect((seen.array as THREE.Material[])[0]).toBe(twin('standard'))
    expect((seen.array as THREE.Material[])[1]).toBe(materials.basic)
    // what isn't lit stays
    for (const name of ['basic', 'shadow', 'shader']) expect(seen[name], name).toBe(materials[name as keyof typeof materials])
    // and every mesh has its own material again after the draw
    expect(meshes.standard.material).toBe(materials.standard)
    expect(meshes.array.material).toEqual([materials.standard, materials.basic])
    expect(meshes.lambert.material).toBe(materials.lambert)
    expect(line.material).toBeInstanceOf(THREE.LineBasicMaterial)
  })

  it("follows what the scene changes: the colours every frame, the rest when the material's version changes", () => {
    const { root, meshes, materials } = scene()
    const look = run(root)
    const twinNow = () => {
      let twin: THREE.MeshToonMaterial | undefined
      look.render({ draw: () => (twin = meshes.lambert.material as unknown as THREE.MeshToonMaterial) })
      return twin!
    }
    const first = twinNow()
    // the ghost robot changes its colour each time it is shown, and its opacity, without needsUpdate
    materials.lambert.color.set('#3fc46a')
    materials.lambert.opacity = 1
    const versionBefore = first.version
    expect(twinNow().color.getHexString()).toBe('3fc46a')
    expect(first.opacity).toBe(1)
    expect(first.version).toBe(versionBefore)
    // a change three.js needs a new shader for comes with needsUpdate: the twin takes it then, and needs one too
    materials.lambert.transparent = false
    expect(twinNow().transparent).toBe(true)
    materials.lambert.needsUpdate = true
    expect(twinNow()).toBe(first)
    expect(first.transparent).toBe(false)
    expect(first.version).toBeGreaterThan(versionBefore)
  })

  it("keeps a material's textures, its cut-out and its sides, and takes them anew when they change", () => {
    // the test lecture's marker has a texture, its sign is cut out and seen from both sides
    const map = new THREE.Texture()
    const normalMap = new THREE.Texture()
    const material = new THREE.MeshStandardMaterial({ map, normalMap, alphaTest: 0.5, alphaHash: true, side: THREE.DoubleSide })
    const root = new THREE.Group()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
    root.add(mesh)
    const look = run(root)
    const twinNow = () => {
      let twin: THREE.MeshToonMaterial | undefined
      look.render({ draw: () => (twin = mesh.material as unknown as THREE.MeshToonMaterial) })
      return twin!
    }
    const twin = twinNow()
    expect(twin.isMeshToonMaterial).toBe(true)
    expect(twin.map).toBe(map)
    expect(twin.normalMap).toBe(normalMap)
    expect(twin.alphaTest).toBe(0.5)
    // see-through by dithering (alpha hash), which a twin without it would draw opaque
    expect(twin.alphaHash).toBe(true)
    expect(twin.side).toBe(THREE.DoubleSide)
    const other = new THREE.Texture()
    material.map = other
    material.alphaTest = 0
    material.alphaHash = false
    material.side = THREE.FrontSide
    material.needsUpdate = true
    expect(twinNow()).toBe(twin)
    expect(twin.map).toBe(other)
    expect(twin.alphaTest).toBe(0)
    expect(twin.alphaHash).toBe(false)
    expect(twin.side).toBe(THREE.FrontSide)
  })

  it("takes the glow's strength and the normal map's scale", () => {
    // a glTF sets them: KHR_materials_emissive_strength, and normalTexture.scale (y turned over
    // without tangents)
    const material = new THREE.MeshStandardMaterial({
      emissive: '#102010',
      emissiveIntensity: 2.5,
      normalMap: new THREE.Texture(),
      normalScale: new THREE.Vector2(0.5, -0.5),
    })
    const root = new THREE.Group()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
    root.add(mesh)
    let twin: THREE.MeshToonMaterial | undefined
    run(root).render({ draw: () => (twin = mesh.material as unknown as THREE.MeshToonMaterial) })
    expect(twin!.emissiveIntensity).toBe(2.5)
    expect(twin!.normalScale.toArray()).toEqual([0.5, -0.5])
  })

  it('takes every setting it keeps from a material that has it', () => {
    const toonOwn = new THREE.MeshToonMaterial() as unknown as Record<string, unknown>
    const lambert = new THREE.MeshLambertMaterial() as unknown as Record<string, unknown>
    for (const key of KEPT) {
      expect(key in toonOwn, `a toon material has ${key}`).toBe(true)
      expect(key in lambert, `a Lambert material has ${key}`).toBe(true)
    }
  })

  it('frees the twin of a material the scene no longer has, and everything it made when it stops', () => {
    const { root, meshes, materials } = scene()
    const look = run(root)
    let twin: THREE.Material | undefined
    look.render({ draw: () => (twin = meshes.phong.material as THREE.Material) })
    const freed = vi.fn()
    twin!.addEventListener('dispose', freed)
    meshes.phong.material = new THREE.MeshPhongMaterial()
    look.render({ draw: () => undefined })
    expect(freed).toHaveBeenCalledTimes(1)
    expect(materials.phong.version).toBe(0)

    const twins: THREE.Material[] = []
    look.render({ draw: () => root.traverse((node) => (node as THREE.Mesh).isMesh && twins.push(...[(node as THREE.Mesh).material].flat())) })
    const toons = [...new Set(twins.filter((material) => (material as THREE.MeshToonMaterial).isMeshToonMaterial))]
    const gradient = (toons[0] as THREE.MeshToonMaterial).gradientMap!
    const all = vi.fn()
    for (const material of toons) material.addEventListener('dispose', all)
    const gradientFreed = vi.fn()
    gradient.addEventListener('dispose', gradientFreed)
    look.dispose()
    expect(all).toHaveBeenCalledTimes(toons.length)
    expect(gradientFreed).toHaveBeenCalledTimes(1)
    // the scene's own materials and textures aren't the look's to free
    expect(toons).not.toContain(materials.standard)
  })

  it('leaves glass as it is, which a toon material would draw opaque, and frees the twin of a material that turns to glass', () => {
    const { root } = scene()
    const glass = new THREE.MeshPhysicalMaterial({ transmission: 1, roughness: 0.15 })
    const bead = new THREE.Mesh(new THREE.SphereGeometry(), glass)
    const pane = new THREE.MeshPhysicalMaterial({ transmission: 0 })
    const panel = new THREE.Mesh(new THREE.BoxGeometry(), pane)
    root.add(bead, panel)
    const look = run(root)
    let seen: THREE.Material[] = []
    look.render({ draw: () => (seen = [bead.material as THREE.Material, panel.material as THREE.Material]) })
    expect(seen[0]).toBe(glass)
    expect((seen[1] as THREE.MeshToonMaterial).isMeshToonMaterial).toBe(true)
    const freed = vi.fn()
    seen[1].addEventListener('dispose', freed)
    pane.transmission = 1
    look.render({ draw: () => (seen = [bead.material as THREE.Material, panel.material as THREE.Material]) })
    expect(seen[1]).toBe(pane)
    expect(freed).toHaveBeenCalledTimes(1)
  })

  it('puts the originals back when the draw throws', () => {
    const { root, meshes, materials } = scene()
    const look = run(root)
    expect(() =>
      look.render({
        draw: () => {
          throw new Error('context lost')
        },
      }),
    ).toThrow('context lost')
    expect(meshes.standard.material).toBe(materials.standard)
    expect(meshes.array.material).toEqual([materials.standard, materials.basic])
  })

  it('draws in a few flat bands of light, with a gradient of its own', () => {
    const { root, meshes } = scene()
    let twin: THREE.MeshToonMaterial | undefined
    run(root).render({ draw: () => (twin = meshes.standard.material as unknown as THREE.MeshToonMaterial) })
    const gradient = twin!.gradientMap as THREE.DataTexture
    expect([...(gradient.image.data as Uint8Array)]).toEqual([0, 0, 128, 230])
    expect(gradient.magFilter).toBe(THREE.NearestFilter)
    expect(gradient.generateMipmaps).toBe(false)
  })
})
