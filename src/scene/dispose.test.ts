import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import type { SceneObject } from '../engine/object-types'
import { disposeSceneGraph, freePointShadowDepths } from './dispose'
import { binaryStl, glb, glbEdits } from './model-test-files.js'
import { parseModel } from './models'
import { buildObject } from './objects'

const color = () => '#808080'
const model = (name: string, src: string): SceneObject => ({
  name,
  shape: 'model',
  size: [],
  at: [0, 0, 0],
  rotate: [0, 0, 0],
  model: { src, unit: 'm', up: 'y' },
})

describe('disposeSceneGraph', () => {
  it("frees every geometry and material of a model object, so a model's GPU memory goes with its scene", async () => {
    const root = new THREE.Group()
    // a GLB with what the loader leaves out (lines, points, a light, a camera), and an STL
    const tray = await parseModel(
      glb({ meshes: [{}, { translation: [2, 0, 0], normals: false }, { mode: 1 }, { mode: 0 }], edits: [glbEdits.light(), glbEdits.camera()] }),
      'glb',
    )
    root.add(buildObject(model('tray', 'models/tray.glb'), color, tray))
    root.add(buildObject(model('bracket', 'models/bracket.stl'), color, await parseModel(binaryStl(), 'stl')))

    const freed = new Set<THREE.EventDispatcher<{ dispose: object }>>()
    const resources = new Set<THREE.BufferGeometry | THREE.Material>()
    root.traverse((node) => {
      // dispose.ts frees only meshes (and line segments): nothing else may be left under a model
      expect(node instanceof THREE.Mesh || node.type === 'Group').toBe(true)
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      for (const resource of [mesh.geometry, mesh.material as THREE.Material]) {
        resources.add(resource)
        resource.addEventListener('dispose', () => freed.add(resource))
      }
    })
    // three meshes, each its own geometry, and one material per object
    expect(resources.size).toBe(3 + 2)

    disposeSceneGraph(root)
    expect(freed.size).toBe(resources.size)
  })

  /** counts each resource's 'dispose' events */
  function disposals(...resources: Array<THREE.EventDispatcher<{ dispose: object }>>): Map<unknown, number> {
    const count = new Map<unknown, number>(resources.map((resource) => [resource, 0]))
    for (const resource of resources) resource.addEventListener('dispose', () => count.set(resource, count.get(resource)! + 1))
    return count
  }

  it('frees every texture a material holds, by whatever name the material type gives it', () => {
    const texture = () => new THREE.DataTexture(new Uint8Array(4), 1, 1)
    const names = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'bumpMap', 'lightMap', 'envMap']
    // MeshPhysicalMaterial's own, as GLTFLoader gives them for a file's KHR_materials_* extensions
    const physical = ['clearcoatMap', 'clearcoatNormalMap', 'sheenColorMap', 'iridescenceMap', 'specularColorMap', 'anisotropyMap']
    const standard = new THREE.MeshStandardMaterial()
    const more = new THREE.MeshPhysicalMaterial()
    const textures: THREE.Texture[] = []
    for (const [material, keys] of [
      [standard, names],
      [more, physical],
    ] as const) {
      for (const key of keys) {
        const t = texture()
        ;(material as unknown as Record<string, THREE.Texture>)[key] = t
        textures.push(t)
      }
    }
    // a ShaderMaterial's textures are its uniforms' values
    const uniform = texture()
    const shader = new THREE.ShaderMaterial({ uniforms: { pattern: { value: uniform }, scale: { value: 2 } } })
    textures.push(uniform)
    const root = new THREE.Group()
    const geometry = new THREE.BoxGeometry()
    root.add(new THREE.Mesh(geometry, standard), new THREE.Mesh(geometry, [more, shader]))
    const count = disposals(...textures)

    disposeSceneGraph(root)
    expect([...count.values()]).toEqual(textures.map(() => 1))
    // the CPU side stays, so the scene can come back: three uploads the image again on its next render
    expect((standard.map as THREE.DataTexture).image.data).toBeInstanceOf(Uint8Array)
  })

  it('frees a texture, material or geometry that several share once, and each other one', () => {
    const shared = new THREE.DataTexture(new Uint8Array(4), 1, 1)
    const own = new THREE.DataTexture(new Uint8Array(4), 1, 1)
    // two materials with one texture, as GLTFLoader gives a file whose materials share an image
    const a = new THREE.MeshStandardMaterial({ map: shared })
    const b = new THREE.MeshStandardMaterial({ map: shared, normalMap: own, emissiveMap: shared })
    const geometry = new THREE.BoxGeometry()
    const root = new THREE.Group()
    root.add(new THREE.Mesh(geometry, a), new THREE.Mesh(geometry, a), new THREE.Mesh(geometry, b))
    const count = disposals(shared, own, a, b, geometry)

    disposeSceneGraph(root)
    expect([...count.values()]).toEqual([1, 1, 1, 1, 1])
  })

  it("frees a model's own materials and textures (material: file), each once", async () => {
    // as GLTFLoader gives a GLB whose two meshes share a textured material, and a third with a colour of its own
    const label = new THREE.DataTexture(new Uint8Array(4), 1, 1)
    const printed = new THREE.MeshStandardMaterial({ name: 'printed', map: label, normalMap: label })
    const teal = new THREE.MeshStandardMaterial({ name: 'teal' })
    const parsed = new THREE.Group()
    const geometry = new THREE.BoxGeometry()
    parsed.add(new THREE.Mesh(geometry, printed), new THREE.Mesh(geometry, printed), new THREE.Mesh(new THREE.BoxGeometry(), teal))
    const root = new THREE.Group()
    root.add(buildObject({ ...model('marker', 'models/marker.glb'), material: 'file' }, color, parsed))
    const count = disposals(label, printed, teal, geometry)

    disposeSceneGraph(root)
    expect([...count.values()]).toEqual([1, 1, 1, 1])
  })

  it('frees lines and points as it frees meshes, and shadow maps', () => {
    const lineGeometry = new THREE.BufferGeometry()
    const lineMaterial = new THREE.LineBasicMaterial({ map: new THREE.DataTexture(new Uint8Array(4), 1, 1) })
    const pointsGeometry = new THREE.BufferGeometry()
    const pointsMaterial = new THREE.PointsMaterial()
    const light = new THREE.DirectionalLight()
    light.castShadow = true
    light.shadow.map = new THREE.WebGLRenderTarget(1, 1)
    const shadow = light.shadow.map
    const root = new THREE.Group()
    root.add(new THREE.Line(lineGeometry, lineMaterial), new THREE.LineLoop(lineGeometry, lineMaterial), new THREE.Points(pointsGeometry, pointsMaterial), light)
    const count = disposals(lineGeometry, lineMaterial, lineMaterial.map!, pointsGeometry, pointsMaterial, shadow)

    disposeSceneGraph(root)
    expect([...count.values()]).toEqual([1, 1, 1, 1, 1, 1])
    expect(light.shadow.map).toBeNull()
  })

  it('frees the rest when one dispose() throws, and throws the first error after', () => {
    const broken = new THREE.MeshBasicMaterial()
    broken.dispose = () => {
      throw new Error('glow is null')
    }
    const geometry = new THREE.BoxGeometry()
    const material = new THREE.MeshBasicMaterial({ map: new THREE.DataTexture(new Uint8Array(4), 1, 1) })
    const root = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), broken), new THREE.Mesh(geometry, material))
    const count = disposals(geometry, material, material.map!)
    expect(() => disposeSceneGraph(root)).toThrow('glow is null')
    expect([...count.values()]).toEqual([1, 1, 1])
  })

  it("deletes a point light's shadow depth texture, which three.js 0.185 never does, before the sweep", () => {
    const bulb = new THREE.PointLight()
    bulb.castShadow = true
    bulb.shadow.map = new THREE.WebGLCubeRenderTarget(1)
    // three types a render target's depth texture as a flat one; a point light's is a cube
    ;(bulb.shadow.map as { depthTexture: unknown }).depthTexture = new THREE.CubeDepthTexture(1)
    const lamp = new THREE.DirectionalLight()
    lamp.castShadow = true
    lamp.shadow.map = new THREE.WebGLRenderTarget(1, 1)
    lamp.shadow.map.depthTexture = new THREE.DepthTexture(1, 1)
    const root = new THREE.Group()
    root.add(bulb, lamp)
    // what the renderer knows of each texture, as three keeps it
    const gl = { cube: {} as WebGLTexture, flat: {} as WebGLTexture }
    const known = new Map<unknown, { __webglTexture: WebGLTexture }>([
      [bulb.shadow.map.depthTexture, { __webglTexture: gl.cube }],
      [lamp.shadow.map.depthTexture, { __webglTexture: gl.flat }],
    ])
    const deleteTexture = vi.fn()
    const renderer = {
      properties: { has: (object: unknown) => known.has(object), get: (object: unknown) => known.get(object) },
      getContext: () => ({ deleteTexture }),
    } as unknown as THREE.WebGLRenderer

    freePointShadowDepths(root, renderer)
    // the cube's only: three frees a flat depth texture itself
    expect(deleteTexture.mock.calls).toEqual([[gl.cube]])
    // a light that hasn't drawn its shadow yet, and a scene without lights, have none
    expect(() => freePointShadowDepths(new THREE.Group().add(new THREE.PointLight()), renderer)).not.toThrow()
  })

  it("frees what a course scene's other objects hold, each once, and keeps their CPU data (docs/course-scenes.md)", () => {
    const texture = () => new THREE.DataTexture(new Uint8Array(4), 1, 1)
    const root = new THREE.Group()

    // a sprite: its geometry (three's own, shared by every sprite) and material
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture() }))
    // an instanced mesh with colours and a morph texture, and a mesh whose shadow has its own materials
    const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial(), 2)
    instanced.setColorAt(0, new THREE.Color(1, 0, 0))
    instanced.morphTexture = texture()
    const shadowed = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    const depthMaterial = new THREE.MeshDepthMaterial({ alphaMap: texture() })
    shadowed.customDepthMaterial = depthMaterial
    shadowed.customDistanceMaterial = new THREE.MeshDistanceMaterial()
    // a skinned mesh, whose bones three keeps as a texture once it has drawn it
    const bone = new THREE.Bone()
    const skinned = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    skinned.add(bone)
    skinned.bind(new THREE.Skeleton([bone]))
    skinned.skeleton.computeBoneTexture()
    // a batched mesh, which holds its matrices (and colours) as textures
    const batched = new THREE.BatchedMesh(1, 24, 36, new THREE.MeshStandardMaterial())
    batched.setColorAt(batched.addInstance(batched.addGeometry(new THREE.BoxGeometry())), new THREE.Color(0, 1, 0))
    // a spot light that throws a picture, and a shader whose uniforms hold textures in an array and a struct
    const spot = new THREE.SpotLight()
    spot.map = texture()
    const shader = new THREE.ShaderMaterial({
      uniforms: {
        maps: { value: [texture(), texture()] },
        layer: { value: { map: texture(), tint: new THREE.Color() } },
        layers: { value: [{ map: texture() }] },
      },
    })
    root.add(sprite, instanced, shadowed, skinned, batched, spot, new THREE.Mesh(new THREE.BufferGeometry(), shader))

    const uniforms = shader.uniforms as Record<string, { value: unknown }>
    const [maps, layer, layers] = [uniforms.maps.value, uniforms.layer.value, uniforms.layers.value] as [
      THREE.Texture[],
      { map: THREE.Texture },
      Array<{ map: THREE.Texture }>,
    ]
    const boneTexture = skinned.skeleton.boneTexture!
    const batchedTextures = Object.values(batched).filter((value) => (value as THREE.Texture | null)?.isTexture) as THREE.Texture[]
    expect(batchedTextures.length).toBe(3) // matrices, indirect, colours
    const count = disposals(
      sprite.geometry,
      sprite.material,
      sprite.material.map!,
      instanced.morphTexture,
      depthMaterial,
      depthMaterial.alphaMap!,
      shadowed.customDistanceMaterial,
      boneTexture,
      ...batchedTextures,
      spot.map,
      ...maps,
      layer.map,
      layers[0].map,
    )
    const instanceBuffers = vi.fn()
    instanced.addEventListener('dispose', instanceBuffers)

    disposeSceneGraph(root)
    expect([...count.values()].every((n) => n === 1)).toBe(true)
    expect(instanceBuffers).toHaveBeenCalledOnce()
    // the CPU data stays, for three to upload again when the scene comes back
    expect(instanced.morphTexture).not.toBeNull()
    expect(instanced.instanceColor).not.toBeNull()
    expect(skinned.skeleton.boneTexture).toBe(boneTexture)
    expect(Object.values(batched).filter((value) => (value as THREE.Texture | null)?.isTexture)).toEqual(batchedTextures)
  })
})
