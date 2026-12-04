import * as THREE from 'three'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { WebGLPrograms } from 'three/src/renderers/webgl/WebGLPrograms.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WITHOUT_FILE_MATERIAL, type SceneObject } from '../engine/object-types'
import { modelBytesProblem } from '../compiler/model-types'
import { binaryStl, cylinder, glb, glbEdits, jpeg, png, textStl, UNIT_CUBE, type GlbEdit, type GlbJson } from './model-test-files.js'
import { decodeBase64, loadModel, modelLoader, parseModel } from './models'
import { buildObject } from './objects'

/** the file as base64, as the student file and the editor host give it */
function base64(buffer: ArrayBuffer): string {
  let text = ''
  for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte)
  return btoa(text)
}

/** every node under the model, by name */
function named(model: THREE.Object3D): Record<string, THREE.Object3D> {
  const found: Record<string, THREE.Object3D> = {}
  model.traverse((node) => {
    if (node.name) found[node.name] = node
  })
  return found
}

function meshes(model: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  model.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) out.push(node as THREE.Mesh)
  })
  return out
}

const boxOf = (model: THREE.Object3D) => new THREE.Box3().setFromObject(model, true)
const near = (a: THREE.Vector3, b: [number, number, number]) => expect(a.distanceTo(new THREE.Vector3(...b))).toBeLessThan(1e-6)

/** the model object `name` showing `src` */
const modelObject = (name: string, src: string): SceneObject => ({
  name,
  shape: 'model',
  size: [],
  at: [0, 0, 0],
  rotate: [0, 0, 0],
  model: { src, unit: 'm', up: 'y' },
})

describe('models', () => {
  afterEach(() => vi.restoreAllMocks())

  it('decodes base64 into an ArrayBuffer exactly as long as the file', () => {
    const file = binaryStl()
    const bytes = decodeBase64(base64(file))
    expect(bytes).toBeInstanceOf(ArrayBuffer)
    expect(bytes.byteLength).toBe(file.byteLength)
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array(file))
  })

  it('reads binary and text STL as one mesh, with creased normals and no colours', async () => {
    // 'COLOR=' in a binary STL's header gives STLLoader's vertex colours, which the preset replaces
    for (const file of [binaryStl(UNIT_CUBE, { header: 'COLOR=AAAA from a CAD program' }), textStl()]) {
      const model = await parseModel(file, 'stl')
      const [mesh, ...more] = meshes(model)
      expect(more).toHaveLength(0)
      expect(Object.keys(mesh.geometry.attributes).sort()).toEqual(['normal', 'position'])
      expect(mesh.geometry.attributes.position.count).toBe(36)
      expect(boxOf(model).min.toArray()).toEqual([-0.5, 0, -0.5])
      expect(boxOf(model).max.toArray()).toEqual([0.5, 1, 0.5])
      // a cube's faces meet at 90 degrees, more than the crease: each corner keeps its face's normal
      const normal = mesh.geometry.attributes.normal
      for (let i = 0; i < normal.count; i++) {
        const n = new THREE.Vector3().fromBufferAttribute(normal, i)
        expect(n.length()).toBeCloseTo(1, 6)
        expect(Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z))).toBeCloseTo(1, 6)
      }
    }
  })

  it('creases a small part drawn in metres as it does one drawn in millimetres', async () => {
    // 20 mm across: toCreasedNormals alone counts corners within a centimetre as one in a metre file
    const normals = async (scale: number) => {
      const triangles = cylinder({ radius: 10 * scale, height: 30 * scale, segments: 32 })
      return meshes(await parseModel(binaryStl(triangles), 'stl'))[0].geometry.attributes.normal
    }
    const [millimetres, metres] = [await normals(1), await normals(0.001)]
    const angle = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, b: typeof a, i: number) =>
      new THREE.Vector3().fromBufferAttribute(a, i).angleTo(new THREE.Vector3().fromBufferAttribute(b, i))
    let worst = 0
    for (let i = 0; i < millimetres.count; i++) worst = Math.max(worst, angle(millimetres, metres, i))
    expect(worst).toBeLessThan(1e-3)
    // without the scaling, the metre file's normals are out by degrees
    const plain = new THREE.BufferGeometry()
    plain.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cylinder({ radius: 0.01, height: 0.03, segments: 32 }).flat(2)), 3))
    const smeared = toCreasedNormals(plain, THREE.MathUtils.degToRad(40)).attributes.normal
    let off = 0
    for (let i = 0; i < millimetres.count; i++) off = Math.max(off, angle(millimetres, smeared, i))
    expect(off).toBeGreaterThan(THREE.MathUtils.degToRad(2))
  })

  it("reads a GLB's meshes with their node transforms", async () => {
    const model = await parseModel(
      glb({ meshes: [{ name: 'plate', translation: [1, 0, 0] }, { name: 'peg', scale: [2, 2, 2] }], root: { translation: [0, 1, 0] } }),
      'glb',
    )
    expect(meshes(model).map((mesh) => mesh.name)).toEqual(['plate', 'peg'])
    near(boxOf(model).min, [-1, 1, -1])
    near(boxOf(model).max, [1.5, 3, 1])
  })

  it("leaves out a GLB's lights, cameras, lines and points, and keeps what hangs on them", async () => {
    const model = await parseModel(
      glb({ meshes: [{ name: 'plate' }, { name: 'edges', mode: 1 }, { name: 'dots', mode: 0 }], edits: [glbEdits.light(), glbEdits.camera()] }),
      'glb',
    )
    model.traverse((node) => {
      const { isLight, isCamera, isLine, isPoints } = node as unknown as Record<string, boolean | undefined>
      expect(isLight || isCamera || isLine || isPoints).toBeFalsy()
    })
    expect(meshes(model).map((mesh) => mesh.name)).toEqual(['plate'])

    // GLTFLoader makes a node with only a line or a camera that thing itself, with the file's children on it
    const under = (parent: number, child: number): GlbEdit => (json) => {
      json.nodes[parent].children = [...(json.nodes[parent].children ?? []), child]
      json.scenes[0].nodes = json.scenes[0].nodes.filter((node: number) => node !== child)
    }
    const nested = await parseModel(
      glb({
        meshes: [{ name: 'plate', translation: [0, 0.5, 0] }, { name: 'edges', mode: 1, translation: [1, 0, 0] }, { name: 'peg' }],
        // the camera is node 3, at [0, 0, 3]
        edits: [glbEdits.camera(), under(1, 0), under(3, 2)],
      }),
      'glb',
    )
    const found = named(nested)
    expect(meshes(nested).map((mesh) => mesh.name).sort()).toEqual(['peg', 'plate'])
    expect(found.edges.type).toBe('Group')
    nested.updateMatrixWorld(true)
    near(boxOf(found.plate).min, [0.5, 0.5, -0.5])
    near(boxOf(found.peg).min, [-0.5, 0, 2.5])
  })

  it('gives a GLB mesh without normals creased ones', async () => {
    const model = await parseModel(glb({ meshes: [{ name: 'bare', normals: false }] }), 'glb')
    const normal = meshes(model)[0].geometry.attributes.normal
    expect(normal.count).toBe(36)
    for (let i = 0; i < normal.count; i++) {
      expect(Math.max(...new THREE.Vector3().fromBufferAttribute(normal, i).toArray().map(Math.abs))).toBeCloseTo(1, 6)
    }
  })

  it('rejects a file its loader can not read', async () => {
    const broken = new Uint8Array(glb())
    broken[20] = '<'.charCodeAt(0) // the JSON chunk's first byte: GLTFLoader's JSON.parse throws
    await expect(parseModel(broken.buffer, 'glb')).rejects.toThrow()
  })

  // the checks refuse all of these first (model-types.ts); here they are parsed as if one slipped past
  it('rejects a GLB that asks for another file, and never starts a request', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no requests in the tests'))
    const asks = async (file: ArrayBuffer, url: string) =>
      expect(parseModel(file, 'glb')).rejects.toThrow(`it asks for another file, '${url}': export it as one self-contained .glb`)
    await asks(glb({ edits: [glbEdits.bufferUri()] }), 'data:application/octet-stream;base64,AAAA')
    await asks(glb({ edits: [glbEdits.twoBuffers(), (json) => (json.bufferViews[0].buffer = 1)] }), 'more.bin')
    // as '0', the GLB's own buffer is asked for at the address ''
    await asks(glb({ edits: [(json) => (json.bufferViews[0].buffer = '0')] }), '')
    // a long address is cut short
    const long = `https://example.invalid/${'x'.repeat(100)}.bin`
    await asks(glb({ edits: [(json) => (json.buffers[0].uri = long)] }), `${long.slice(0, 59)}…`)
    expect(fetch).not.toHaveBeenCalled()
  })

  it("rejects a GLB whose texture asks for a file, though GLTFLoader only logs a texture it can't load", async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no requests in the tests'))
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    // GLTFLoader reads a browser's `self` for a texture
    vi.stubGlobal('self', globalThis)
    try {
      const textured: GlbEdit = (json) => {
        json.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }]
        json.meshes[0].primitives[0].material = 0
      }
      const file = glb({ edits: [glbEdits.image(), textured] })
      await expect(parseModel(file, 'glb', { ownLook: true })).rejects.toThrow(
        "it asks for another file, 'texture.png': export it as one self-contained .glb",
      )
      expect(error.mock.calls[0]?.[0]).toMatch(/^THREE\.GLTFLoader: Couldn't load texture/)
      // with a preset, the textures are taken out before the loader reads the file: nothing is asked for
      error.mockClear()
      const model = await parseModel(file, 'glb')
      expect(meshes(model)[0].material).not.toHaveProperty('map', expect.anything())
      expect(error).not.toHaveBeenCalled()
      expect(fetch).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })

  describe("a GLB's own look (material: file, step 9)", () => {
    /** a box with a PNG on it, its texture coordinates, and the material using it */
    const label = png(4, 2, (x) => [x * 60, 0, 0])
    const textured = (edit?: GlbEdit) =>
      glb({
        meshes: [{ name: 'box', uvs: true, material: 0 }, { name: 'plain', material: 1, translation: [2, 0, 0] }],
        materials: [
          { name: 'printed', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } },
          { name: 'blue', pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1], metallicFactor: 0 } },
        ],
        textures: [{ name: 'label', bytes: label, sampler: { magFilter: 9728 } }],
        edits: edit ? [edit] : [],
      })

    /** an <img> as a browser has it, which loads or fails a moment after its src is set */
    class FakeImage extends EventTarget {
      static made: FakeImage[] = []
      static failing = false
      private url = ''
      width = 4
      height = 2
      naturalWidth = 4
      complete = false
      constructor() {
        super()
        FakeImage.made.push(this)
      }
      get src(): string {
        return this.url
      }
      set src(url: string) {
        this.url = url
        setTimeout(() => {
          this.complete = true
          this.dispatchEvent(new Event(FakeImage.failing ? 'error' : 'load'))
        }, 1)
      }
    }

    /**
     * A browser for the loaders: `document` makes FakeImages, and fetch,
     * blob: addresses and image bitmaps are watched. createImageBitmap is
     * there, so GLTFLoader picks its ImageBitmapLoader, as in a browser.
     */
    function browser() {
      FakeImage.made = []
      FakeImage.failing = false
      const fetch = vi.fn(() => Promise.reject(new Error('no fetch')))
      const createObjectURL = vi.fn(() => 'blob:nothing')
      const createImageBitmap = vi.fn(() => Promise.reject(new Error('no image bitmaps')))
      vi.stubGlobal('self', globalThis)
      vi.stubGlobal('fetch', fetch)
      vi.stubGlobal('createImageBitmap', createImageBitmap)
      vi.stubGlobal('document', { documentElement: {}, createElementNS: (_ns: string, name: string) => (name === 'img' ? new FakeImage() : undefined) })
      // the theme's grey, for a mesh loadModel makes grey
      vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (token: string) => (token === '--object-grey' ? '#808080' : '') }))
      vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL)
      return { fetch, createObjectURL, createImageBitmap }
    }
    afterEach(() => vi.unstubAllGlobals())

    it('loads its images from data: addresses through an <img>, with no request, blob: address or image bitmap', async () => {
      const watched = browser()
      const model = await parseModel(textured(), 'glb', { ownLook: true })
      const [box, plain] = meshes(model)
      const material = box.material as THREE.MeshStandardMaterial
      expect(material.name).toBe('printed')
      expect(material.map?.image).toBeInstanceOf(FakeImage)
      // the image's own bytes, as a data: address
      expect((material.map!.image as FakeImage).src).toBe(`data:image/png;base64,${base64(label)}`)
      // and as GLTFLoader sets a glTF texture up: not flipped, its colours sRGB, its sampler's filter
      expect(material.map!.flipY).toBe(false)
      expect(material.map!.colorSpace).toBe(THREE.SRGBColorSpace)
      expect(material.map!.magFilter).toBe(THREE.NearestFilter)
      expect((plain.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('0000ff')
      expect(FakeImage.made).toHaveLength(1)
      expect(watched.fetch).not.toHaveBeenCalled()
      expect(watched.createObjectURL).not.toHaveBeenCalled()
      expect(watched.createImageBitmap).not.toHaveBeenCalled()
      // the texture coordinates stay for the file's materials
      expect(Object.keys(box.geometry.attributes).sort()).toEqual(['normal', 'position', 'uv'])
    })

    it("reads a course scene's model from its ?inline import as a scene file's own look (loadModel, docs/course-scenes.md)", async () => {
      const watched = browser()
      const model = await loadModel(`data:model/gltf-binary;base64,${base64(textured())}`)
      const [box, plain] = meshes(model)
      expect((box.material as THREE.MeshStandardMaterial).name).toBe('printed')
      expect(((box.material as THREE.MeshStandardMaterial).map!.image as FakeImage).src).toBe(`data:image/png;base64,${base64(label)}`)
      expect((plain.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('0000ff')
      expect(watched.fetch).not.toHaveBeenCalled()
      expect(watched.createObjectURL).not.toHaveBeenCalled()
      // casting and taking the stage's shadows, as a scene file's model does
      expect([box, plain].map((mesh) => [mesh.castShadow, mesh.receiveShadow])).toEqual([[true, true], [true, true]])
      // an STL, in its own units, and grey, as a scene file's is
      const stl = await loadModel(`data:model/stl;base64,${base64(binaryStl())}`)
      expect(meshes(stl)).toHaveLength(1)
      expect(boxOf(stl).max.toArray()).toEqual([0.5, 1, 0.5])
      expect((meshes(stl)[0].material as THREE.MeshStandardMaterial).color.getHexString()).toBe('808080')
      expect((meshes(stl)[0].material as THREE.MeshStandardMaterial).metalness).toBe(0)
      // anything else: what it takes
      const takes = 'loadModel takes a .glb or .stl the scene imports with ?inline (docs/course-scenes.md, "Files a scene brings")'
      await expect(loadModel('models/arm.glb')).rejects.toThrow(takes)
      await expect(loadModel(`data:image/png;base64,${base64(label)}`)).rejects.toThrow(takes)
    })

    it("makes a course scene's mesh the file gives no material grey, its colour the theme's as it loads, one material for all", async () => {
      browser()
      let grey = '#808080'
      vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (token: string) => (token === '--object-grey' ? grey : '') }))
      // three would give each GLTFLoader's default: fully metallic, near black on the stage
      const bare = glb({ meshes: [{ name: 'a' }, { name: 'b', material: 0, translation: [2, 0, 0] }, { name: 'c', translation: [4, 0, 0] }], materials: [{ name: 'blue', pbrMetallicRoughness: { metallicFactor: 0 } }] })
      const [a, b, c] = meshes(await loadModel(`data:model/gltf-binary;base64,${base64(bare)}`))
      const material = a.material as THREE.MeshStandardMaterial
      expect([material.color.getHexString(), material.metalness, material.roughness]).toEqual(['808080', 0, 0.7])
      expect(c.material).toBe(material)
      expect((b.material as THREE.MeshStandardMaterial).name).toBe('blue')
      expect(a.userData).not.toHaveProperty(WITHOUT_FILE_MATERIAL)
      // read when it loads, so a theme change (the print theme) is in the next scene built
      grey = '#999999'
      const [again] = meshes(await loadModel(`data:model/gltf-binary;base64,${base64(bare)}`))
      expect((again.material as THREE.MeshStandardMaterial).color.getHexString()).toBe('999999')
    })

    it("holds its images as three uploads them, as many copies as the build's check counts (three r185)", async () => {
      browser()
      // three's own choice of the maps a material's shader draws (WebGLPrograms.getParameters), given as
      // little of a renderer as it reads: the renderer binds, so uploads, only a map its shader draws
      const renderer = {
        getRenderTarget: () => null,
        state: { buffers: { depth: { getReversed: () => false } } },
        shadowMap: { enabled: false, type: THREE.PCFShadowMap },
        toneMapping: THREE.NoToneMapping,
        outputColorSpace: THREE.SRGBColorSpace,
      }
      const capabilities = { logarithmicDepthBuffer: false, precision: 'highp', getMaxPrecision: (precision: string) => precision }
      const clipping = { numPlanes: 0, numIntersection: 0 }
      const programs = new WebGLPrograms(renderer as never, { get: () => null } as never, { has: () => false } as never, capabilities as never, {} as never, clipping as never)
      const lights = {
        ...{ directional: [], point: [], spot: [], spotLightMap: [], rectArea: [], hemi: [] },
        ...{ directionalShadowMap: [], pointShadowMap: [], spotShadowMap: [], numSpotLightShadowsWithMaps: 0, numLightProbes: 0 },
      }
      const stage = { fog: null, environment: null }
      /** the textures three uploads for the model: each map a shader draws, once for each picture and its settings (WebGLTextures' cache key) */
      const uploads = (model: THREE.Object3D) => {
        const held = new Set<string>()
        model.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          for (const material of [mesh.material].flat()) {
            // the renderer draws, so binds, only a visible material (WebGLRenderer.projectObject)
            if (!material.visible) continue
            const drawn = programs.getParameters(material, lights as never, [], stage as never, mesh, []) as unknown as Record<string, unknown>
            for (const [name, value] of Object.entries(material)) {
              const t = value as THREE.Texture | null
              if (!t?.isTexture) continue
              // three names each map it draws as the material does
              expect(drawn, name).toHaveProperty(name)
              if (!drawn[name]) continue
              const settings = [t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.format, t.type, t.generateMipmaps, t.premultiplyAlpha, t.flipY]
              held.add([t.source.uuid, ...settings, t.unpackAlignment, t.colorSpace].join())
            }
          }
        })
        return held.size
      }
      /**
       * four boxes, each showing an image of its own, 2048 x 2048: the most the check allows, so a copy more is
       * refused. Each image's bytes are its own (a comment in it): lysark's loader reads images of the same bytes
       * as one
       */
      const photos = (edit: GlbEdit) =>
        glb({
          meshes: [0, 1, 2, 3].map((k) => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
          materials: [0, 1, 2, 3].map((k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
          textures: [0, 1, 2, 3].map((k) => ({ bytes: jpeg(2048, 2048, { mark: k }), mimeType: 'image/jpeg' })),
          edits: [(json) => (json.extensionsUsed = ['KHR_texture_transform', 'KHR_materials_unlit']), edit],
        })
      const turn = { KHR_texture_transform: { rotation: 1 } }
      /**
       * the first material reads the k-th texture again, with `info`, as `slot`: its own key, or pbrMetallicRoughness's
       * or an extension's, as 'KHR_materials_sheen.sheenColorTexture'
       */
      const again =
        (k: number, info: Record<string, unknown> = {}, slot = 'normalTexture'): GlbEdit =>
        (json) => {
          const material = json.materials[0]
          const [outer, inner] = slot.split('.')
          if (inner === undefined) material[outer] = { index: k, ...info }
          else if (outer === 'pbrMetallicRoughness') material.pbrMetallicRoughness[inner] = { index: k, ...info }
          else ((material.extensions ??= {})[outer] ??= {})[inner] = { index: k, ...info }
        }
      /** the first material's extension given `values` too: a factor, say */
      const factor =
        (extension: string, values: Record<string, unknown>): GlbEdit =>
        (json) =>
          Object.assign(((json.materials[0].extensions ??= {})[extension] ??= {}), values)
      const both =
        (...edits: GlbEdit[]): GlbEdit =>
        (json) => {
          for (const edit of edits) edit(json)
        }
      const transform = (values: Record<string, unknown>) => ({ extensions: { KHR_texture_transform: values } })
      /** a fifth box, reading the first image through a sampler of its own (glTF NEAREST, 9728), so an upload of its own if drawn; `place` puts its node */
      const fifth =
        (place: (json: GlbJson, node: number) => void): GlbEdit =>
        (json) => {
          json.samplers = [{ magFilter: 9728 }]
          json.textures.push({ source: 0, sampler: 0 })
          json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: 4 }, metallicFactor: 0 } })
          json.meshes.push({ primitives: json.meshes[0].primitives.map((primitive: GlbJson) => ({ ...primitive, material: 4 })) })
          json.nodes.push({ mesh: 4, translation: [8, 0, 0] })
          place(json, 4)
        }
      const animate = (json: GlbJson, node: number) =>
        (json.animations = [{ channels: [{ sampler: 0, target: { node, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }])
      /** the fifth material cut out (alpha mode MASK, `values` its cutoff, say) with its colour's alpha `alpha`, if any */
      const cut =
        (alpha: unknown, values: Record<string, unknown> = {}): GlbEdit =>
        (json) => {
          Object.assign(json.materials[4], { alphaMode: 'MASK', ...values })
          json.materials[4].pbrMetallicRoughness.baseColorFactor = alpha === undefined ? [1, 1, 1] : [1, 1, 1, alpha]
        }
      const inScene = (json: GlbJson, node: number) => json.scenes[0].nodes.push(node)
      /**
       * a last box, in the scene the model shows, reading the fourth image through a sampler of its own: an
       * upload more in every file, which takes it past the limit, so the check says its count for each
       */
      const past: GlbEdit = (json) => {
        json.samplers = [...(json.samplers ?? []), { wrapS: 33071 }]
        json.textures.push({ source: 3, sampler: json.samplers.length - 1 })
        json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0 } })
        json.meshes.push({ primitives: json.meshes[0].primitives.map((primitive: GlbJson) => ({ ...primitive, material: json.materials.length - 1 })) })
        json.nodes.push({ mesh: json.meshes.length - 1, translation: [-2, 0, 0] })
        json.scenes[json.scene ?? 0].nodes.push(json.nodes.length - 1)
      }
      /** each case's uploads but the last box's, three's and the check's alike */
      const cases: Record<string, [number, GlbEdit]> = {
        'its own colour, uncopied': [4, again(0)],
        'its own colour, turned after the colour': [4, again(0, { extensions: turn })],
        "a later material's colour, uncopied": [4, again(1)],
        "a later material's colour, turned before it": [5, again(1, { extensions: turn })],
        "a later material's colour, moved only": [5, again(1, transform({ offset: [0.5, 0] }))],
        "a later material's colour, scaled only": [5, again(1, transform({ scale: [2, 2] }))],
        "a later material's colour, through texture coordinates 1": [5, again(1, { texCoord: 1 })],
        "a later material's colour, through a transform's texture coordinates 1": [5, again(1, transform({ texCoord: 1 }))],
        "a later material's colour, through texture coordinates -1": [4, again(1, { texCoord: -1 })],
        "a later material's colour, through a transform that changes nothing": [4, again(1, transform({ texCoord: 0 }))],
        // the order GLTFLoader loads the materials in: each scene's nodes depth first, then the nodes animations move
        'the later material first in the scene': [4, both(again(1, { extensions: turn }), (json) => (json.scenes[0].nodes = [1, 0, 2, 3]))],
        "the later material's node above the first's": [
          4,
          both(again(1, { extensions: turn }), (json) => {
            json.nodes[1].children = [0]
            json.scenes[0].nodes = [1, 2, 3]
          }),
        ],
        'the four under one node, in their order': [
          5,
          both(again(1, { extensions: turn }), (json) => {
            json.nodes.push({ children: [0, 1, 2, 3] })
            json.scenes[0].nodes = [4]
          }),
        ],
        "the first's node two below a node that holds the later's beside them": [
          5,
          both(again(1, { extensions: turn }), (json) => {
            json.nodes.push({ children: [0] }, { children: [4, 1] })
            json.scenes[0].nodes = [5, 2, 3]
          }),
        ],
        'another scene, first, with the later material': [
          4,
          both(again(1, { extensions: turn }), (json) => {
            json.scenes = [{ nodes: [1] }, { nodes: [0, 1, 2, 3] }]
            json.scene = 1
          }),
        ],
        "the later material only an animation's, after the copy, made before a third's emission": [
          5,
          both(again(1, { extensions: turn }), (json) => {
            json.scenes[0].nodes = [0, 2, 3]
            animate(json, 1)
            json.materials[2].emissiveTexture = { index: 1 }
          }),
        ],
        "the later material only an animation's, setting sRGB on a normal map apart from a copy made before": [
          5,
          both(again(1), (json) => {
            json.scenes[0].nodes = [0, 2, 3]
            animate(json, 1)
            json.materials[2].occlusionTexture = { index: 1, extensions: turn }
          }),
        ],
        // what three draws: the shown scene's triangles
        'a fifth box, drawn': [5, fifth(inScene)],
        'a fifth box, only in a scene not shown': [4, fifth((json, node) => json.scenes.push({ nodes: [node] }))],
        'a fifth box, in the first scene, which the file names none of': [
          5,
          fifth((json, node) => {
            json.scenes = [{ nodes: [0, 1, 2, 3, node] }, { nodes: [0, 1, 2, 3] }]
            delete json.scene
          }),
        ],
        'a fifth box, in the second scene, which the file names none of': [
          4,
          fifth((json, node) => {
            json.scenes = [{ nodes: [0, 1, 2, 3] }, { nodes: [0, 1, 2, 3, node] }]
            delete json.scene
          }),
        ],
        'a fifth box, in the scene the file shows': [
          5,
          fifth((json, node) => {
            json.scenes.push({ nodes: [0, 1, 2, 3, node] })
            json.scene = 1
          }),
        ],
        'a fifth box, only one an animation moves': [4, fifth(animate)],
        'a fifth box, as lines': [
          4,
          fifth((json, node) => {
            json.scenes[0].nodes.push(node)
            json.meshes[4].primitives[0].mode = 1
          }),
        ],
        'a fifth box, as points': [
          4,
          fifth((json, node) => {
            json.scenes[0].nodes.push(node)
            json.meshes[4].primitives[0].mode = 0
          }),
        ],
        // a cut-out material whose colour's alpha alone is under its cutoff, 0.5 when the file gives none, which
        // parseModel hides; compared as three compares them
        'a fifth box, cut out by its colour': [4, both(fifth(inScene), cut(0.2))],
        'a fifth box, cut out by its colour, unlit': [
          4,
          both(fifth(inScene), cut(0.2, { extensions: { KHR_materials_unlit: {} } })),
        ],
        'a fifth box, cut out by its colour under a cutoff given as text': [4, both(fifth(inScene), cut(0.2, { alphaCutoff: '0.6' }))],
        'a fifth box, its colour at its cutoff': [5, both(fifth(inScene), cut(0.2, { alphaCutoff: 0.2 }))],
        'a fifth box, its colour over the cutoff': [5, both(fifth(inScene), cut(0.6))],
        'a fifth box, its colour under a cutoff of 0': [5, both(fifth(inScene), cut(0.2, { alphaCutoff: 0 }))],
        'a fifth box, its colour without an alpha': [5, both(fifth(inScene), cut(undefined))],
        "a fifth box, its colour's alpha null, which three compares as 0": [4, both(fifth(inScene), cut(null))],
        'a fifth box, its cutoff null, which three compares as 0': [5, both(fifth(inScene), cut(0.2, { alphaCutoff: null }))],
        'a fifth box, its colour under the cutoff, not cut out': [5, both(fifth(inScene), cut(0.2, { alphaMode: 'OPAQUE' }))],
        'a fifth box, its colour not a list, which three takes no alpha from': [
          5,
          both(fifth(inScene), cut(0.2), (json) => (json.materials[4].pbrMetallicRoughness.baseColorFactor = { 3: 0.2 })),
        ],
        // a cut-away material's colour sets sRGB on its texture all the same: the first's normal map, uncopied,
        // is an upload apart from the third's occlusion, a copy made before the second's colour
        'the second material cut away, loaded after a copy and setting sRGB on its texture': [
          5,
          both(again(1), (json) => {
            json.scenes[0].nodes = [0, 2, 3, 1]
            json.materials[2].occlusionTexture = { index: 1, extensions: turn }
            json.materials[1].alphaMode = 'MASK'
            json.materials[1].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 0.2]
          }),
        ],
        // the textures GLTFLoader keeps: by an image's address and the sampler
        'through a texture of its own, with a sampler of its own': [
          5,
          both((json) => {
            json.samplers = [{}, {}]
            json.textures[0].sampler = 0
            json.textures.push({ source: 0, sampler: 1 })
          }, again(4)),
        ],
        'an image of the same bytes, through the same sampler': [
          4,
          both((json) => {
            json.images.push({ ...json.images[1] })
            json.textures.push({ source: 4 })
          }, again(4)),
        ],
        'two images of the same bytes, through two samplers alike': [
          5,
          (json) => {
            json.images[1].bufferView = json.images[0].bufferView
            json.samplers = [{}, {}]
            json.textures = [{ source: 0, sampler: 0 }, { source: 1, sampler: 1 }, { source: 0, sampler: 1 }, { source: 2 }]
            json.materials = [
              { normalTexture: { index: 1, extensions: turn }, emissiveTexture: { index: 2 } },
              { normalTexture: { index: 0, extensions: turn }, emissiveTexture: { index: 0 } },
              { pbrMetallicRoughness: { baseColorTexture: { index: 3 }, metallicFactor: 0 } },
              { pbrMetallicRoughness: { metallicFactor: 0 } },
            ]
          },
        ],
        "an unlit material's normal map, not loaded": [
          4,
          both(again(1, { extensions: turn }), (json) => {
            json.materials[0].extensions = { KHR_materials_unlit: {} }
          }),
        ],
        // a colour read through a copy sets sRGB on the copy only
        'a sheen colour, turned': [4, again(1, { extensions: turn }, 'KHR_materials_sheen.sheenColorTexture')],
        'a specular colour, turned': [4, again(1, { extensions: turn }, 'KHR_materials_specular.specularColorTexture')],
        'a sheen colour turned, then a normal map turned': [
          5,
          both(again(1, { extensions: turn }, 'KHR_materials_sheen.sheenColorTexture'), again(1, { extensions: turn })),
        ],
        // a map three draws only with its factor above 0, which GLTFLoader leaves at 0 when the file doesn't give it
        'a clearcoat, turned, with no factor': [4, again(1, { extensions: turn }, 'KHR_materials_clearcoat.clearcoatTexture')],
        'a transmission map, turned, with no factor': [4, again(1, { extensions: turn }, 'KHR_materials_transmission.transmissionTexture')],
        'a thickness map, turned, with its own factor only': [
          4,
          both(again(1, { extensions: turn }, 'KHR_materials_volume.thicknessTexture'), factor('KHR_materials_volume', { thicknessFactor: 1 })),
        ],
        'an iridescence map, turned, with no factor': [4, again(1, { extensions: turn }, 'KHR_materials_iridescence.iridescenceTexture')],
        'an anisotropy map, turned, with no strength': [4, again(1, { extensions: turn }, 'KHR_materials_anisotropy.anisotropyTexture')],
      }
      // the order a material's textures are loaded in (three r185, loadMaterial and its extensions'), each read as a
      // colour or not; a map three draws only with a factor is given it
      const slots: Array<[slot: string, colour?: true]> = [
        ['pbrMetallicRoughness.baseColorTexture', true],
        ['pbrMetallicRoughness.metallicRoughnessTexture'],
        ['KHR_materials_clearcoat.clearcoatTexture'],
        ['KHR_materials_clearcoat.clearcoatRoughnessTexture'],
        ['KHR_materials_clearcoat.clearcoatNormalTexture'],
        ['KHR_materials_sheen.sheenColorTexture', true],
        ['KHR_materials_sheen.sheenRoughnessTexture'],
        ['KHR_materials_transmission.transmissionTexture'],
        ['KHR_materials_volume.thicknessTexture'],
        ['KHR_materials_specular.specularTexture'],
        ['KHR_materials_specular.specularColorTexture', true],
        ['KHR_materials_iridescence.iridescenceTexture'],
        ['KHR_materials_iridescence.iridescenceThicknessTexture'],
        ['KHR_materials_anisotropy.anisotropyTexture'],
        ['EXT_materials_bump.bumpTexture'],
        ['normalTexture'],
        ['occlusionTexture'],
        ['emissiveTexture', true],
      ]
      const drawnWith: Record<string, GlbEdit> = {
        KHR_materials_clearcoat: factor('KHR_materials_clearcoat', { clearcoatFactor: 1 }),
        KHR_materials_transmission: factor('KHR_materials_transmission', { transmissionFactor: 1 }),
        KHR_materials_volume: factor('KHR_materials_transmission', { transmissionFactor: 1 }),
        KHR_materials_iridescence: factor('KHR_materials_iridescence', { iridescenceFactor: 1 }),
        KHR_materials_anisotropy: factor('KHR_materials_anisotropy', { anisotropyStrength: 1 }),
      }
      const named = (slot: string) => slot.split('.').pop()
      for (const [k, [slot, colour]] of slots.entries()) {
        if (colour) continue
        const drawn = drawnWith[slot.split('.')[0]] ?? (() => {})
        // a copy GLTFLoader makes of a texture after a colour set sRGB on it keeps it, the same upload; one made before is apart
        const before = slots.slice(0, k).filter(([, c]) => c).pop()![0]
        const after = slots.slice(k + 1).find(([, c]) => c)![0]
        // the base colour before it is the material's own, the first image's
        const read = before === slots[0][0] ? again(0, { extensions: turn }, slot) : both(again(1, {}, before), again(1, { extensions: turn }, slot))
        cases[`${named(slot)}, turned after ${named(before)}`] = [4, both(drawn, read)]
        cases[`${named(slot)}, turned before ${named(after)}`] = [5, both(drawn, again(1, { extensions: turn }, slot), again(1, {}, after))]
      }
      for (const [name, [expected, edit]] of Object.entries(cases)) {
        const file = photos(both(edit, past))
        const problem = modelBytesProblem(file, 'glb', 'brought')
        const said = problem?.match(/ \((\d+) images?(?:, held as (\d+) copies)?\);/)
        const counted = said ? Number(said[2] ?? said[1]) : problem
        expect(uploads(await parseModel(file, 'glb', { ownLook: true })), name).toBe(expected + 1)
        expect(counted, name).toBe(expected + 1)
      }
    })

    it('follows a node, mesh or material named by text as by its index, as GLTFLoader does, which the build refuses (three r185)', async () => {
      browser()
      const boxes = (edit: GlbEdit) =>
        glb({
          meshes: [0, 1].map((k) => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
          materials: [0, 1].map((k) => ({ name: `photo ${k + 1}`, pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
          textures: [0, 1].map((k) => ({ bytes: jpeg(8, 8, { mark: k }), mimeType: 'image/jpeg' })),
          edits: [edit],
        })
      const named = {
        node: boxes((json) => (json.scenes[0].nodes[1] = '1')),
        mesh: boxes((json) => (json.nodes[1].mesh = '1')),
        material: boxes((json) => (json.meshes[1].primitives[0].material = '1')),
      }
      for (const [what, file] of Object.entries(named)) {
        const model = await parseModel(file, 'glb', { ownLook: true })
        expect(meshes(model).map((mesh) => (mesh.material as THREE.Material).name), what).toEqual(['photo 1', 'photo 2'])
        expect(modelBytesProblem(file, 'glb', 'brought'), what).toBe("the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)")
      }
    })

    it('fails on a node under itself, and leaves one under two nodes under the last it loads, which the build refuses (three r185)', async () => {
      browser()
      const notGlb = "the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)"
      const boxes = (edit: GlbEdit) =>
        glb({
          meshes: [0, 1].map((k) => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
          materials: [0, 1].map((k) => ({ name: `photo ${k + 1}`, pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
          textures: [0, 1].map((k) => ({ bytes: jpeg(8, 8, { mark: k }), mimeType: 'image/jpeg' })),
          edits: [edit],
        })
      // under itself, from a scene or only from an animation: GLTFLoader follows it without end
      const looped = {
        'from a scene': boxes((json) => (json.nodes[1].children = [1])),
        'from an animation': boxes((json) => {
          json.nodes.push({ children: [3] }, { children: [2] })
          json.animations = [{ channels: [{ sampler: 0, target: { node: 2, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }]
        }),
      }
      for (const [how, file] of Object.entries(looped)) {
        await expect(parseModel(file, 'glb', { ownLook: true }), how).rejects.toThrow('Maximum call stack size exceeded')
        expect(modelBytesProblem(file, 'glb', 'brought'), how).toBe(notGlb)
      }
      // the second box under a node of the shown scene and one of the other, whichever scene lists which: it ends
      // under the other scene's, loaded last, so the model doesn't show it
      for (const shown of [2, 3]) {
        const twice = boxes((json) => {
          json.nodes.push({ children: [1] }, { children: [1] })
          json.scenes = [{ nodes: [0, shown] }, { nodes: [5 - shown] }]
        })
        const model = await parseModel(twice, 'glb', { ownLook: true })
        expect(meshes(model).map((mesh) => (mesh.material as THREE.Material).name), `node ${shown} shown`).toEqual(['photo 1'])
        expect(modelBytesProblem(twice, 'glb', 'brought'), `node ${shown} shown`).toBe(notGlb)
      }
    })

    it('leaves every image unloaded for a preset, and the attributes only the preset uses', async () => {
      browser()
      const model = await parseModel(textured(), 'glb')
      expect(FakeImage.made).toHaveLength(0)
      expect((meshes(model)[0].material as THREE.MeshStandardMaterial).map).toBeNull()
      expect(Object.keys(meshes(model)[0].geometry.attributes).sort()).toEqual(['normal', 'position'])
      // nor does the build's check load them, with the file's materials
      const checked = await parseModel(textured(), 'glb', { ownLook: true, images: false })
      expect(FakeImage.made).toHaveLength(0)
      expect((meshes(checked)[0].material as THREE.MeshStandardMaterial).name).toBe('printed')
    })

    it("rejects when an image can't be read, naming it, without GLTFLoader's log of the whole data: address", async () => {
      browser()
      FakeImage.failing = true
      const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
      await expect(parseModel(textured(), 'glb', { ownLook: true })).rejects.toThrow("its image 'label' couldn't be read: export it again")
      expect(error).not.toHaveBeenCalled()
    })

    it("refuses any address but the file's own images", async () => {
      const watched = browser()
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      // a second image, at an address: the manager refuses it before the <img> gets it
      const outside: GlbEdit = (json) => {
        json.images.push({ uri: 'data:image/png;base64,AAAA', mimeType: 'image/png' })
        json.textures.push({ source: 1 })
        json.materials[1].pbrMetallicRoughness.baseColorTexture = { index: 1 }
      }
      await expect(parseModel(textured(outside), 'glb', { ownLook: true })).rejects.toThrow(
        "it asks for another file, 'data:image/png;base64,AAAA': export it as one self-contained .glb",
      )
      expect(FakeImage.made.map((image) => image.src)).toEqual([`data:image/png;base64,${base64(label)}`])
      expect(watched.fetch).not.toHaveBeenCalled()
    })

    it("loads a cut-out material (alpha mode MASK) with its cutoff as alphaTest, opaque, and its colour's alpha in the test, as the shadow tests it", async () => {
      browser()
      const material = async (changes: Record<string, unknown>) => {
        const file = textured((json) => Object.assign(json.materials[0], { alphaMode: 'MASK' }, changes))
        return meshes(await parseModel(file, 'glb', { ownLook: true }))[0].material as THREE.MeshStandardMaterial
      }
      const colour = (alpha: number) => ({ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, baseColorFactor: [1, 1, 1, alpha], metallicFactor: 0 } })
      const sticker = await material({ alphaCutoff: 0.4 })
      expect(sticker.alphaTest).toBeCloseTo(0.4)
      expect(sticker.transparent).toBe(false)
      expect(sticker.map?.image).toBeInstanceOf(FakeImage)
      expect((await material({})).alphaTest).toBe(0.5)
      // the shadow map's depth material tests the texture's alpha alone (three r185): texture × 0.8 under 0.4 is texture under 0.5
      const faded = await material({ alphaCutoff: 0.4, ...colour(0.8) })
      expect([faded.alphaTest, faded.opacity, faded.visible]).toEqual([0.5, 1, true])
      // a colour whose alpha alone is under the cutoff leaves nothing to draw, nor a shadow
      const gone = await material({ alphaCutoff: 0.4, ...colour(0.3) })
      expect([gone.visible, gone.opacity]).toEqual([false, 1])
      // an opaque material's alpha is left as the file has it (three draws it opaque)
      const opaque = await material({ alphaMode: 'OPAQUE', ...colour(0.3) })
      expect(opaque.alphaTest).toBe(0)
      expect(opaque.opacity).toBeCloseTo(0.3)
    })

    it('marks a mesh the file gives no material, which its object shows grey next to a textured one (the author, 2026-11-26)', async () => {
      browser()
      const file = textured((json) => {
        json.meshes.push({ name: 'bare', primitives: [{ attributes: { POSITION: json.meshes[0].primitives[0].attributes.POSITION } }] })
        json.nodes.push({ name: 'bare', mesh: json.meshes.length - 1, translation: [4, 0, 0] })
        json.scenes[0].nodes.push(json.nodes.length - 1)
      })
      const model = await parseModel(file, 'glb', { ownLook: true })
      expect(meshes(model).map((mesh) => [mesh.name, mesh.userData[WITHOUT_FILE_MATERIAL] === true])).toEqual([
        ['box', false],
        ['plain', false],
        ['bare', true],
      ])
      // GLTFLoader's default for it is fully metallic, near black on the stage
      expect((meshes(model)[2].material as THREE.MeshStandardMaterial).metalness).toBe(1)
      const grey = '#808080'
      const node = buildObject({ ...modelObject('tray', 'models/tray.glb'), material: 'file' }, (token) => (token === '--object-grey' ? grey : 'red'), model)
      const [box, plain, bare] = meshes(node).map((mesh) => mesh.material as THREE.MeshStandardMaterial)
      expect(box.map?.image).toBeInstanceOf(FakeImage)
      expect(box.name).toBe('printed')
      expect(plain.color.getHexString()).toBe('0000ff')
      expect(bare.color.getHexString()).toBe(new THREE.Color(grey).getHexString())
      expect([bare.metalness, bare.map]).toEqual([0, null])
      // without material: file nothing is marked: the preset replaces every material
      expect(meshes(await parseModel(file, 'glb')).some((mesh) => WITHOUT_FILE_MATERIAL in mesh.userData)).toBe(false)
    })

    it("gives the file's materials creased normals' smooth shading on a mesh without normals", async () => {
      browser()
      const model = await parseModel(glb({ meshes: [{ normals: false, material: 0 }], materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }] }), 'glb', {
        ownLook: true,
      })
      const [mesh] = meshes(model)
      expect(mesh.geometry.hasAttribute('normal')).toBe(true)
      expect((mesh.material as THREE.MeshStandardMaterial).flatShading).toBe(false)
    })
  })

  it("loads each model object's model, and never rejects", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const broken = new Uint8Array(glb())
    broken[20] = '<'.charCodeAt(0)
    const loader = modelLoader({
      'models/bracket.stl': base64(binaryStl()),
      'models/tray.glb': base64(glb({ meshes: [{}, { translation: [2, 0, 0] }] })),
      'models/broken.glb': base64(broken.buffer),
      'models/garbled.stl': 'not base64!',
    })
    const models = await loader.load([
      modelObject('bracket', 'models/bracket.stl'),
      modelObject('copy', 'models/bracket.stl'),
      modelObject('tray', 'models/tray.glb'),
      { name: 'table', shape: 'box', size: [1, 1, 1], at: [0, 0, 0], rotate: [0, 0, 0] },
      // a file the build or the panel refused: they have said why
      modelObject('absent', 'models/absent.stl'),
      modelObject('broken', 'models/broken.glb'),
      modelObject('garbled', 'models/garbled.stl'),
    ])
    expect([...models.keys()]).toEqual(['bracket', 'copy', 'tray'])
    expect(meshes(models.get('tray')!)).toHaveLength(2)
    // each object parses its own: no two share a geometry
    expect(meshes(models.get('copy')!)[0].geometry).not.toBe(meshes(models.get('bracket')!)[0].geometry)
    expect(error).toHaveBeenCalledTimes(2)
    expect(error.mock.calls[0][0]).toMatch(/^object 'broken': the model 'models\/broken\.glb' couldn't be read: \S/)
    expect(error.mock.calls[1][0]).toMatch(/^object 'garbled': the model 'models\/garbled\.stl' couldn't be read: \S/)
  })

  it("leaves out the objects the panel refused a file for, and shows it to the others", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    // the panel refused models/tray.glb for 'unchosen' (a textured file without a material: line), and passed it with a colour
    const unchosen = { ...modelObject('unchosen', 'models/tray.glb'), material: 'grey' as const }
    const loader = modelLoader({ 'models/tray.glb': base64(glb()) }, new Set([unchosen]))
    const models = await loader.load([unchosen, { ...modelObject('grey', 'models/tray.glb'), material: 'grey' }, { ...modelObject('own', 'models/tray.glb'), material: 'file' }])
    expect([...models.keys()]).toEqual(['grey', 'own'])
    expect(error).not.toHaveBeenCalled()
  })
})
