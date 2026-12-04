import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { modelBytesProblem } from '../compiler/model-types'
import { binaryStl, box, glb, glbEdits, jpeg, lfsPointer, overLimitStl, png, textStl, UNIT_CUBE } from './model-test-files.js'
import { checkModel } from './model-check'

// the bytes' check as it is, but one a test can make pass a file it refuses
vi.mock('../compiler/model-types', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../compiler/model-types')>()
  return { ...actual, modelBytesProblem: vi.fn(actual.modelBytesProblem) }
})

// The checks that need a parse (B10-B13 in the step 8 design); those on the
// bytes alone (B1-B9) are src/compiler/model-types.test.ts's, and only pass through here.

describe('checkModel', () => {
  it('passes good STL and GLB files', async () => {
    expect(await checkModel(binaryStl(), 'stl', ['m'])).toBeNull()
    expect(await checkModel(textStl(), 'stl', ['m'])).toBeNull()
    expect(await checkModel(glb({ meshes: [{}, { translation: [1, 0, 0] }] }), 'glb', ['m'])).toBeNull()
    // a 100 mm part, read in millimetres
    expect(await checkModel(binaryStl(box([0, 0, 0], [100, 40, 20])), 'stl', ['mm'])).toBeNull()
  })

  it('refuses what the bytes say before parsing', async () => {
    expect(await checkModel(lfsPointer(), 'stl', ['m'])).toMatch(/^the model is a Git LFS pointer/)
    expect(await checkModel(glb({ edits: [glbEdits.image()] }), 'glb', ['m'])).toMatch(/^the model has textures/)
  })

  it('refuses a model with no triangles (B10)', async () => {
    const none = 'the model has no triangles to show'
    expect(await checkModel(binaryStl([]), 'stl', ['m'])).toBe(none)
    expect(await checkModel(glb({ meshes: [] }), 'glb', ['m'])).toBe(none)
    // lines and points are left out, so a file of only those has nothing to show
    expect(await checkModel(glb({ meshes: [{ mode: 1 }, { mode: 0 }] }), 'glb', ['m'])).toBe(none)
    // a binary STL whose header starts with 'solid' and has the wrong count is read as text
    const solid = `${none} (a binary STL whose header starts with 'solid' is read as text: export it again)`
    expect(await checkModel(binaryStl(UNIT_CUBE, { header: 'solid part', count: 0 }), 'stl', ['m'])).toBe(solid)
    // shorter than a binary STL's header: STLLoader alone would throw
    expect(await checkModel(textStl([]), 'stl', ['m'])).toBe(solid)
  })

  it('refuses a model too large or too small in its unit (B11, B12)', async () => {
    const part = binaryStl(box([0, 0, 0], [412, 30, 10]))
    expect(await checkModel(part, 'stl', ['m'])).toBe('the model is 412 m across, read in m. Is the file in millimetres? Write unit: mm')
    expect(await checkModel(part, 'stl', ['mm'])).toBeNull()
    // every object that shows the file reads it in its own unit
    expect(await checkModel(part, 'stl', ['mm', 'm'])).toMatch(/^the model is 412 m across, read in m/)
    expect(await checkModel(binaryStl(box([0, 0, 0], [15000, 1, 1])), 'stl', ['mm'])).toBe('the model is 15 m across even read in mm: check unit')
    expect(await checkModel(binaryStl(box([0, 0, 0], [0.4, 0.1, 0.1])), 'stl', ['mm'])).toBe(
      'the model is 0.4 mm across, read in mm. Is the file in metres? Leave out unit',
    )
    // the size of the whole model, with its node transforms
    expect(await checkModel(glb({ meshes: [{}, { translation: [11, 0, 0] }] }), 'glb', ['m'])).toMatch(/^the model is 12 m across, read in m/)
  })

  it("passes on the loader's own message when it can't read the file (B13)", async () => {
    // the bytes look right, but the positions run past the end of the data
    const short = glb({ edits: [(json) => (json.accessors[0].count = 1000)] })
    expect(await checkModel(short, 'glb', ['m'])).toMatch(/^the model couldn't be read: \S[^\n]*$/)
    // STLLoader only logs a text STL's broken face, and reads on: here it is refused, and nothing is logged
    const error = vi.spyOn(console, 'error')
    const text = new TextDecoder().decode(textStl())
    const missing = text.replace(/ {6}vertex [^\n]*\n {4}endloop/, '    endloop')
    expect(await checkModel(new TextEncoder().encode(missing).buffer, 'stl', ['m'])).toBe(
      "the model couldn't be read: THREE.STLLoader: Something isn't right with the vertices of face number 0",
    )
    expect(error).not.toHaveBeenCalled()
    error.mockRestore()
  })

  it('refuses bones and GPU instancing in what the loader built, whatever the JSON says (B8)', async () => {
    const bones = "the model has bones (a skin), which a lecture can't show: apply the armature, or export without it"
    // isSkinnedMesh on a mesh isn't glTF, and the bytes' check doesn't look for it: GLTFLoader makes a SkinnedMesh
    const skinned = glb({ edits: [glbEdits.skinnedMesh()] })
    expect(modelBytesProblem(skinned, 'glb')).toBeNull()
    expect(await checkModel(skinned, 'glb', ['m'])).toBe(bones)
    // no layout of the JSON gets instancing past the bytes' check: here it is made to pass one
    const instanced = glb({ edits: [glbEdits.instancedNode()] })
    vi.mocked(modelBytesProblem).mockReturnValueOnce(null)
    expect(await checkModel(instanced, 'glb', ['m'])).toBe('the model uses GPU instancing: export it without GPU instances')
  })

  describe('with material: file (step 9)', () => {
    const textured = () =>
      glb({
        meshes: [{ name: 'box', uvs: true, material: 0 }],
        materials: [{ name: 'label', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
        textures: [{ name: 'label', bytes: png(4, 4) }],
      })

    it('checks a textured GLB without loading its images, which Node has no <img> for, and asks how it looks without a material: line', async () => {
      expect(await checkModel(textured(), 'glb', ['m'], 'file')).toBeNull()
      expect(await checkModel(textured(), 'glb', ['m'], 'preset')).toBeNull()
      expect(await checkModel(textured(), 'glb', ['m'])).toMatch(/^the model has textures: write material: file to show them/)
      // the image's size is read from its header: one too large is refused before the parse
      const large = glb({
        meshes: [{ uvs: true, material: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
        textures: [{ name: 'photo', bytes: jpeg(3000, 2000), mimeType: 'image/jpeg' }],
      })
      expect(await checkModel(large, 'glb', ['m'], 'file')).toMatch(
        /^the model's image 'photo' is 3000 x 2000 pixels: a texture may be at most 2048 pixels on a side\. Scale the image down/,
      )
    })

    it('names the file whose textures are too many pixels in all, from their headers too', async () => {
      const sizes = [2048, 2048, 2048, 2048, 64]
      const photos = glb({
        meshes: sizes.map((_, k) => ({ uvs: true, material: k })),
        materials: sizes.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
        textures: sizes.map((side, k) => ({ bytes: jpeg(side, side, { mark: k }), mimeType: 'image/jpeg' })),
      })
      expect(await checkModel(photos, 'glb', ['m'], 'file', '../../assets/photos.glb')).toMatch(
        /^the model '\.\.\/\.\.\/assets\/photos\.glb' has 16,781,312 pixels of textures in all \(5 images\); a model may have at most 16,777,216,/,
      )
      expect(await checkModel(photos, 'glb', ['m'], 'preset', '../../assets/photos.glb')).toBeNull()
    })

    it('refuses a see-through material in what the loader built, whatever the JSON says', async () => {
      const glass = glb({ meshes: [{ name: 'pane', material: 0 }], materials: [{ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { metallicFactor: 0 } }] })
      expect(await checkModel(glass, 'glb', ['m'], 'file')).toMatch(/^the model's material 'glass' is see-through \(blended/)
      // made to pass the bytes' check, the built material is refused
      vi.mocked(modelBytesProblem).mockReturnValueOnce(null)
      expect(await checkModel(glass, 'glb', ['m'], 'file')).toBe(
        "the model's material 'glass' is see-through, which the stage draws wrong or not at all: " +
          "make it opaque in the program that made it (in Blender, the Principled BSDF's Alpha at 1, with nothing linked to it), " +
          "or for a transparent surround, such as a sticker's, use alpha clip (in Blender, a Math node set to Round between " +
          "the texture's Alpha and the Principled BSDF's Alpha); or write a colour such as material: grey",
      )
      // transmission isn't a surround to cut out
      const clear = glb({ meshes: [{ material: 0 }], materials: [{ name: 'clear', pbrMetallicRoughness: { metallicFactor: 0 }, extensions: { KHR_materials_transmission: { transmissionFactor: 1 } } }] })
      vi.mocked(modelBytesProblem).mockReturnValueOnce(null)
      expect(await checkModel(clear, 'glb', ['m'], 'file')).toMatch(/^the model's material 'clear' is see-through, which the stage draws wrong or not at all: make it opaque .*Alpha at 1, with nothing linked to it\), or write a colour/)
      // with a preset the file's materials are replaced
      expect(await checkModel(glass, 'glb', ['m'], 'preset')).toBeNull()
    })

    it('passes a cut-out material (alpha mode MASK), which three draws in the opaque pass', async () => {
      const sticker = glb({
        meshes: [{ name: 'sticker', uvs: true, material: 0 }],
        materials: [{ name: 'sticker', alphaMode: 'MASK', alphaCutoff: 0.4, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
        textures: [{ bytes: png(4, 4, () => [200, 30, 30, 0], { alpha: true }) }],
      })
      expect(await checkModel(sticker, 'glb', ['m'], 'file')).toBeNull()
    })

    it("passes a see-through material parseModel hides, its colour's alpha alone under its cutoff, which three never draws", async () => {
      const ghost = (alpha: number) =>
        glb({
          meshes: [{ material: 0 }, { material: 1 }],
          materials: [
            { name: 'paint', pbrMetallicRoughness: { metallicFactor: 0 } },
            { name: 'ghost', alphaMode: 'MASK', pbrMetallicRoughness: { metallicFactor: 0, baseColorFactor: [1, 1, 1, alpha] }, extensions: { KHR_materials_transmission: { transmissionFactor: 1 } } },
          ],
        })
      expect(await checkModel(ghost(0.2), 'glb', ['m'], 'file')).toBeNull()
      // shown, it is refused, by the bytes' check and by what the loader built
      expect(await checkModel(ghost(0.6), 'glb', ['m'], 'file')).toMatch(/^the model's material 'ghost' is see-through/)
      vi.mocked(modelBytesProblem).mockReturnValueOnce(null)
      expect(await checkModel(ghost(0.6), 'glb', ['m'], 'file')).toMatch(/^the model's material 'ghost' is see-through, which the stage draws wrong/)
    })
  })

  describe("brought by a course's scene, read with loadModel (step 17, docs/course-scenes.md)", () => {
    it("passes how it would look on the stage, which the scene's code decides, and gives no material: advice", async () => {
      // metallic, as Blender leaves metallicFactor out at 1; blended; see-through (transmission), whose picture of the stage
      // the scene manager frees (src/scene/transmission-targets.ts); a texture with no texture coordinates
      const metal = glb({ meshes: [{ material: 0 }], materials: [{ name: 'steel' }] })
      const glass = glb({ meshes: [{ material: 0 }], materials: [{ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { metallicFactor: 0 } }] })
      const clear = glb({
        meshes: [{ material: 0 }],
        materials: [{ name: 'clear', pbrMetallicRoughness: { metallicFactor: 0 }, extensions: { KHR_materials_transmission: { transmissionFactor: 1 } } }],
      })
      const flat = glb({
        meshes: [{ material: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
        textures: [{ bytes: png(4, 4) }],
      })
      expect(await checkModel(metal, 'glb', ['m'], 'file')).toMatch(/^the model's material 'steel' is metallic/)
      for (const file of [metal, glass, clear, flat]) expect(await checkModel(file, 'glb', [], 'brought')).toBeNull()
    })

    it("refuses a texture read through coordinates three.js hasn't, a shader that doesn't compile, whoever shows the model", async () => {
      // the fifth UV map, which the mesh has: three.js reads only the first four
      const fifth = glb({
        meshes: [{ name: 'box', uvs: true, material: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 4 }, metallicFactor: 0 } }],
        textures: [{ bytes: png(4, 4) }],
        edits: [
          (json) => {
            const attributes = json.meshes[0].primitives[0].attributes
            for (const n of [1, 2, 3, 4]) attributes[`TEXCOORD_${n}`] = attributes.TEXCOORD_0
          },
        ],
      })
      const said =
        "the model's mesh 'box' has a texture on texture coordinates TEXCOORD_4 (its UV map number 5), and three.js reads only the first " +
        "four (TEXCOORD_0 to TEXCOORD_3), so it can't be drawn: have the texture use one of the mesh's first four UV maps and export it " +
        'again (in Blender, the UV map its Image Texture reads, from a UV Map node or the one marked for rendering in Object Data > UV Maps)'
      expect(await checkModel(fifth, 'glb', [], 'brought')).toBe(said)
      expect(await checkModel(fifth, 'glb', ['m'], 'file')).toBe(`${said}, or write a colour such as material: grey`)
      // KHR_texture_transform's texCoord, which GLTFLoader makes the texture's channel whatever it is, null too;
      // without one, the texture's own stays the channel
      const transformed = (transform: Record<string, unknown>, texCoord?: number) =>
        glb({
          meshes: [{ uvs: true, material: 0 }],
          materials: [
            { pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord, extensions: { KHR_texture_transform: transform } }, metallicFactor: 0 } },
          ],
          textures: [{ bytes: png(4, 4) }],
          edits: [(json) => (json.extensionsUsed = ['KHR_texture_transform'])],
        })
      for (const look of ['brought', 'file'] as const) {
        const names = look === 'file' ? (['m'] as const) : []
        expect(await checkModel(transformed({ texCoord: null }), 'glb', names, look)).toMatch(/^the model isn't a binary glTF 2\.0 file/)
        expect(await checkModel(transformed({ texCoord: 4 }), 'glb', names, look)).toMatch(/^the model's mesh .* on texture coordinates TEXCOORD_4/)
        expect(await checkModel(transformed({ scale: [2, 2] }), 'glb', names, look)).toBeNull()
        expect(await checkModel(transformed({ scale: [2, 2] }, 4), 'glb', names, look)).toMatch(/^the model's mesh .* on texture coordinates TEXCOORD_4/)
        expect(await checkModel(transformed({ scale: [2, 2], texCoord: 0 }, 4), 'glb', names, look)).toBeNull()
      }
    })

    it('reads a texture\'s own texCoord as GLTFLoader does, only above 0: Blender writes -1 for a mesh with no UV map', async () => {
      // a textured mesh with no texture coordinates at all, as Blender exports one never unwrapped
      const unwrapped = (transform?: Record<string, unknown>) =>
        glb({
          meshes: [{ name: 'box', material: 0 }],
          materials: [
            {
              pbrMetallicRoughness: {
                baseColorTexture: { index: 0, texCoord: -1, ...(transform && { extensions: { KHR_texture_transform: transform } }) },
                metallicFactor: 0,
              },
            },
          ],
          textures: [{ bytes: png(4, 4) }],
          edits: transform ? [(json) => (json.extensionsUsed = ['KHR_texture_transform'])] : [],
        })
      // and with a Mapping node, which writes the transform's scale and no texCoord of its own
      for (const file of [unwrapped(), unwrapped({ scale: [2, 2] })]) {
        expect(await checkModel(file, 'glb', [], 'brought')).toBeNull()
        expect(await checkModel(file, 'glb', ['m'], 'file')).toMatch(/^the model's mesh 'box' has a texture but not the texture coordinates it uses \(TEXCOORD_0, a UV map\): unwrap it/)
      }
    })

    it('refuses as ever what fills the graphics card, saying only what to do with the file', async () => {
      const large = glb({
        meshes: [{ uvs: true, material: 0 }],
        materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
        textures: [{ name: 'photo', bytes: jpeg(3000, 2000), mimeType: 'image/jpeg' }],
      })
      expect(await checkModel(large, 'glb', [], 'brought')).toBe(
        "the model's image 'photo' is 3000 x 2000 pixels: a texture may be at most 2048 pixels on a side. Scale the image down " +
          "(in Blender's Image Editor, Image > Resize, then Image > Save) and export again",
      )
      const sizes = [2048, 2048, 2048, 2048, 64]
      const photos = glb({
        meshes: sizes.map((_, k) => ({ uvs: true, material: k })),
        materials: sizes.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k } } })),
        textures: sizes.map((side, k) => ({ bytes: jpeg(side, side, { mark: k }), mimeType: 'image/jpeg' })),
      })
      const total = await checkModel(photos, 'glb', [], 'brought')
      expect(total).toMatch(/^the model has 16,781,312 pixels of textures in all \(5 images\); .* and export again$/)
      expect(total).not.toMatch(/material:/)
      // and what the lecture file can't load offline
      expect(await checkModel(glb({ edits: [glbEdits.image()] }), 'glb', [], 'brought')).toMatch(/^the model keeps its image .* outside the \.glb/)
    })

    it("refuses points that aren't numbers with no unit to read them in, as with one", async () => {
      const broken = binaryStl([[[0, 0, 0], [1, 0, 0], [Number.NaN, 1, 0]], ...UNIT_CUBE])
      const points = "the model's points aren't all numbers: export it again"
      expect(await checkModel(broken, 'stl', [], 'brought')).toBe(points)
      expect(await checkModel(broken, 'stl', ['m'])).toBe(points)
      expect(await checkModel(binaryStl(), 'stl', [], 'brought')).toBeNull()
    })
  })

  describe('with limits: off (decision 11)', () => {
    it('parses and passes a file over 5 MB, and still checks its unit, which is no size limit', async () => {
      const big = overLimitStl()
      expect(await checkModel(big, 'stl', ['m'], 'default', 'models/big.stl', 'off')).toBeNull()
      expect(await checkModel(big, 'stl', ['m'], 'default', 'models/big.stl')).toMatch(/^the model is 5\.0001 MB; a model may be at most 5 MB\. /)
      // 0.1 across in its units: in mm, a tenth of a millimetre
      expect(await checkModel(big, 'stl', ['mm'], 'default', 'models/big.stl', 'off')).toBe(
        'the model is 0.1 mm across, read in mm. Is the file in metres? Leave out unit',
      )
    })

    it('passes textures over 2048 pixels on a side and over the total, and still refuses a see-through material', async () => {
      const sides = [4096, 4096, 2048]
      const photos = glb({
        meshes: sides.map((_, k) => ({ uvs: true, material: k })),
        materials: sides.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
        textures: sides.map((side, k) => ({ bytes: jpeg(side, side, { mark: k }), mimeType: 'image/jpeg' })),
      })
      expect(await checkModel(photos, 'glb', ['m'], 'file', 'models/photos.glb')).toMatch(/^the model's image number 1 is 4096 x 4096 pixels/)
      expect(await checkModel(photos, 'glb', ['m'], 'file', 'models/photos.glb', 'off')).toBeNull()
      const glass = glb({ meshes: [{ name: 'pane', material: 0 }], materials: [{ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { metallicFactor: 0 } }] })
      expect(await checkModel(glass, 'glb', ['m'], 'file', 'models/glass.glb', 'off')).toMatch(/^the model's material 'glass' is see-through \(blended/)
      // and in what the loader built, made to pass the bytes' check
      vi.mocked(modelBytesProblem).mockReturnValueOnce(null)
      expect(await checkModel(glass, 'glb', ['m'], 'file', 'models/glass.glb', 'off')).toMatch(/^the model's material 'glass' is see-through, which the stage draws wrong/)
    })
  })

  it('never rejects: what throws after the parse is a file that couldn\'t be read (B13)', async () => {
    const measure = vi.spyOn(THREE.Box3.prototype, 'setFromObject').mockImplementationOnce(() => {
      throw new TypeError("Cannot read properties of undefined (reading 'getX')")
    })
    expect(await checkModel(glb(), 'glb', ['m'])).toBe("the model couldn't be read: Cannot read properties of undefined (reading 'getX')")
    measure.mockRestore()
  })
})
