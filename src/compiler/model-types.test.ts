import { describe, expect, it } from 'vitest'
import {
  binaryStl,
  box,
  glb,
  glbChunk,
  glbEdits,
  jpeg,
  lfsPointer,
  overLimitStl,
  png,
  textStl,
  withExtraByte,
  withGlbTail,
  type GlbEdit,
  type GlbJson,
  type GlbMesh,
  type GlbTexture,
} from '../scene/model-test-files.js'
import {
  jpegSize,
  MAX_FILE_METALNESS,
  MAX_TEXTURE_PIXELS,
  MAX_TEXTURE_TOTAL_PIXELS,
  MIN_MODEL_METRES,
  MODEL_LIMITS_LISTED,
  MODEL_MAX_BYTES,
  MODEL_TEXTURES_UNCHOSEN,
  MODEL_UNITS,
  modelBytesProblem,
  modelExtentProblem,
  modelFormat,
  modelObjectKey,
  modelPathProblem,
  modelReadWay,
  modelSizeAdvice,
  modelSizeProblem,
  modelWhere,
  pngSize,
  type ModelLook,
} from './model-types'

/** a box with one texture on it, as an exporter writes one: texture coordinates, a material using the texture, a PNG */
function textureBox(texture: Partial<GlbTexture> = {}, edit?: GlbEdit): ArrayBuffer {
  return glb({
    meshes: [{ name: 'box', uvs: true, material: 0 }],
    materials: [{ name: 'label', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }],
    textures: [{ name: 'label', bytes: png(4, 4), ...texture }],
    edits: edit ? [edit] : [],
  })
}

describe('model files (scene-files-proposal.md step 8)', () => {
  it('knows a model by its extension, in any case', () => {
    expect(modelFormat('models/bracket.stl')).toBe('stl')
    expect(modelFormat('../../assets/Bracket.STL')).toBe('stl')
    expect(modelFormat('models/tray.glb')).toBe('glb')
    expect(modelFormat('models/tray.GLB')).toBe('glb')
    expect(modelFormat('models/tray.gltf')).toBeUndefined()
    expect(modelFormat('models/bracket')).toBeUndefined()
    // a dot in a folder's name is not an extension
    expect(modelFormat('models.stl/bracket')).toBeUndefined()
    expect(modelFormat('models/.constructor')).toBeUndefined()
  })

  it('names a model object by its scene file and name', () => {
    expect(modelObjectKey({ file: 'scenes/arm.yaml', object: 'marker' })).toBe('scenes/arm.yaml marker')
    expect(modelObjectKey({ file: 'scenes/arm.yaml', object: 'grey crate' })).toBe('scenes/arm.yaml grey crate')
  })

  it('has the units, the size limit and the smallest model', () => {
    expect(MODEL_UNITS).toEqual({ mm: 0.001, cm: 0.01, m: 1 })
    expect(MODEL_MAX_BYTES).toBe(5_000_000)
    expect(MIN_MODEL_METRES).toBe(0.001)
  })

  it('names where a model is written, as a compile error does', () => {
    expect(modelWhere({ file: 'scenes/arm.yaml', line: 12, object: 'bracket' })).toBe("scenes/arm.yaml, line 12: object 'bracket'")
  })
})

describe('modelPathProblem: the path as written (C2-C7)', () => {
  it('takes a path from the lecture folder, to a file in it or in the course assets', () => {
    for (const src of ['models/bracket.stl', '../../assets/bracket.STL', './tray.glb', 'models/my part.stl', 'models/a%5cb.stl']) {
      expect(modelPathProblem(src)).toBeNull()
    }
  })

  it('refuses an absolute path (C2)', () => {
    expect(modelPathProblem('C:/Users/adam/bracket.stl')).toBe(
      "model 'C:/Users/adam/bracket.stl' is an absolute path on this computer: copy the file into the lecture folder (for example models/) " +
        "or the course's assets/ folder, and give the path from the lecture folder",
    )
    expect(modelPathProblem('c:\\cad\\bracket.stl')).toMatch(/^model 'c:\\cad\\bracket\.stl' is an absolute path on this computer/)
    expect(modelPathProblem('\\\\server\\cad\\bracket.stl')).toMatch(/is an absolute path on this computer/)
  })

  it('refuses a web address (C3)', () => {
    expect(modelPathProblem('https://example.com/bracket.stl')).toBe(
      "model 'https://example.com/bracket.stl' is a web address. The lecture file must work offline: save the file into the lecture folder " +
        "or the course's assets/ folder and give its path",
    )
    expect(modelPathProblem('//example.com/bracket.stl')).toMatch(/is a web address/)
    expect(modelPathProblem('data:model/stl;base64,AAAA')).toMatch(/is a web address/)
  })

  it('refuses a backslash, showing the path with / (C4)', () => {
    expect(modelPathProblem('models\\bracket.stl')).toBe("model 'models\\bracket.stl' contains a backslash: use /, such as models/bracket.stl")
    expect(modelPathProblem('..\\..\\assets\\bracket.stl')).toMatch(/such as \.\.\/\.\.\/assets\/bracket\.stl$/)
  })

  it("refuses a leading '/' (C5)", () => {
    expect(modelPathProblem('/models/bracket.stl')).toBe(
      "model '/models/bracket.stl' starts with '/': give the path from the lecture folder, such as models/bracket.stl",
    )
  })

  it('refuses glTF as text (C6)', () => {
    expect(modelPathProblem('models/tray.gltf')).toBe(
      "model 'models/tray.gltf' is glTF as text, which keeps its data in other files: export it as binary glTF (.glb)",
    )
    expect(modelPathProblem('models/tray.GLTF')).toMatch(/is glTF as text/)
  })

  it('refuses any other file (C7)', () => {
    for (const src of ['models/bracket.step', 'models/bracket.stp', 'models/bracket.obj', 'x.dae', 'x.fbx', 'x.3mf', 'x.ply', 'models/bracket', 'models.stl/x']) {
      expect(modelPathProblem(src)).toBe(`model '${src}' isn't a file a lecture can show: export it from the CAD program as .stl (binary) or .glb`)
    }
  })

  // extension 0.3.0's resolveInside (extension/src/logic.ts) refuses these, and it can't change
  describe("refuses a name VS Code's panel won't read, which the build would", () => {
    it("takes '.' and '..' as folders, and a dot inside a name", () => {
      for (const src of ['../../assets/x.stl', './models/x.stl', 'models/v1.2/x.stl', 'models/./x.stl', 'models/x.v2.glb', 'models/a~b.stl']) {
        expect(modelPathProblem(src)).toBeNull()
      }
    })

    it("refuses a folder or file starting with '.'", () => {
      expect(modelPathProblem('.cad/bracket.stl')).toBe(
        "model '.cad/bracket.stl' has a folder name starting with '.' ('.cad'), which VS Code's panel won't read: rename the folder",
      )
      expect(modelPathProblem('models/.bracket.stl')).toBe(
        "model 'models/.bracket.stl' has a file name starting with '.' ('.bracket.stl'), which VS Code's panel won't read: rename the file",
      )
      expect(modelPathProblem('../../assets/.git/x.stl')).toMatch(/has a folder name starting with '\.' \('\.git'\)/)
      expect(modelPathProblem('models/.../x.stl')).toMatch(/has a folder name starting with '\.' \('\.\.\.'\)/)
    })

    it('refuses a name with ~ and a digit, as Windows short names have', () => {
      expect(modelPathProblem('models/bracket~1.stl')).toBe(
        "model 'models/bracket~1.stl' has a file name with ~ and a digit ('bracket~1.stl'), like a Windows short name, " +
          "which VS Code's panel won't read: rename the file",
      )
      expect(modelPathProblem('CAD~12/bracket.stl')).toMatch(/has a folder name with ~ and a digit \('CAD~12'\)/)
    })

    it('refuses a colon, after the drive letter and web address messages', () => {
      expect(modelPathProblem('models/a:b.stl')).toBe(
        "model 'models/a:b.stl' has a file name with a colon ('a:b.stl'), which VS Code's panel won't read: rename the file",
      )
      expect(modelPathProblem('my parts:v2/bracket.stl')).toMatch(/has a folder name with a colon \('my parts:v2'\)/)
      expect(modelPathProblem('./c:x.stl')).toMatch(/has a file name with a colon/)
      expect(modelPathProblem('C:/cad/bracket.stl')).toMatch(/is an absolute path on this computer/)
      expect(modelPathProblem('https://example.com/.cad/bracket~1.stl')).toMatch(/is a web address/)
    })
  })
})

describe('modelSizeProblem and modelBytesProblem: the file (B1-B9)', () => {
  const tooLarge =
    'a model may be at most 5 MB. Export it with fewer triangles, or as binary STL rather than text STL (about five times smaller)'

  it('passes the test STL and GLB files, and what the loader leaves out without an error', () => {
    expect(modelBytesProblem(binaryStl(), 'stl')).toBeNull()
    expect(modelBytesProblem(textStl(), 'stl')).toBeNull()
    expect(modelBytesProblem(glb(), 'glb')).toBeNull()
    expect(modelBytesProblem(glb({ meshes: [{}, { mode: 1 }, { mode: 0, normals: false }], edits: [glbEdits.light(), glbEdits.camera()] }), 'glb')).toBeNull()
    // nothing to show is told after the parse (B10, src/scene/model-check.ts)
    expect(modelBytesProblem(binaryStl([]), 'stl')).toBeNull()
    expect(modelBytesProblem(glb({ meshes: [] }), 'glb')).toBeNull()
  })

  it('refuses a file over the limit (B1), and says how much over', () => {
    expect(modelSizeProblem(MODEL_MAX_BYTES, 'stl')).toBeNull()
    expect(modelSizeProblem(7_300_000, 'stl')).toBe(`the model is 7.3 MB; ${tooLarge}`)
    expect(modelSizeProblem(5_040_000, 'stl')).toBe(`the model is 5.04 MB; ${tooLarge}`)
    expect(modelSizeProblem(MODEL_MAX_BYTES + 1, 'stl')).toBe(`the model is 5.000001 MB; ${tooLarge}`)
    expect(modelBytesProblem(new ArrayBuffer(MODEL_MAX_BYTES + 1), 'stl')).toBe(`the model is 5.000001 MB; ${tooLarge}`)
    expect(modelBytesProblem(new ArrayBuffer(MODEL_MAX_BYTES + 1), 'glb')).toMatch(/^the model is 5\.000001 MB/)
  })

  it("advises a GLB over the limit about its textures, which count in it (a 2048-pixel PNG photo alone can be 5 MB)", () => {
    const glbAdvice =
      'a model may be at most 5 MB, its textures included. Export it with fewer triangles, or its textures as JPEG rather than PNG ' +
      "(in Blender's glTF export, under Data > Material, Images: JPEG Format) or smaller"
    expect(modelSizeAdvice('glb')).toBe(glbAdvice)
    expect(modelSizeAdvice('stl')).toBe(tooLarge)
    expect(modelSizeProblem(5_500_000, 'glb')).toBe(`the model is 5.5 MB; ${glbAdvice}`)
    expect(modelBytesProblem(new ArrayBuffer(MODEL_MAX_BYTES + 1), 'glb')).toBe(`the model is 5.000001 MB; ${glbAdvice}`)
  })

  it('refuses a Git LFS pointer (B2)', () => {
    const message =
      "the model is a Git LFS pointer, not the model: the course build doesn't fetch LFS files. Keep the file in git itself (git lfs untrack, then commit it again)"
    expect(modelBytesProblem(lfsPointer(), 'stl')).toBe(message)
    expect(modelBytesProblem(lfsPointer(), 'glb')).toBe(message)
  })

  it('refuses an STL that is neither binary nor text, as STLLoader tells them apart (B3)', () => {
    const message = "the model isn't an STL file: a binary STL is 84 bytes plus 50 per triangle, and a text STL starts with 'solid'. Export it again"
    expect(modelBytesProblem(withExtraByte(binaryStl()), 'stl')).toBe(message)
    expect(modelBytesProblem(new ArrayBuffer(0), 'stl')).toBe(message)
    expect(modelBytesProblem(glb(), 'stl')).toBe(message)
    // binary by its length, whatever its header says
    expect(modelBytesProblem(binaryStl(box([0, 0, 0], [1, 1, 1]), { header: 'solid part' }), 'stl')).toBeNull()
    // text after a byte order mark; with a count that doesn't fit, a 'solid' header reads as text (B10 is after the parse)
    const text = new Uint8Array(textStl())
    const marked = new Uint8Array(text.length + 3)
    marked.set([0xef, 0xbb, 0xbf])
    marked.set(text, 3)
    expect(modelBytesProblem(marked.buffer, 'stl')).toBeNull()
    expect(modelBytesProblem(binaryStl(undefined, { header: 'solid part', count: 0 }), 'stl')).toBeNull()
  })

  it("refuses a .glb that isn't binary glTF 2.0 (B4)", () => {
    const message = "the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)"
    const patched = (offset: number, value: number) => {
      const bytes = glb()
      new DataView(bytes).setUint32(offset, value, true)
      return bytes
    }
    expect(modelBytesProblem(binaryStl(), 'glb')).toBe(message)
    expect(modelBytesProblem(new ArrayBuffer(12), 'glb')).toBe(message)
    expect(modelBytesProblem(withExtraByte(glb()), 'glb')).toBe(message)
    expect(modelBytesProblem(patched(0, 0x46546c66), 'glb')).toBe(message) // not 'glTF'
    expect(modelBytesProblem(patched(4, 1), 'glb')).toBe(message) // the GLB version
    expect(modelBytesProblem(patched(16, 0x004e4942), 'glb')).toBe(message) // a binary chunk first
    expect(modelBytesProblem(patched(12, 1_000_000), 'glb')).toBe(message) // a JSON chunk longer than the file
    expect(modelBytesProblem(glb({ edits: [glbEdits.version('1.0')] }), 'glb')).toBe(message)
    // JSON that doesn't parse
    const broken = glb()
    new Uint8Array(broken)[20] = 0x7d // '}'
    expect(modelBytesProblem(broken, 'glb')).toBe(message)
  })

  it('walks every chunk as GLTFLoader does (B4)', () => {
    const message = "the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)"
    // GLTFLoader keeps the last JSON chunk: a second one would be read in place of the one checked
    const outside = { asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: 'https://example.invalid/model.bin' }] }
    expect(modelBytesProblem(withGlbTail(glb(), glbChunk('JSON', outside)), 'glb')).toBe(message)
    expect(modelBytesProblem(withGlbTail(glb({ meshes: [] }), glbChunk('JSON', outside)), 'glb')).toBe(message)
    // a chunk longer than what is left of the file, and a chunk's start without its type
    expect(modelBytesProblem(withGlbTail(glb(), glbChunk('BIN', new Uint8Array(4), { length: 100 })), 'glb')).toBe(message)
    expect(modelBytesProblem(withGlbTail(glb(), new Uint8Array(4)), 'glb')).toBe(message)
    const shortBinary = glb()
    new DataView(shortBinary).setUint32(new DataView(shortBinary).getUint32(12, true) + 20, 1_000_000, true)
    expect(modelBytesProblem(shortBinary, 'glb')).toBe(message)
  })

  it('refuses a list GLTFLoader reads written as anything else (B4)', () => {
    const message = "the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)"
    // GLTFLoader indexes it as it would a list and fetches the address: read as a list, nothing would be refused
    const objectBuffers = glb({
      edits: [
        (json) => {
          json.buffers = { 0: { byteLength: json.buffers[0].byteLength, uri: 'data:application/octet-stream;base64,AAAA' } }
        },
      ],
    })
    expect(modelBytesProblem(objectBuffers, 'glb')).toBe(message)
    const lists = ['accessors', 'animations', 'buffers', 'bufferViews', 'cameras', 'extensionsRequired', 'extensionsUsed', 'images']
    lists.push('materials', 'meshes', 'nodes', 'samplers', 'scenes', 'skins', 'textures')
    for (const name of lists) {
      for (const value of [{}, { 0: {} }, 'x', 0, null]) {
        expect(modelBytesProblem(glb({ edits: [(json) => (json[name] = value)] }), 'glb'), `${name}: ${JSON.stringify(value)}`).toBe(message)
      }
    }
    // a buffer view of any buffer but 0, the GLB's own: as '0', GLTFLoader fetches ''
    expect(modelBytesProblem(glb({ edits: [(json) => (json.bufferViews[0].buffer = '0')] }), 'glb')).toBe(message)
    expect(modelBytesProblem(glb({ edits: [(json) => delete json.bufferViews[0].buffer] }), 'glb')).toBe(message)
  })

  it('asks how a GLB with textures looks when its object has no material: line (B5, decision 10)', () => {
    const message =
      "the model has textures: write material: file to show them, with the file's own colours, or a colour such as material: grey to colour it all with that"
    expect(MODEL_TEXTURES_UNCHOSEN).toBe(message)
    const textured = [
      glb({ edits: [glbEdits.image()] }),
      glb({ edits: [(json) => (json.textures = [{}])] }),
      ...['KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif'].map((name) => glb({ edits: [glbEdits.extension(name, false)] })),
      textureBox(),
    ]
    for (const file of textured.slice(0, 2)) expect(modelBytesProblem(file, 'glb')).toBe(message)
    expect(modelBytesProblem(textureBox(), 'glb')).toBe(message)
    // textures material: file couldn't show either are said at once, not after material: file is written
    const blender = "in Blender's glTF export, under Data > Material, Images: JPEG Format, with Create WebP off"
    for (const [k, [name, kind]] of [
      ['KHR_texture_basisu', 'KTX2'],
      ['EXT_texture_webp', 'WebP'],
      ['EXT_texture_avif', 'AVIF'],
    ].entries()) {
      expect(modelBytesProblem(textured[2 + k], 'glb')).toBe(
        `the model's textures are ${kind} (${name}), which a lecture can't show: export the textures as PNG or JPEG (${blender}), ` +
          'and write material: file to show them, or a colour such as material: grey to colour it all with that',
      )
    }
    // with a preset, its materials and textures are left out, whatever they are
    for (const file of textured) expect(modelBytesProblem(file, 'glb', 'preset')).toBeNull()
    expect(modelBytesProblem(glb({ edits: [glbEdits.extension('KHR_texture_basisu')] }), 'glb', 'preset')).toBeNull()
    // and a GLB without textures has no need to say
    expect(modelBytesProblem(glb({ materials: [{ pbrMetallicRoughness: { metallicFactor: 1 } }] }), 'glb')).toBeNull()
  })

  it('refuses data outside the file (B6)', () => {
    const message = 'the model keeps data outside the .glb (in another file or a data: address): export it as one self-contained .glb'
    expect(modelBytesProblem(glb({ edits: [glbEdits.bufferUri()] }), 'glb')).toBe(message)
    expect(modelBytesProblem(glb({ edits: [glbEdits.twoBuffers()] }), 'glb')).toBe(message)
  })

  it('refuses compression, naming it, before the required-extension message (B7)', () => {
    for (const name of ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression']) {
      expect(modelBytesProblem(glb({ edits: [glbEdits.extension(name)] }), 'glb')).toBe(
        `the model is compressed (${name}), which the lecture file can't unpack offline: export it without compression`,
      )
    }
    // GLTFLoader reads a meshopt buffer view whatever extensionsUsed lists, and asks for the buffer it names
    const meshopt = glb({ edits: [(json) => (json.bufferViews[0].extensions = { EXT_meshopt_compression: { buffer: '0', byteLength: 4 } })] })
    expect(modelBytesProblem(meshopt, 'glb')).toBe(
      "the model is compressed (EXT_meshopt_compression), which the lecture file can't unpack offline: export it without compression",
    )
  })

  it('refuses bones and GPU instancing (B8)', () => {
    const bones = "the model has bones (a skin), which a lecture can't show: apply the armature, or export without it"
    const instancing = 'the model uses GPU instancing: export it without GPU instances'
    expect(modelBytesProblem(glb({ edits: [glbEdits.skin()] }), 'glb')).toBe(bones)
    expect(modelBytesProblem(glb({ edits: [glbEdits.extension('EXT_mesh_gpu_instancing')] }), 'glb')).toBe(instancing)
    // on a node, as GLTFLoader reads them: a skin without skins, and instancing extensionsUsed doesn't list
    expect(modelBytesProblem(glb({ edits: [(json) => (json.nodes[0].skin = 0)] }), 'glb')).toBe(bones)
    expect(modelBytesProblem(glb({ edits: [glbEdits.instancedNode()] }), 'glb')).toBe(instancing)
  })

  it('refuses a required extension lysark does not read, and allows the ones it can do without (B9)', () => {
    expect(modelBytesProblem(glb({ edits: [glbEdits.extension('EXT_structural_metadata')] }), 'glb')).toBe(
      "the model needs the glTF extension 'EXT_structural_metadata', which lysark doesn't read: export it without it",
    )
    for (const name of ['KHR_mesh_quantization', 'KHR_materials_emissive_strength', 'KHR_materials_transmission', 'KHR_texture_transform', 'KHR_lights_punctual']) {
      expect(modelBytesProblem(glb({ edits: [glbEdits.extension(name)] }), 'glb')).toBeNull()
    }
    // only used, not required: the loader does without it
    expect(modelBytesProblem(glb({ edits: [glbEdits.extension('EXT_structural_metadata', false)] }), 'glb')).toBeNull()
  })
})

describe('material: file, a GLB in its own colours and textures (step 9, decision 10)', () => {
  const notGlb = "the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)"
  const own = (file: ArrayBuffer) => modelBytesProblem(file, 'glb', 'file')
  /** a box with one material, its own colour, as an exporter writes it */
  const coloured = (material: Record<string, unknown>, mesh: Partial<GlbMesh> = {}) => glb({ meshes: [{ material: 0, ...mesh }], materials: [material] })

  it('passes a textured box in PNG or JPEG, up to 2048 pixels on a side, and one in its own colours', () => {
    expect(MAX_TEXTURE_PIXELS).toBe(2048)
    expect(own(textureBox())).toBeNull()
    expect(own(textureBox({ bytes: jpeg(16, 16), mimeType: 'image/jpeg' }))).toBeNull()
    expect(own(textureBox({ bytes: png(2048, 1) }))).toBeNull()
    expect(own(textureBox({ bytes: png(1, 2048) }))).toBeNull()
    expect(own(textureBox({ bytes: jpeg(2048, 2048), mimeType: 'image/jpeg' }))).toBeNull()
    expect(own(coloured({ name: 'blue', pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1], metallicFactor: 0 } }))).toBeNull()
    // one image used by two textures, and a texture by two materials
    const shared = textureBox({}, (json) => {
      json.textures.push({ source: 0 })
      json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0 }, normalTexture: { index: 0 } })
      json.meshes[0].primitives.push({ ...json.meshes[0].primitives[0], material: 1 })
    })
    expect(own(shared)).toBeNull()
  })

  it('refuses an image over 2048 pixels on a side, naming it and its size', () => {
    const smaller =
      "a texture may be at most 2048 pixels on a side. Scale the image down (in Blender's Image Editor, Image > Resize, then Image > Save) " +
      'and export again, or write a colour such as material: grey'
    expect(own(textureBox({ name: 'label', bytes: png(2049, 1) }))).toBe(`the model's image 'label' is 2049 x 1 pixels: ${smaller}`)
    expect(own(textureBox({ name: 'label', bytes: png(1, 2049) }))).toBe(`the model's image 'label' is 1 x 2049 pixels: ${smaller}`)
    // one past the 16384 a side an image the model loads may have, too, as it is drawn
    expect(own(textureBox({ name: 'label', bytes: jpeg(20000, 16), mimeType: 'image/jpeg' }))).toBe(
      `the model's image 'label' is 20000 x 16 pixels: ${smaller}`,
    )
    // the size from a JPEG's frame header, a progressive one's too; an image without a name by its place
    expect(own(textureBox({ name: '', bytes: jpeg(4096, 3072, { frame: 0xc2 }), mimeType: 'image/jpeg' }))).toBe(
      `the model's image number 1 is 4096 x 3072 pixels: ${smaller}`,
    )
  })

  describe('the side limit, read for an image three draws only (the author, 2026-12-04)', () => {
    /**
     * A box showing a small image, and a box showing one 4096 pixels wide (each a JPEG of its own
     * bytes); `edit` then
     */
    const wide = (edit?: GlbEdit, more: GlbTexture[] = []) =>
      glb({
        meshes: [0, 1].map((k): GlbMesh => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
        materials: ['small', 'wide'].map((name, k) => ({ name, pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
        textures: [
          { name: 'small', bytes: jpeg(16, 16, { mark: 0 }), mimeType: 'image/jpeg' },
          { name: 'wide', bytes: jpeg(4096, 16, { mark: 1 }), mimeType: 'image/jpeg' },
          ...more,
        ],
        edits: edit ? [edit] : [],
      })
    const refused = (name: string) =>
      `the model's image '${name}' is 4096 x 16 pixels: a texture may be at most 2048 pixels on a side. Scale the image down ` +
      "(in Blender's Image Editor, Image > Resize, then Image > Save) and export again, or write a colour such as material: grey"
    /** the wide box's material shows the small image instead */
    const small = (json: GlbJson) => (json.materials[1].pbrMetallicRoughness.baseColorTexture.index = 0)

    it('refuses one a texture three draws reads, naming the image that texture names', () => {
      expect(own(wide())).toBe(refused('wide'))
      // also when a part three doesn't draw reads it too: the wide box on points as well
      const twice = (json: GlbJson) => json.meshes[1].primitives.push({ ...json.meshes[1].primitives[0], mode: 0 })
      expect(own(wide(twice))).toBe(refused('wide'))
      // a third image of the second's bytes, which lysark's loader reads as one: the one the drawn
      // texture names, though the second's texture comes first (no material uses it)
      const again = (json: GlbJson) => (json.materials[1].pbrMetallicRoughness.baseColorTexture.index = 2)
      const copy: GlbTexture[] = [{ name: 'wide again', bytes: jpeg(4096, 16, { mark: 1 }), mimeType: 'image/jpeg' }]
      expect(own(wide(again, copy))).toBe(refused('wide again'))
      // so too when a texture three doesn't draw reads the second first, so its picture is the one
      // GLTFLoader keeps for both: the small box's clearcoat, at 0
      const coatFirst = (json: GlbJson) => {
        again(json)
        json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 1 } } }
      }
      expect(own(wide(coatFirst, copy))).toBe(refused('wide again'))
      // and so before an image of the same bytes that comes first and is only loaded, past the 16384
      // a side such an image may have: the clearcoat's at 0 of a box whose colour shows the second
      const twins = glb({
        meshes: [{ uvs: true, material: 0 }],
        materials: [
          {
            pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0 },
            extensions: { KHR_materials_clearcoat: { clearcoatTexture: { index: 0 } } },
          },
        ],
        textures: ['coat', 'colour'].map((name): GlbTexture => ({ name, bytes: jpeg(20000, 16, { mark: 1 }), mimeType: 'image/jpeg' })),
      })
      expect(own(twins)).toBe(refused('colour').replace('4096', '20000'))
      // with limits off, it is taken
      expect(modelBytesProblem(wide(), 'glb', 'file', undefined, 'off')).toBeNull()
    })

    it('passes one three never uploads, as the total leaves it out', () => {
      // a texture no material uses, and no texture at all
      expect(own(wide(small))).toBeNull()
      const bare = (json: GlbJson) => {
        small(json)
        json.textures.pop()
      }
      expect(own(wide(bare))).toBeNull()
      // its box in another of the file's scenes, in no scene, or on points
      expect(own(wide((json) => (json.scenes = [{ nodes: [0] }, { nodes: [1] }])))).toBeNull()
      expect(own(wide((json) => (json.scenes[0].nodes = [0])))).toBeNull()
      expect(own(wide((json) => (json.meshes[1].primitives[0].mode = 0)))).toBeNull()
      // cut out, its alpha under the cutoff, which parseModel hides
      const cut = (json: GlbJson) => {
        json.materials[1].alphaMode = 'MASK'
        json.materials[1].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 0.2]
      }
      expect(own(wide(cut))).toBeNull()
      // a clearcoat's, with the clearcoat at 0; drawn at 1
      const coat = (clearcoat: Record<string, unknown>) => (json: GlbJson) => {
        small(json)
        json.materials[1].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 1 }, ...clearcoat } }
      }
      expect(own(wide(coat({})))).toBeNull()
      expect(own(wide(coat({ clearcoatFactor: 1 })))).toBe(refused('wide'))
    })

    it("holds one the model loads but doesn't show to 16384 pixels a side, so a browser can open it", () => {
      /** a third image, `width` x `height`, which the small box's clearcoat at 0 reads; the wide box shows the small one */
      const huge = (width: number, height: number, edit?: GlbEdit) =>
        wide(
          (json) => {
            small(json)
            json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 2 } } }
            edit?.(json)
          },
          [{ name: 'huge', bytes: jpeg(width, height, { mark: 2 }), mimeType: 'image/jpeg' }],
        )
      const opens = (width: number, height: number) =>
        `the model's image 'huge' is ${width} x ${height} pixels: the model doesn't show it, but loads it, and an image it ` +
        "loads may be at most 16384 pixels on a side, so that a browser can open it. Scale the image down (in Blender's Image Editor, " +
        'Image > Resize, then Image > Save) and export again, or write a colour such as material: grey'
      expect(own(huge(16384, 16))).toBeNull()
      expect(own(huge(16385, 16))).toBe(opens(16385, 16))
      expect(own(huge(16, 16385))).toBe(opens(16, 16385))
      // shown by a box in another of the file's scenes, which GLTFLoader loads too
      const elsewhere = (json: GlbJson) => {
        delete json.materials[0].extensions
        json.materials[1].pbrMetallicRoughness.baseColorTexture.index = 2
        json.scenes = [{ nodes: [0] }, { nodes: [1] }]
      }
      expect(own(huge(30000, 16, elsewhere))).toBe(opens(30000, 16))
      // the file's first image too
      const first = glb({
        meshes: [{ uvs: true, material: 0 }],
        materials: [
          {
            pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0 },
            extensions: { KHR_materials_clearcoat: { clearcoatTexture: { index: 0 } } },
          },
        ],
        textures: [
          { name: 'huge', bytes: jpeg(30000, 16, { mark: 2 }), mimeType: 'image/jpeg' },
          { name: 'small', bytes: jpeg(16, 16, { mark: 0 }), mimeType: 'image/jpeg' },
        ],
      })
      expect(own(first)).toBe(opens(30000, 16))
      // of two images of the same bytes, both only loaded, the first in the file, though the
      // second's texture is read first, so its picture is the one GLTFLoader keeps for both
      const twice = wide(
        (json) => {
          small(json)
          json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 3 } } }
          json.materials[1].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 2 } } }
        },
        ['huge', 'huge again'].map((name): GlbTexture => ({ name, bytes: jpeg(30000, 16, { mark: 2 }), mimeType: 'image/jpeg' })),
      )
      expect(own(twice)).toBe(opens(30000, 16))
      // one no loaded texture names is never opened
      expect(own(huge(30000, 16, (json) => delete json.materials[0].extensions))).toBeNull()
      // with limits off, as the side limit is
      expect(modelBytesProblem(huge(30000, 16), 'glb', 'file', undefined, 'off')).toBeNull()
      // a course scene's model is told the same, without the colour
      expect(modelBytesProblem(huge(16385, 16), 'glb', 'brought')).toBe(opens(16385, 16).replace(', or write a colour such as material: grey', ''))
    })

    it('says a side over the limit before a total over it, which names no image to scale down', () => {
      // four more boxes, each showing a 2048 x 2048 image of its own (texture k is image k)
      const four = (json: GlbJson) => {
        for (let k = 2; k < 6; k++) {
          json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })
          json.meshes.push({ ...json.meshes[0], primitives: [{ ...json.meshes[0].primitives[0], material: k }] })
          json.nodes.push({ mesh: json.meshes.length - 1 })
          json.scenes[0].nodes.push(json.nodes.length - 1)
        }
      }
      const photos = [2, 3, 4, 5].map((k): GlbTexture => ({ name: `photo ${k}`, bytes: jpeg(2048, 2048, { mark: k }), mimeType: 'image/jpeg' }))
      expect(own(wide(four, photos))).toBe(refused('wide'))
    })
  })

  describe('a total of texture pixels per file (the author, 2026-11-26)', () => {
    /** a box for each image, its material showing that image (a JPEG: a few kB in the file at any size) */
    const photos = (sizes: Array<[number, number]>, edit?: GlbEdit) =>
      glb({
        meshes: sizes.map((_, k): GlbMesh => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
        materials: sizes.map((_, k) => ({ name: `photo ${k + 1}`, pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
        // each image's bytes its own: lysark's loader reads images of the same bytes as one
        textures: sizes.map(([width, height], k) => ({ name: `photo ${k + 1}`, bytes: jpeg(width, height, { mark: k }), mimeType: 'image/jpeg' })),
        edits: edit ? [edit] : [],
      })
    const full = (): Array<[number, number]> => [
      [2048, 2048],
      [2048, 2048],
      [2048, 2048],
      [2048, 2048],
    ]
    const limit =
      "a model may have at most 16,777,216, four 2048 x 2048 textures' worth (about 90 MB of the graphics card's memory). " +
      "Use fewer textures or smaller ones (in Blender's Image Editor, Image > Resize, then Image > Save) and export again, " +
      'or write a colour such as material: grey'

    it('passes four 2048 x 2048 textures, and refuses one pixel more, naming the file, the total and the limit', () => {
      expect(MAX_TEXTURE_TOTAL_PIXELS).toBe(16_777_216)
      expect(own(photos(full()))).toBeNull()
      const over = photos([...full(), [1, 1]])
      expect(modelBytesProblem(over, 'glb', 'file', 'models/photos.glb')).toBe(
        `the model 'models/photos.glb' has 16,777,217 pixels of textures in all (5 images); ${limit}`,
      )
      // without a path, as a test may ask
      expect(own(over)).toBe(`the model has 16,777,217 pixels of textures in all (5 images); ${limit}`)
      // with a colour, the textures are left out, however many
      expect(modelBytesProblem(over, 'glb', 'preset')).toBeNull()
      // smaller images add up the same way
      expect(own(photos([[2048, 2048], [2048, 2048], [2048, 2048], [2048, 2047], [2048, 1]]))).toBeNull()
      expect(own(photos([[2048, 2048], [2048, 2048], [2048, 2048], [2048, 2048], [16, 16], [8, 8]]))).toMatch(
        /^the model has 16,777,536 pixels of textures in all \(6 images\);/,
      )
    })

    it('counts an image once, however many textures and materials read it the same way', () => {
      // a fifth material showing the first image again, through a texture of its own and through the first one
      const again = photos(full(), (json) => {
        json.textures.push({ source: 0 })
        json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: 4 }, metallicFactor: 0 }, normalTexture: { index: 0 } })
        json.meshes[0].primitives.push({ ...json.meshes[0].primitives[0], material: 4 })
      })
      expect(own(again)).toBeNull()
    })

    it("doesn't count an image no material's texture uses, which is never loaded", () => {
      // a fifth image with a texture no material uses: its material shows the first image instead
      const unused = photos([...full(), [2048, 2048]], (json) => (json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0))
      expect(own(unused)).toBeNull()
      // and with no texture at all
      const bare = photos([...full(), [2048, 2048]], (json) => {
        json.textures.pop()
        json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0
      })
      expect(own(bare)).toBeNull()
      // a material using it counts it, in an extension's texture too
      expect(own(photos([...full(), [2048, 2048]]))).toMatch(/^the model has 20,971,520 pixels of textures in all \(5 images\);/)
      const coat = (clearcoat: Record<string, unknown>) =>
        photos([...full(), [2048, 2048]], (json) => {
          json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0
          json.materials[4].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 4 }, ...clearcoat } }
        })
      expect(own(coat({ clearcoatFactor: 1 }))).toMatch(/^the model has 20,971,520 pixels of textures in all/)
      // but one three doesn't draw, so never uploads: a clearcoat with none (GLTFLoader's clearcoat 0)
      expect(own(coat({}))).toBeNull()
      expect(own(coat({ clearcoatFactor: 0 }))).toBeNull()
    })

    describe('as the graphics card holds them: a copy of an image for each way it is read (three r185)', () => {
      /**
       * Images of `sizes`, and the first read again by a material of its own
       * for each of `samplers`, through a texture of its own with that
       * sampler (none for undefined), as its base colour; `edit` then
       */
      const firstAgain = (sizes: Array<[number, number]>, samplers: Array<Record<string, unknown> | undefined>, edit?: GlbEdit) =>
        photos(sizes, (json) => {
          for (const sampler of samplers) {
            if (sampler) json.samplers = [...(json.samplers ?? []), sampler]
            json.textures.push({ source: 0, ...(sampler ? { sampler: json.samplers.length - 1 } : {}) })
            json.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0 } })
            json.meshes[0].primitives.push({ ...json.meshes[0].primitives[0], material: json.materials.length - 1 })
          }
          edit?.(json)
        })
      /** the message for 4 images and one copy more */
      const fiveCopies =
        `the model has 20,971,520 pixels of textures in all (4 images, held as 5 copies); ` +
        limit.replace(
          ' Use fewer',
          " The graphics card holds an image once for each Interpolation and Extension its Image Texture nodes in Blender give it, " +
            'and can hold it twice when it is both a colour and other data, such as a normal map. Use fewer',
        )

      it('counts an image again for each filter and wrap it is read with, as three uploads it again', () => {
        expect(own(firstAgain(full(), [{ magFilter: 9728 }]))).toBe(fiveCopies)
        // one image read five ways is five copies; four ways fits
        const ways = [{ wrapS: 33071 }, { wrapT: 33648 }, { magFilter: 9728 }, { minFilter: 9729 }]
        expect(own(firstAgain([[2048, 2048]], ways))).toMatch(/^the model has 20,971,520 pixels of textures in all \(1 image, held as 5 copies\);/)
        expect(own(firstAgain([[2048, 2048]], ways.slice(1)))).toBeNull()
      })

      it('counts samplers that read an image the same way once, as GLTFLoader reads them', () => {
        // none, an empty one, glTF's defaults written out, values GLTFLoader doesn't know (read as the defaults) and a number as text
        const same = [undefined, {}, { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }, { magFilter: 1234, wrapS: 'repeat' }, { minFilter: '9987' }]
        expect(own(firstAgain(full(), same))).toBeNull()
        // a name three's tables have from Object's prototype is read as itself, not as the default
        expect(own(firstAgain(full(), [{ magFilter: 'constructor' }]))).toMatch(/\(4 images, held as 5 copies\)/)
      })

      it('counts a copy for an offset, scale or turn once, as it shares the upload', () => {
        const offset = firstAgain(full(), [undefined], (json) => {
          json.extensionsUsed = ['KHR_texture_transform']
          json.materials[4].pbrMetallicRoughness.baseColorTexture.extensions = { KHR_texture_transform: { offset: [0.5, 0], scale: [2, 2] } }
        })
        expect(own(offset)).toBeNull()
      })

      it('counts an image read as a colour and as data twice, unless both read the same texture uncopied', () => {
        // the first material's normal map is its base colour's texture: one texture, in sRGB
        expect(own(firstAgain(full(), [], (json) => (json.materials[0].normalTexture = { index: 0 })))).toBeNull()
        // through a texture of its own, with a sampler that reads it the same way: uploaded again, not in sRGB
        const apart = (slot: string) =>
          firstAgain(full(), [], (json) => {
            json.samplers = [{}, {}]
            json.textures[0].sampler = 0
            json.textures.push({ source: 0, sampler: 1 })
            json.materials[0][slot] = { index: 4 }
          })
        expect(own(apart('normalTexture'))).toBe(fiveCopies)
        // an emissive texture is a colour too: in sRGB, the same upload as the base colour's
        expect(own(apart('emissiveTexture'))).toBeNull()
        // or through a copy for a turn, made after the base colour set sRGB on the texture, which it keeps
        const turned = firstAgain(full(), [], (json) => {
          json.extensionsUsed = ['KHR_texture_transform']
          json.materials[0].normalTexture = { index: 0, extensions: { KHR_texture_transform: { rotation: 1 } } }
        })
        expect(own(turned)).toBeNull()
      })

      it('counts a copy made before a colour sets sRGB on its texture apart, in the order GLTFLoader loads the materials', () => {
        /** the first material's normal map is the second image, which the second material, loaded after it, reads as its colour */
        const early = (normal: Record<string, unknown>, edit?: GlbEdit) =>
          photos(full(), (json) => {
            json.extensionsUsed = ['KHR_texture_transform']
            json.materials[0].normalTexture = { index: 1, ...normal }
            edit?.(json)
          })
        const turn = { extensions: { KHR_texture_transform: { rotation: 1 } } }
        // uncopied, it is the texture the colour sets sRGB on later: one upload
        expect(own(early({}))).toBeNull()
        // a copy made before that, without a colour space: apart
        expect(own(early(turn))).toBe(fiveCopies)
        expect(own(early({ texCoord: 1 }))).toBe(fiveCopies)
        // no copy: a transform that changes nothing, and the texture's own texCoord at 0 or below (Blender
        // writes -1 for none), which GLTFLoader copies for only above 0
        const transform = (value: unknown) => ({ extensions: { KHR_texture_transform: value } })
        for (const same of [transform({}), transform({ texCoord: 0 }), transform(null), { texCoord: -1 }, { texCoord: 0 }]) {
          expect(own(early(same)), JSON.stringify(same)).toBeNull()
        }
        // the second material loaded first: its node first in the scene
        expect(own(early(turn, (json) => (json.scenes[0].nodes = [1, 0, 2, 3])))).toBeNull()
        // a node's mesh before its children's: the second's node above the first's, and the other way round
        const above = (json: GlbJson) => {
          json.nodes[1].children = [0]
          json.scenes[0].nodes = [1, 2, 3]
        }
        expect(own(early(turn, above))).toBeNull()
        const below = (json: GlbJson) => {
          json.nodes[0].children = [1]
          json.scenes[0].nodes = [0, 2, 3]
        }
        expect(own(early(turn, below))).toBe(fiveCopies)
        // depth first: the first's node two below a node that holds the second's beside them
        const deep = (json: GlbJson) => {
          json.nodes.push({ children: [0] }, { children: [4, 1] })
          json.scenes[0].nodes = [5, 2, 3]
        }
        expect(own(early(turn, deep))).toBe(fiveCopies)
        // each scene's in turn, whichever the model shows
        const scenes = (json: GlbJson) => {
          json.scenes = [{ nodes: [1] }, { nodes: [0, 1, 2, 3] }]
          json.scene = 1
        }
        expect(own(early(turn, scenes))).toBeNull()
        // and the nodes an animation moves after every scene's: the second material's, which no scene has,
        // after the copy, made before the third's emission sets sRGB on the texture
        const animated = (json: GlbJson) => {
          json.scenes[0].nodes = [0, 2, 3]
          json.animations = [{ channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }]
          json.materials[2].emissiveTexture = { index: 1 }
        }
        expect(own(early(turn, animated))).toBe(fiveCopies)
        // though not drawn, it sets sRGB on the texture all the same: the first's normal map, uncopied, is an
        // upload apart from the third's occlusion, a copy made before
        const unshown = (json: GlbJson) => {
          animated(json)
          delete json.materials[2].emissiveTexture
          json.materials[2].occlusionTexture = { index: 1, ...turn }
        }
        expect(own(early({}, unshown))).toBe(fiveCopies)
        // as does a material parseModel hides, cut out by its colour: the second's, loaded after the third's copy
        const cutAway = (json: GlbJson) => {
          json.scenes[0].nodes = [0, 2, 3, 1]
          json.materials[2].occlusionTexture = { index: 1, ...turn }
          json.materials[1].alphaMode = 'MASK'
          json.materials[1].pbrMetallicRoughness.baseColorFactor = [1, 1, 1, 0.2]
        }
        expect(own(early({}, cutAway))).toBe(fiveCopies)
        // but a material no node has is never loaded, and its colour sets sRGB on nothing
        const unloaded = (json: GlbJson) => {
          unshown(json)
          delete json.animations
        }
        expect(own(early({}, unloaded))).toBeNull()
      })

      it("counts only the textures three draws: the shown scene's triangles', an unlit material's colour only, an extension's GLTFLoader reads", () => {
        /** a fifth image, which the fifth material reads as its colour */
        const fifth = (edit: GlbEdit) => photos([...full(), [2048, 2048]], edit)
        const five = /^the model has 20,971,520 pixels of textures in all \(5 images\);/
        // its node in no scene; or only one an animation moves, which GLTFLoader loads, but parseModel plays none
        expect(own(fifth((json) => (json.scenes[0].nodes = [0, 1, 2, 3])))).toBeNull()
        const animated = (json: GlbJson) => {
          json.scenes[0].nodes = [0, 1, 2, 3]
          json.animations = [{ channels: [{ sampler: 0, target: { node: 4, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }]
        }
        expect(own(fifth(animated))).toBeNull()
        // in a scene the model doesn't show: the file's scene, or else its first (Blender writes every scene)
        expect(own(fifth((json) => (json.scenes = [{ nodes: [0, 1, 2, 3] }, { nodes: [4] }])))).toBeNull()
        expect(own(fifth((json) => (json.scenes = [{ nodes: [4] }, { nodes: [0, 1, 2, 3, 4] }])))).toBeNull()
        const second = (json: GlbJson) => {
          json.scenes = [{ nodes: [4] }, { nodes: [0, 1, 2, 3, 4] }]
          json.scene = 1
        }
        expect(own(fifth(second))).toMatch(five)
        // a scene the file doesn't have, or names other than by its index
        expect(own(fifth((json) => (json.scene = 1)))).toBe(notGlb)
        expect(own(fifth((json) => (json.scene = '0')))).toBe(notGlb)
        // on points or lines, which parseModel drops; a strip or fan of triangles is drawn
        for (const mode of [0, 1, 2, 3]) expect(own(fifth((json) => (json.meshes[4].primitives[0].mode = mode))), `mode ${mode}`).toBeNull()
        for (const mode of [4, 5, 6]) expect(own(fifth((json) => (json.meshes[4].primitives[0].mode = mode))), `mode ${mode}`).toMatch(five)
        // a file that names no scene shows its first
        const unnamed = (scenes: number[][]) => (json: GlbJson) => {
          json.scenes = scenes.map((nodes) => ({ nodes }))
          delete json.scene
        }
        expect(own(fifth(unnamed([[0, 1, 2, 3, 4]])))).toMatch(five)
        expect(own(fifth(unnamed([[0, 1, 2, 3, 4], [0, 1, 2, 3]])))).toMatch(five)
        expect(own(fifth(unnamed([[0, 1, 2, 3], [0, 1, 2, 3, 4]])))).toBeNull()
        // cut out (alpha mode MASK) with its colour's alpha alone under the cutoff, 0.5 when the file gives none,
        // which parseModel hides; compared as three compares them, so an alpha of null is 0
        const cut = (alpha: unknown, values: Record<string, unknown> = {}) => (json: GlbJson) => {
          Object.assign(json.materials[4], { alphaMode: 'MASK', ...values })
          json.materials[4].pbrMetallicRoughness.baseColorFactor = alpha === undefined ? [1, 1, 1] : [1, 1, 1, alpha]
        }
        expect(own(fifth(cut(0.2)))).toBeNull()
        expect(own(fifth(cut(0.5, { alphaCutoff: 0.6 })))).toBeNull()
        expect(own(fifth(cut(null)))).toBeNull()
        expect(modelBytesProblem(fifth(cut(0.2, { alphaCutoff: '0.6' })), 'glb', 'brought')).toBeNull()
        expect(own(fifth(cut(0.2, { alphaCutoff: 0.2 })))).toMatch(five)
        expect(own(fifth(cut(0.6)))).toMatch(five)
        expect(own(fifth(cut(0.2, { alphaCutoff: 0 })))).toMatch(five)
        expect(own(fifth(cut(-1, { alphaCutoff: 0 })))).toMatch(five)
        expect(modelBytesProblem(fifth(cut(0.2, { alphaCutoff: null })), 'glb', 'brought')).toMatch(five)
        expect(own(fifth((json) => (json.materials[4].alphaMode = 'MASK')))).toMatch(five)
        expect(own(fifth(cut(1, { alphaCutoff: 1.5 })))).toMatch(five)
        expect(own(fifth(cut(undefined)))).toMatch(five)
        expect(own(fifth(cut(0.2, { alphaMode: 'OPAQUE' })))).toMatch(five)
        // its colour not a list, which glTF doesn't allow: GLTFLoader takes no alpha from it, and three draws it
        const unlisted = (colour: unknown) => (json: GlbJson) => {
          cut(0.2)(json)
          json.materials[4].pbrMetallicRoughness.baseColorFactor = colour
        }
        expect(own(fifth(unlisted({ 3: 0.2 })))).toMatch(five)
        expect(own(fifth(unlisted('1110.2')))).toMatch(five)
        // its material unlit: its colour is loaded, but not the normal map of another unlit one
        const unlit = (json: GlbJson, k: number) => {
          json.extensionsUsed = ['KHR_materials_unlit']
          json.materials[k].extensions = { KHR_materials_unlit: {} }
        }
        expect(own(fifth((json) => unlit(json, 4)))).toMatch(five)
        const unlitNormal = (json: GlbJson) => {
          unlit(json, 0)
          json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0
          json.materials[0].normalTexture = { index: 4 }
        }
        expect(own(fifth(unlitNormal))).toBeNull()
        // in an extension GLTFLoader doesn't read, never loaded
        const other = (json: GlbJson) => {
          json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0
          json.materials[0].extensions = { KHR_materials_other: { otherTexture: { index: 4 } } }
        }
        expect(own(fifth(other))).toBeNull()
      })

      it("counts only the maps three draws: an extension's whose factor GLTFLoader leaves at 0 is never uploaded", () => {
        const five = /^the model has 20,971,520 pixels of textures in all \(5 images\);/
        /** the fifth image read only by the first material, in the extensions given; brought, as material: file refuses glass */
        const fifth = (extensions: Record<string, unknown>) =>
          modelBytesProblem(
            photos([...full(), [2048, 2048]], (json) => {
              json.materials[4].pbrMetallicRoughness.baseColorTexture.index = 0
              json.materials[0].extensions = extensions
            }),
            'glb',
            'brought',
          )
        const map = { index: 4 }
        // drawn with the factor (strength) above 0 only, compared as three compares it
        const factored: Array<[string, string, string]> = [
          ['KHR_materials_clearcoat', 'clearcoatTexture', 'clearcoatFactor'],
          ['KHR_materials_clearcoat', 'clearcoatRoughnessTexture', 'clearcoatFactor'],
          ['KHR_materials_clearcoat', 'clearcoatNormalTexture', 'clearcoatFactor'],
          ['KHR_materials_transmission', 'transmissionTexture', 'transmissionFactor'],
          ['KHR_materials_iridescence', 'iridescenceTexture', 'iridescenceFactor'],
          ['KHR_materials_iridescence', 'iridescenceThicknessTexture', 'iridescenceFactor'],
          ['KHR_materials_anisotropy', 'anisotropyTexture', 'anisotropyStrength'],
        ]
        for (const [extension, key, factor] of factored) {
          expect(fifth({ [extension]: { [key]: map } }), key).toBeNull()
          expect(fifth({ [extension]: { [key]: map, [factor]: 0 } }), key).toBeNull()
          expect(fifth({ [extension]: { [key]: map, [factor]: 1 } }), key).toMatch(five)
          expect(fifth({ [extension]: { [key]: map, [factor]: '0.5' } }), key).toMatch(five)
        }
        // a volume's thickness with the transmission's factor, not its own
        expect(fifth({ KHR_materials_volume: { thicknessTexture: map, thicknessFactor: 1 } })).toBeNull()
        expect(fifth({ KHR_materials_volume: { thicknessTexture: map }, KHR_materials_transmission: { transmissionFactor: 1 } })).toMatch(five)
        // always drawn: a sheen's (GLTFLoader sets sheen 1), a specular's, a bump map
        for (const [extension, key] of [
          ['KHR_materials_sheen', 'sheenColorTexture'],
          ['KHR_materials_sheen', 'sheenRoughnessTexture'],
          ['KHR_materials_specular', 'specularTexture'],
          ['KHR_materials_specular', 'specularColorTexture'],
          ['EXT_materials_bump', 'bumpTexture'],
        ]) {
          expect(fifth({ [extension]: { [key]: map } }), key).toMatch(five)
        }
        // nor is its image among those the message names: five drawn, a sixth read only by a clearcoat at 0
        const sixth = photos([...full(), [2048, 2048], [2048, 2048]], (json) => {
          json.materials[5].pbrMetallicRoughness.baseColorTexture.index = 0
          json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 5 } } }
        })
        expect(own(sixth)).toMatch(five)
      })

      it("reads images of the same bytes as lysark's loader does: one texture through one sampler, each image's picture through others", () => {
        /** a fifth image of the second's bytes, the fifth material's colour */
        const again = (edit?: GlbEdit) =>
          own(
            photos([...full(), [2048, 2048]], (json) => {
              json.images[4].bufferView = json.images[1].bufferView
              edit?.(json)
            }),
          )
        expect(again()).toBeNull()
        // its data: address is the same with JPEG named either way
        expect(again((json) => (json.images[4].mimeType = 'image/jpg'))).toBeNull()
        // through a sampler of its own, a texture of its own, which has its own image's picture
        expect(again((json) => {
          json.samplers = [{}]
          json.textures[4].sampler = 0
        })).toMatch(/^the model has 20,971,520 pixels of textures in all \(5 images\);/)
        // two images of the same bytes, through two samplers alike: the texture a sampler's first read
        // makes has that read's image's picture, the other image's for the second material
        const crossed = photos(full(), (json) => {
          json.extensionsUsed = ['KHR_texture_transform']
          json.images[1].bufferView = json.images[0].bufferView
          json.samplers = [{}, {}]
          json.textures = [
            { source: 0, sampler: 0 },
            { source: 1, sampler: 1 },
            { source: 0, sampler: 1 },
            { source: 2 },
          ]
          const turned = (index: number) => ({ index, extensions: { KHR_texture_transform: { rotation: 1 } } })
          json.materials = [
            { normalTexture: turned(1), emissiveTexture: { index: 2 } },
            { normalTexture: turned(0), emissiveTexture: { index: 0 } },
            { pbrMetallicRoughness: { baseColorTexture: { index: 3 }, metallicFactor: 0 } },
            { pbrMetallicRoughness: { metallicFactor: 0 } },
          ]
        })
        expect(own(crossed)).toMatch(/^the model has 20,971,520 pixels of textures in all \(3 images, held as 5 copies\);/)
      })

      it('refuses a file that names a node, mesh or material by other than its index, which GLTFLoader follows past the count', () => {
        const edited = (edit: GlbEdit) => own(photos(full(), edit))
        expect(edited(() => {})).toBeNull()
        const animated = (channel: unknown) => (json: GlbJson) => {
          json.animations = [{ channels: [channel], samplers: [{ input: 0, output: 0 }] }]
        }
        const wrong: Record<string, GlbEdit> = {
          'a scene node by text': (json) => (json.scenes[0].nodes[3] = '3'),
          'a scene node in a list': (json) => (json.scenes[0].nodes[3] = [3]),
          'a scene node past the last': (json) => json.scenes[0].nodes.push(9),
          "a scene's nodes not a list": (json) => (json.scenes[0].nodes = { 0: 0 }),
          'a scene not an object': (json) => json.scenes.push(null),
          'a child by text': (json) => {
            json.nodes[0].children = ['1']
            json.scenes[0].nodes = [0, 2, 3]
          },
          "a node's children not a list": (json) => (json.nodes[0].children = 1),
          'a node not an object': (json) => {
            json.nodes.push(null)
            json.scenes[0].nodes.push(4)
          },
          'a mesh by text': (json) => (json.nodes[0].mesh = '0'),
          'a mesh past the last': (json) => (json.nodes[0].mesh = 9),
          "a mesh's primitives not a list": (json) => (json.meshes[0].primitives = { 0: json.meshes[0].primitives[0] }),
          'a primitive not an object': (json) => json.meshes[0].primitives.push(null),
          "a line primitive's material by text": (json) => json.meshes[0].primitives.push({ ...json.meshes[0].primitives[0], mode: 1, material: '0' }),
          "an animation's target node by text": animated({ sampler: 0, target: { node: '0', path: 'translation' } }),
          'a channel with no target': animated({ sampler: 0 }),
          "an animation's channels not a list": (json) => (json.animations = [{ samplers: [{ input: 0, output: 0 }] }]),
          // GLTFLoader follows a node under itself without end, and leaves one under two nodes under the last it loads
          'a node under itself': (json) => (json.nodes[0].children = [0]),
          'two nodes under each other': (json) => {
            json.nodes[0].children = [1]
            json.nodes[1].children = [0]
            json.scenes[0].nodes = [0, 2, 3]
          },
          'a node under itself that only an animation moves': (json) => {
            json.nodes.push({ children: [4] })
            animated({ sampler: 0, target: { node: 4, path: 'translation' } })(json)
          },
          'a node under two nodes of a scene': (json) => {
            json.nodes.push({ children: [0] }, { children: [0] })
            json.scenes[0].nodes = [4, 5, 1, 2, 3]
          },
          'a node under nodes of two scenes': (json) => {
            json.nodes.push({ children: [0] }, { children: [0] })
            json.scenes = [{ nodes: [4, 1, 2, 3] }, { nodes: [5] }]
          },
          'a node twice under one': (json) => {
            json.nodes[0].children = [1, 1]
            json.scenes[0].nodes = [0, 2, 3]
          },
        }
        for (const [name, edit] of Object.entries(wrong)) expect(edited(edit), name).toBe(notGlb)
        // a node in two scenes with one under it, an animated node under a scene's, a scene's node listed twice:
        // GLTFLoader loads each once, and the walk follows each once
        expect(
          edited((json) => {
            json.nodes[0].children = [1]
            json.scenes = [{ nodes: [0, 2, 3] }, { nodes: [0] }]
          }),
        ).toBeNull()
        expect(
          edited((json) => {
            json.nodes[0].children = [1]
            json.scenes[0].nodes = [0, 2, 3]
            animated({ sampler: 0, target: { node: 1, path: 'translation' } })(json)
          }),
        ).toBeNull()
        expect(edited((json) => json.scenes[0].nodes.push(0))).toBeNull()
        // a channel that moves something other than a node (KHR_animation_pointer), which GLTFLoader passes over
        expect(edited(animated({ sampler: 0, target: { path: 'pointer' } }))).toBeNull()
      })

      it('walks a node with 200,000 nodes under it, as GLTFLoader loads it, where a spread into push() overflows the stack', () => {
        const many = photos(full(), (json) => {
          const first = json.nodes.length
          for (let k = 0; k < 200_000; k++) json.nodes.push({})
          json.nodes.push({ children: Array.from({ length: 200_000 }, (_, k) => first + k) })
          json.scenes[0].nodes.push(first + 200_000)
        })
        expect(many.byteLength).toBeLessThan(MODEL_MAX_BYTES)
        expect(own(many)).toBeNull()
        expect(modelBytesProblem(many, 'glb', 'brought')).toBeNull()
      })
    })
  })

  it('reads a JPEG labelled image/jpg, as some programs write it, as a JPEG', () => {
    expect(own(textureBox({ bytes: jpeg(16, 16), mimeType: 'image/jpg' }))).toBeNull()
    expect(own(textureBox({ name: 'label', bytes: jpeg(4096, 16), mimeType: 'image/jpg' }))).toMatch(/^the model's image 'label' is 4096 x 16 pixels/)
    expect(own(textureBox({ name: 'label', mimeType: 'image/jpg' }))).toBe("the model's image 'label' isn't the JPEG the file says it is: export it again")
  })

  it("refuses a JPEG whose frame header libjpeg reads elsewhere: a larger image can't hide behind FF 00", () => {
    expect(own(textureBox({ name: 'label', bytes: hiddenJpeg().buffer as ArrayBuffer, mimeType: 'image/jpeg' }))).toBe(
      "the model's image 'label' isn't the JPEG the file says it is: export it again",
    )
  })

  it('refuses an image that is not a PNG or JPEG, or not the one it says', () => {
    const only =
      "a lecture shows PNG and JPEG textures only. Export the textures as PNG or JPEG (in Blender's glTF export, under Data > Material, " +
      'Images: JPEG Format, with Create WebP off)'
    expect(own(textureBox({ name: 'label', mimeType: 'image/webp' }))).toBe(`the model's image 'label' is 'image/webp': ${only}`)
    expect(own(textureBox({ name: 'label', mimeType: 'image/ktx2' }))).toBe(`the model's image 'label' is 'image/ktx2': ${only}`)
    expect(own(textureBox({ name: 'label' }, (json) => delete json.images[0].mimeType))).toBe(`the model's image 'label' is of no type it says: ${only}`)
    expect(own(textureBox({ name: 'label', mimeType: 'image/jpeg' }))).toBe("the model's image 'label' isn't the JPEG the file says it is: export it again")
    expect(own(textureBox({ name: 'label', bytes: jpeg(8, 8) }))).toBe("the model's image 'label' isn't the PNG the file says it is: export it again")
    expect(own(textureBox({ name: 'label', bytes: new Uint8Array(64).buffer }))).toMatch(/isn't the PNG the file says it is/)
  })

  it("refuses a texture kept as something else, named, whether extensionsUsed lists it or the texture only", () => {
    for (const [name, kind] of [
      ['KHR_texture_basisu', 'KTX2'],
      ['EXT_texture_webp', 'WebP'],
      ['EXT_texture_avif', 'AVIF'],
    ]) {
      const message =
        `the model's textures are ${kind} (${name}), which a lecture can't show: export the textures as PNG or JPEG ` +
        "(in Blender's glTF export, under Data > Material, Images: JPEG Format, with Create WebP off)"
      expect(own(textureBox({}, glbEdits.extension(name)))).toBe(message)
      expect(own(textureBox({}, (json) => (json.textures[0].extensions = { [name]: { source: 0 } })))).toBe(message)
    }
  })

  it('refuses an image outside the file, and a texture or material pointing at nothing', () => {
    expect(own(textureBox({ name: 'label' }, (json) => (json.images[0] = { name: 'label', uri: 'label.png' })))).toBe(
      "the model keeps its image 'label' outside the .glb (in another file or a data: address): export it as one self-contained .glb",
    )
    expect(own(textureBox({}, (json) => (json.images[0].uri = 'data:image/png;base64,AAAA')))).toMatch(/keeps its image 'label' outside the \.glb/)
    expect(own(textureBox({}, (json) => (json.textures[0].source = 3)))).toBe("the model's texture number 1 has no image in the file: export it again")
    expect(own(textureBox({}, (json) => (json.materials[0].pbrMetallicRoughness.baseColorTexture.index = 2)))).toBe(
      "the model's material 'label' uses a texture the file doesn't have: export it again",
    )
    // an extension's texture too
    expect(own(textureBox({}, (json) => (json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 9 } } })))).toMatch(
      /material 'label' uses a texture the file doesn't have/,
    )
    // an image's bytes past the end of the file's data
    expect(own(textureBox({}, (json) => (json.bufferViews[json.images[0].bufferView].byteLength += 1000)))).toBe(notGlb)
    expect(own(textureBox({}, (json) => (json.images[0].bufferView = 99)))).toBe(notGlb)
  })

  it('refuses a see-through material, which the stage draws wrong or not at all, and says how to cut a surround out instead', () => {
    const opaque =
      "make it opaque in the program that made it (in Blender, the Principled BSDF's Alpha at 1, with nothing linked to it), " +
      'or write a colour such as material: grey'
    expect(own(coloured({ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { metallicFactor: 0 } }))).toBe(
      "the model's material 'glass' is see-through (blended, alpha mode BLEND), which the stage draws wrong or not at all: " +
        "make it opaque in the program that made it (in Blender, the Principled BSDF's Alpha at 1, with nothing linked to it), " +
        "or for a transparent surround, such as a sticker's, use alpha clip (in Blender, a Math node set to Round between " +
        "the texture's Alpha and the Principled BSDF's Alpha); or write a colour such as material: grey",
    )
    for (const name of ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_dispersion', 'KHR_materials_diffuse_transmission']) {
      expect(own(coloured({ name: 'glass', pbrMetallicRoughness: { metallicFactor: 0 }, extensions: { [name]: {} } }))).toBe(
        `the model's material 'glass' is see-through (${name}), which the stage can't draw: ${opaque}`,
      )
    }
    expect(own(coloured({ name: 'paint', alphaMode: 'OPAQUE', pbrMetallicRoughness: { metallicFactor: 0 } }))).toBeNull()
  })

  it('passes a cut-out material (alpha mode MASK, Blender\'s alpha clip), with its cutoff or without (the author, 2026-11-26)', () => {
    const sticker = (material: Record<string, unknown>) => textureBox({}, (json) => Object.assign(json.materials[0], material))
    expect(own(sticker({ alphaMode: 'MASK' }))).toBeNull()
    expect(own(sticker({ alphaMode: 'MASK', alphaCutoff: 0.3 }))).toBeNull()
    expect(own(sticker({ alphaMode: 'MASK', alphaCutoff: 0 }))).toBeNull()
    expect(own(coloured({ name: 'leaf', alphaMode: 'MASK', pbrMetallicRoughness: { metallicFactor: 0 } }))).toBeNull()
    // a cutoff three would take for a number, or one glTF doesn't allow, is a broken file
    for (const cutoff of ['0.5', -0.1, null, [0.5]]) {
      expect(own(sticker({ alphaMode: 'MASK', alphaCutoff: cutoff })), JSON.stringify(cutoff)).toBe(notGlb)
    }
    // the cutoff only counts with MASK, as GLTFLoader reads it
    expect(own(sticker({ alphaCutoff: '0.5' }))).toBeNull()
  })

  it('refuses a material more metallic than the metal preset without a metallic texture: the stage has no reflections', () => {
    expect(MAX_FILE_METALNESS).toBe(0.6)
    const advice =
      'the stage has no reflections for a metal to show, so it would look near black. Set its metallic to at most 0.6 in the program that made it, ' +
      'or write a colour such as material: metal'
    expect(own(coloured({ name: 'steel', pbrMetallicRoughness: { metallicFactor: 0.9 } }))).toBe(
      `the model's material 'steel' is metallic (metallicFactor 0.9): ${advice}`,
    )
    // glTF's own metallicFactor is 1, and Blender leaves it out then
    expect(own(coloured({ name: 'plain' }))).toBe(
      `the model's material 'plain' is metallic (metallicFactor left out, which glTF reads as 1; Blender leaves it out at Metallic 1): ${advice}`,
    )
    expect(own(coloured({ pbrMetallicRoughness: {} }))).toMatch(/^the model's material number 1 is metallic \(metallicFactor left out, which glTF reads as 1;/)
    // any other value three would take as a number: GLTFLoader hands it on, and three reads '1' as 1
    for (const value of ['1', [1], true, null]) {
      expect(own(coloured({ pbrMetallicRoughness: { metallicFactor: value } })), JSON.stringify(value)).toBe(notGlb)
    }
    // as metallic as the preset, unlit, or with a texture saying how metallic each point is (which isn't read here)
    expect(own(coloured({ pbrMetallicRoughness: { metallicFactor: 0.6 } }))).toBeNull()
    expect(own(coloured({ extensions: { KHR_materials_unlit: {} } }))).toBeNull()
    expect(own(textureBox({}, (json) => (json.materials[0].pbrMetallicRoughness = { metallicRoughnessTexture: { index: 0 } })))).toBeNull()
  })

  it('passes a mesh without a material, which is shown grey, as Blender shows it (the author, 2026-11-26)', () => {
    expect(own(glb({ meshes: [{ name: 'tray' }] }))).toBeNull()
    // next to a textured one, with no texture coordinates of its own
    expect(own(textureBox({}, (json) => json.meshes[0].primitives.push({ attributes: { POSITION: 0 } })))).toBeNull()
    // lines and points are left out, material or not
    expect(own(glb({ meshes: [{ material: 0 }, { mode: 1 }, { mode: 0 }], materials: [{ pbrMetallicRoughness: { metallicFactor: 0 } }] }))).toBeNull()
    expect(own(coloured({ pbrMetallicRoughness: { metallicFactor: 0 } }, { material: 4 }))).toBe(notGlb)
  })

  it('refuses a textured mesh without the texture coordinates its textures use', () => {
    const unwrap = 'unwrap it in the program that made it, or write a colour such as material: grey'
    expect(own(textureBox({}, (json) => delete json.meshes[0].primitives[0].attributes.TEXCOORD_0))).toBe(
      `the model's mesh 'box' has a texture but not the texture coordinates it uses (TEXCOORD_0, a UV map): ${unwrap}`,
    )
    expect(own(textureBox({}, (json) => (json.materials[0].normalTexture = { index: 0, texCoord: 1 })))).toMatch(/\(TEXCOORD_1, a UV map\)/)
    // KHR_texture_transform may name the coordinates in place of the texture
    const transformed = (texCoord: number) =>
      textureBox({}, (json) => {
        json.extensionsUsed = ['KHR_texture_transform']
        json.materials[0].pbrMetallicRoughness.baseColorTexture.extensions = { KHR_texture_transform: { scale: [2, 2], texCoord } }
      })
    expect(own(transformed(1))).toMatch(/\(TEXCOORD_1, a UV map\)/)
    expect(own(transformed(0))).toBeNull()
    // and without one, the texture's own stays the channel
    const scaled = textureBox({}, (json) => {
      json.extensionsUsed = ['KHR_texture_transform']
      json.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0, texCoord: 1, extensions: { KHR_texture_transform: { scale: [2, 2] } } }
    })
    expect(own(scaled)).toMatch(/\(TEXCOORD_1, a UV map\)/)
    // but only when extensionsUsed lists it: GLTFLoader reads the transform only then
    const unlisted = textureBox({}, (json) => {
      json.materials[0].pbrMetallicRoughness.baseColorTexture.extensions = { KHR_texture_transform: { texCoord: 1 } }
    })
    expect(own(unlisted)).toBeNull()
    // and only for a texture GLTFLoader loads: not an unlit material's normal map, nor one in an extension it doesn't read
    const unlitNormal = textureBox({}, (json) => {
      json.extensionsUsed = ['KHR_materials_unlit']
      json.materials[0].extensions = { KHR_materials_unlit: {} }
      json.materials[0].normalTexture = { index: 0, texCoord: 1 }
    })
    expect(own(unlitNormal)).toBeNull()
    expect(own(textureBox({}, (json) => (json.materials[0].extensions = { KHR_materials_other: { otherTexture: { index: 0, texCoord: 1 } } })))).toBeNull()
    // nor one three doesn't draw, whose shader has no place for them: a clearcoat's with none (GLTFLoader's clearcoat 0)
    const coat = (clearcoat: Record<string, unknown>) =>
      textureBox({}, (json) => (json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 0, texCoord: 1 }, ...clearcoat } }))
    expect(own(coat({}))).toBeNull()
    expect(own(coat({ clearcoatFactor: 1 }))).toMatch(/\(TEXCOORD_1, a UV map\)/)
    // though a texture the file lacks is refused, drawn or not: GLTFLoader fails on it
    expect(own(textureBox({}, (json) => (json.materials[0].extensions = { KHR_materials_clearcoat: { clearcoatTexture: { index: 7 } } })))).toMatch(
      /uses a texture the file doesn't have/,
    )
  })

  it("checks the look and texture coordinates of what three draws only: not another scene's, an animation's, a line's, or a cut-away material", () => {
    /** a second box, its material `material` reading the label too, its triangles `primitive`, put by `place` */
    const second = (material: Record<string, unknown>, primitive: (primitive: GlbJson) => void, place: GlbEdit) =>
      textureBox({}, (json) => {
        json.materials.push({ name: 'other', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 }, ...material })
        const triangles = { ...json.meshes[0].primitives[0], attributes: { ...json.meshes[0].primitives[0].attributes }, material: 1 }
        primitive(triangles)
        json.meshes.push({ name: 'other', primitives: [triangles] })
        json.nodes.push({ mesh: 1, translation: [2, 0, 0] })
        place(json)
      })
    const keep = () => {}
    const wrongs: Record<string, [Record<string, unknown>, (primitive: GlbJson) => void, RegExp, ModelLook?]> = {
      metallic: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }, keep, /^the model's material 'other' is metallic/],
      'without its coordinates': [{}, (primitive) => delete primitive.attributes.TEXCOORD_0, /^the model's mesh 'other' has a texture but not the texture coordinates/],
      'on coordinates past the fourth': [
        { pbrMetallicRoughness: { baseColorTexture: { index: 0, texCoord: 4 }, metallicFactor: 0 } },
        keep,
        /^the model's mesh 'other' has a texture on texture coordinates TEXCOORD_4/,
        'brought',
      ],
    }
    const animate = (json: GlbJson) =>
      (json.animations = [{ channels: [{ sampler: 0, target: { node: 1, path: 'translation' } }], samplers: [{ input: 0, output: 0 }] }])
    const places: Record<string, [GlbEdit, (primitive: GlbJson) => void, Record<string, unknown>]> = {
      'in another scene': [(json) => json.scenes.push({ nodes: [1] }), keep, {}],
      'only an animation moves': [animate, keep, {}],
      'a line': [(json) => json.scenes[0].nodes.push(1), (primitive) => (primitive.mode = 1), {}],
      'cut away': [(json) => json.scenes[0].nodes.push(1), keep, { alphaMode: 'MASK' }],
    }
    for (const [what, [material, primitive, message, look = 'file']] of Object.entries(wrongs)) {
      // shown, it is refused
      expect(modelBytesProblem(second(material, primitive, (json) => json.scenes[0].nodes.push(1)), 'glb', look), what).toMatch(message)
      for (const [where, [place, line, more]] of Object.entries(places)) {
        const looks = { ...material, ...more }
        if (more.alphaMode) looks.pbrMetallicRoughness = { ...(looks.pbrMetallicRoughness as GlbJson), baseColorFactor: [1, 1, 1, 0.2] }
        const both = (triangles: GlbJson) => {
          primitive(triangles)
          line(triangles)
        }
        expect(modelBytesProblem(second(looks, both, place), 'glb', look), `${what}, ${where}`).toBeNull()
      }
    }
    // blended, which a cut-away material can't be
    const blended = (place: GlbEdit) => modelBytesProblem(second({ alphaMode: 'BLEND' }, keep, place), 'glb', 'file')
    expect(blended((json) => json.scenes[0].nodes.push(1))).toMatch(/^the model's material 'other' is see-through/)
    expect(blended((json) => json.scenes.push({ nodes: [1] }))).toBeNull()
    // a material three draws, on a mesh it doesn't: the mesh's coordinates aren't asked for
    const elsewhere = textureBox({}, (json) => {
      const triangles = { ...json.meshes[0].primitives[0], attributes: { ...json.meshes[0].primitives[0].attributes } }
      delete triangles.attributes.TEXCOORD_0
      json.meshes.push({ name: 'other', primitives: [triangles] })
      json.nodes.push({ mesh: 1 })
      json.scenes.push({ nodes: [1] })
    })
    expect(own(elsewhere)).toBeNull()
  })

  it("refuses a required extension GLTFLoader doesn't read into the file's look, and allows those it does", () => {
    for (const name of ['KHR_materials_clearcoat', 'KHR_materials_emissive_strength', 'KHR_materials_unlit', 'KHR_texture_transform', 'EXT_materials_bump']) {
      expect(own(textureBox({}, glbEdits.extension(name))), name).toBeNull()
    }
    expect(own(textureBox({}, glbEdits.extension('KHR_materials_pbrSpecularGlossiness')))).toBe(
      "the model needs the glTF extension 'KHR_materials_pbrSpecularGlossiness', which lysark doesn't read: export it without it",
    )
    // with a preset, any material extension is replaced
    expect(modelBytesProblem(textureBox({}, glbEdits.extension('KHR_materials_pbrSpecularGlossiness')), 'glb', 'preset')).toBeNull()
  })
})

describe('limits: off lifts the three size limits, and the 16384 side read with them, and nothing else (decision 11, the author, 2026-11-26)', () => {
  const big = overLimitStl()
  const textured = (bytes: ArrayBuffer, mimeType = 'image/png') => textureBox({ name: 'label', bytes, mimeType })
  /** a box for each image, its material showing it: JPEGs, a few kB in the file at any size */
  const photos = (sides: number[]) =>
    glb({
      meshes: sides.map((_, k): GlbMesh => ({ uvs: true, material: k, translation: [2 * k, 0, 0] })),
      materials: sides.map((_, k) => ({ pbrMetallicRoughness: { baseColorTexture: { index: k }, metallicFactor: 0 } })),
      textures: sides.map((side, k) => ({ bytes: jpeg(side, side, { mark: k }), mimeType: 'image/jpeg' })),
    })

  it('names the three limits', () => {
    expect(MODEL_LIMITS_LISTED).toBe("5 MB per file, 2048 pixels on a texture's side and 16,777,216 pixels of textures per file")
  })

  it('takes a file over 5 MB with limits off, and refuses it with them on, the default', () => {
    expect(big.byteLength).toBe(5_000_134)
    expect(modelSizeProblem(big.byteLength, 'stl', 'off')).toBeNull()
    expect(modelSizeProblem(1e9, 'glb', 'off')).toBeNull()
    expect(modelSizeProblem(big.byteLength, 'stl', 'on')).toMatch(/^the model is 5\.0001 MB; a model may be at most 5 MB\. /)
    expect(modelSizeProblem(big.byteLength, 'stl')).toBe(modelSizeProblem(big.byteLength, 'stl', 'on'))
    expect(modelBytesProblem(big, 'stl', 'default', 'models/big.stl', 'off')).toBeNull()
    expect(modelBytesProblem(big, 'stl', 'default', 'models/big.stl')).toMatch(/^the model is 5\.0001 MB; /)
  })

  it('takes a texture over 2048 pixels on a side with limits off', () => {
    for (const image of [textured(png(4096, 1)), textured(jpeg(4096, 4096), 'image/jpeg')]) {
      expect(modelBytesProblem(image, 'glb', 'file')).toMatch(/^the model's image 'label' is 4096 x \d+ pixels: a texture may be at most 2048 pixels on a side/)
      expect(modelBytesProblem(image, 'glb', 'file', 'models/label.glb', 'off')).toBeNull()
    }
  })

  it("takes a file's textures over 16,777,216 pixels in all with limits off", () => {
    const over = photos([2048, 2048, 2048, 2048, 1])
    expect(modelBytesProblem(over, 'glb', 'file', 'models/photos.glb')).toMatch(/^the model 'models\/photos\.glb' has 16,777,217 pixels of textures in all/)
    expect(modelBytesProblem(over, 'glb', 'file', 'models/photos.glb', 'off')).toBeNull()
    // both at once: eight 4096-pixel photos, 134,217,728 pixels
    expect(modelBytesProblem(photos(new Array(8).fill(4096)), 'glb', 'file', 'models/photos.glb', 'off')).toBeNull()
  })

  it('still refuses what is wrong with the file, whatever its size', () => {
    const off = (file: ArrayBuffer, look: 'default' | 'file' = 'file') => modelBytesProblem(file, 'glb', look, 'models/x.glb', 'off')
    // a file that isn't what its name says, over 5 MB
    expect(modelBytesProblem(new ArrayBuffer(MODEL_MAX_BYTES + 1), 'stl', 'default', 'models/x.stl', 'off')).toMatch(/^the model isn't an STL file/)
    expect(modelBytesProblem(new ArrayBuffer(MODEL_MAX_BYTES + 1), 'glb', 'default', 'models/x.glb', 'off')).toMatch(/^the model isn't a binary glTF 2\.0 file/)
    expect(modelBytesProblem(lfsPointer(), 'stl', 'default', 'models/x.stl', 'off')).toMatch(/^the model is a Git LFS pointer/)
    // an image outside the file, at an address, or a data: address
    expect(off(textureBox({ name: 'label', bytes: png(4096, 1) }, (json) => (json.images[0] = { name: 'label', uri: 'https://example.com/label.png' })))).toMatch(
      /^the model keeps its image 'label' outside the \.glb/,
    )
    expect(off(glb({ edits: [glbEdits.bufferUri()] }), 'default')).toMatch(/^the model keeps data outside the \.glb/)
    // a broken or mislabelled image, however large its header says it is
    expect(off(textured(new Uint8Array(64).buffer))).toBe("the model's image 'label' isn't the PNG the file says it is: export it again")
    expect(off(textured(png(4096, 1), 'image/jpeg'))).toBe("the model's image 'label' isn't the JPEG the file says it is: export it again")
    expect(off(textured(jpeg(4096, 4096, { frame: 0x00 }), 'image/jpeg'))).toMatch(/isn't the JPEG the file says it is/)
    expect(off(textured(png(8, 8), 'image/webp'))).toMatch(/^the model's image 'label' is 'image\/webp': a lecture shows PNG and JPEG textures only/)
    expect(off(textureBox({}, glbEdits.extension('KHR_texture_basisu')))).toMatch(/^the model's textures are KTX2/)
    // see-through and metallic materials, and compression, bones and instancing
    const coloured = (material: Record<string, unknown>) => glb({ meshes: [{ material: 0 }], materials: [material] })
    expect(off(coloured({ name: 'glass', alphaMode: 'BLEND', pbrMetallicRoughness: { metallicFactor: 0 } }))).toMatch(/^the model's material 'glass' is see-through \(blended/)
    expect(off(coloured({ name: 'glass', pbrMetallicRoughness: { metallicFactor: 0 }, extensions: { KHR_materials_transmission: {} } }))).toMatch(/is see-through \(KHR_materials_transmission\)/)
    expect(off(coloured({ name: 'steel', pbrMetallicRoughness: { metallicFactor: 0.9 } }))).toMatch(/^the model's material 'steel' is metallic/)
    expect(off(glb({ edits: [glbEdits.extension('KHR_draco_mesh_compression')] }), 'default')).toMatch(/^the model is compressed/)
    expect(off(glb({ edits: [glbEdits.skin()] }), 'default')).toMatch(/^the model has bones/)
    // and a textured GLB without a material: line still asks how it looks
    expect(off(textured(png(4096, 1)), 'default')).toBe(MODEL_TEXTURES_UNCHOSEN)
  })

  it('reads a file once for each way objects read it: unit, look and limits', () => {
    expect(modelReadWay({ unit: 'mm', look: 'file', limits: 'off' })).toBe('mm file off')
    expect(modelReadWay({ unit: 'mm', look: 'file', limits: 'on' })).not.toBe(modelReadWay({ unit: 'mm', look: 'file', limits: 'off' }))
  })
})

describe('pngSize and jpegSize: an image size from its header', () => {
  const bytes = (buffer: ArrayBuffer) => new Uint8Array(buffer)

  it("reads a PNG's IHDR", () => {
    expect(pngSize(bytes(png(80, 40)))).toEqual({ width: 80, height: 40 })
    expect(pngSize(bytes(jpeg(8, 8)))).toBeUndefined()
    expect(pngSize(bytes(png(80, 40)).subarray(0, 23))).toBeUndefined()
  })

  it("reads a JPEG's frame header past other segments and fill bytes", () => {
    expect(jpegSize(bytes(jpeg(640, 480)))).toEqual({ width: 640, height: 480 })
    expect(jpegSize(bytes(jpeg(33, 17, { frame: 0xc2 })))).toEqual({ width: 33, height: 17 })
    // fill bytes before a marker
    const plain = bytes(jpeg(16, 8))
    const filled = new Uint8Array(plain.length + 2)
    filled.set(plain.subarray(0, 2))
    filled.set([0xff, 0xff], 2)
    filled.set(plain.subarray(2), 4)
    expect(jpegSize(filled)).toEqual({ width: 16, height: 8 })
    expect(jpegSize(bytes(png(8, 8)))).toBeUndefined()
    // the image's data before any frame header
    expect(jpegSize(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9]))).toBeUndefined()
    expect(jpegSize(plain.subarray(0, 30))).toBeUndefined()
  })

  it('reads the markers as libjpeg, the browsers\' decoder, does, or refuses the file', () => {
    // FF 00 isn't a marker: libjpeg skips it and the bytes up to the next FF, and reads a
    // 4096-pixel frame header that a length after FF 00 would skip, to a 16-pixel one
    expect(jpegSize(hiddenJpeg())).toBeUndefined()
    // a reserved marker (RESn, JPG, DHP, EXP, JPGn), which libjpeg refuses, before the frame header
    const plain = bytes(jpeg(16, 8))
    for (const marker of [0x02, 0x4f, 0xbf, 0xc8, 0xde, 0xdf, 0xf0, 0xfd]) {
      const reserved = new Uint8Array(plain.length + 4)
      reserved.set(plain.subarray(0, 2))
      reserved.set([0xff, marker, 0, 2], 2)
      reserved.set(plain.subarray(2), 6)
      expect(jpegSize(reserved), marker.toString(16)).toBeUndefined()
    }
    // the markers libjpeg reads on past: application data and comments (0xe0 to 0xef, 0xfe), and a restart interval
    for (const marker of [0xe1, 0xef, 0xfe, 0xdd]) {
      const read = new Uint8Array(plain.length + 6)
      read.set(plain.subarray(0, 2))
      read.set([0xff, marker, 0, 4, 0, 0], 2)
      read.set(plain.subarray(2), 8)
      expect(jpegSize(read), marker.toString(16)).toEqual({ width: 16, height: 8 })
    }
  })
})

/**
 * A JPEG's header as a crafted file has it (step 9's review): after the start
 * of the image, FF 00 and two bytes, which read as a marker with a length
 * would skip to a 16 x 16 frame header inside an APP1 segment; libjpeg skips
 * FF 00 and the bytes up to the next FF, and reads the 4096 x 4096 frame
 * header before the APP1. The crafted file, with tables and image data after
 * this, decodes at 4096 x 4096 in Chromium and Firefox.
 */
function hiddenJpeg(): Uint8Array {
  const frame = (size: number) => [0xff, 0xc0, 0, 11, 8, size >> 8, size & 0xff, size >> 8, size & 0xff, 1, 1, 0x11, 0]
  // 0x13, read as a length: its own 2 bytes, the large frame header's 13 and the APP1's first 4
  return new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x00, 0x13, ...frame(4096), 0xff, 0xe1, 0x00, 15, ...frame(16), 0xff, 0xd9])
}

describe('modelExtentProblem: the size of the model (B11-B12)', () => {
  it('allows 1 mm to 10 m, read in the unit', () => {
    expect(modelExtentProblem(10, 'm')).toBeNull()
    expect(modelExtentProblem(0.3, 'm')).toBeNull()
    expect(modelExtentProblem(300, 'mm')).toBeNull()
    expect(modelExtentProblem(1, 'mm')).toBeNull()
    expect(modelExtentProblem(1000, 'cm')).toBeNull()
  })

  it('says a model too large is likely in millimetres (B11)', () => {
    expect(modelExtentProblem(412.3, 'm')).toBe('the model is 412 m across, read in m. Is the file in millimetres? Write unit: mm')
    expect(modelExtentProblem(10.06, 'm')).toBe('the model is 10.1 m across, read in m. Is the file in millimetres? Write unit: mm')
    expect(modelExtentProblem(15000, 'mm')).toBe('the model is 15 m across even read in mm: check unit')
    expect(modelExtentProblem(2000, 'cm')).toBe('the model is 20 m across even read in cm: check unit')
  })

  it('says a model too small is likely in metres (B12)', () => {
    expect(modelExtentProblem(0.4, 'mm')).toBe('the model is 0.4 mm across, read in mm. Is the file in metres? Leave out unit')
    expect(modelExtentProblem(0.05, 'cm')).toBe('the model is 0.5 mm across, read in cm. Is the file in metres? Leave out unit')
    expect(modelExtentProblem(0.0004, 'm')).toBe('the model is 0.4 mm across, read in m: a model is at least 1 mm across. Export it again at its real size')
  })

  it('refuses a size that is not a number', () => {
    expect(modelExtentProblem(NaN, 'm')).toBe("the model's points aren't all numbers: export it again")
    expect(modelExtentProblem(Infinity, 'mm')).toBe("the model's points aren't all numbers: export it again")
  })
})
