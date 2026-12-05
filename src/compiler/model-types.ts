import { MAX_METRES, type ModelUnit } from '../engine/object-types'

/**
 * The model files a scene file can name (docs/scene-files.md, "Models"), and
 * the checks the compiler, the build (vite-plugin-slides.ts) and the editor
 * panel share, so all three say the same thing. Pure, without three.js: the
 * checks that need a parse are in src/scene/model-check.ts.
 *
 * Everything refused here would need a network request, a worker or wasm, so
 * a model that passes keeps the student file working from file://
 * (lysark-design.md §9), or is left until a lecture needs it: bones, which
 * parseModel can't draw, and GPU instancing (MODEL_BONES_PROBLEM's note);
 * src/scene/dispose.ts frees what any model holds on the GPU, one scene's
 * alive at a time (§4.1). With material: file, so would
 * a texture that isn't a PNG or JPEG inside the file, is larger than 2048
 * pixels on a side where three draws it (MAX_LOADED_IMAGE_PIXELS where it
 * doesn't but a material it loads names it), or takes the textures three
 * draws past four such in all; and a
 * material the stage would draw wrong, black or not at all is refused too
 * (decision 10 in scene-files-proposal.md).
 *
 * Three of these are resource limits, not correctness: the bytes per file,
 * the pixels on a texture's side and the texture pixels per file. A scene
 * file that says `limits: off` lifts those three for its models (decision 11,
 * ModelLimits), and with the side limit MAX_LOADED_IMAGE_PIXELS, which is read
 * with it; every other check holds whatever it says.
 */

/** the model files, by extension (any case): STL, binary or text, and binary glTF */
export const MODEL_FORMATS = { '.stl': 'stl', '.glb': 'glb' } as const
export type ModelFormat = (typeof MODEL_FORMATS)[keyof typeof MODEL_FORMATS]

/** the format of the model file at `path`, by its extension (any case); undefined if not a model */
export function modelFormat(path: string): ModelFormat | undefined {
  const dot = path.lastIndexOf('.')
  if (dot <= path.lastIndexOf('/')) return undefined
  const extension = path.slice(dot).toLowerCase()
  return Object.hasOwn(MODEL_FORMATS, extension) ? MODEL_FORMATS[extension as keyof typeof MODEL_FORMATS] : undefined
}

/** metres per unit of what a file is measured in (`unit:`, m without it) */
export const MODEL_UNITS: Record<ModelUnit, number> = { mm: 0.001, cm: 0.01, m: 1 }

/**
 * At most this many bytes per model file on disk. About 100k triangles as
 * binary STL, and far under the editor host's own 32 MB per file, so the
 * lecturer sees this advice rather than the host's.
 */
export const MODEL_MAX_BYTES = 5_000_000

/** a model must be at least this large (its largest side, metres): anything smaller is metres read as millimetres */
export const MIN_MODEL_METRES = 0.001

/**
 * Where a model's look comes from, as its object's `material:` line says
 * (decision 10 in scene-files-proposal.md): `file`, the file's own materials
 * and textures (`material: file`, a GLB only); `preset`, a colour written,
 * which replaces the file's; `default`, no `material:` line, which gives the
 * grey preset, but stops the build for a file with textures, so the lecturer
 * chooses between the two. And `brought`, a model a course's scene brings and
 * reads with loadModel (docs/course-scenes.md, "Files a scene brings"): the
 * file's own look, as with `file`, but the scene's code owns it, so how it
 * would look on the stage isn't checked, and no message speaks of a
 * material: line. What lysark can't load (another file it asks for, bones,
 * GPU instancing, a glTF extension it requires that lysark doesn't read),
 * what overfills the graphics card, and a shader that doesn't compile
 * (texture coordinates past the fourth) are refused as for any model. What a
 * see-through material (transmission) leaves on the graphics card, the scene
 * manager frees (src/scene/transmission-targets.ts).
 */
export type ModelLook = 'file' | 'preset' | 'default' | 'brought'

/** what the look checks read: the file's own materials and textures */
export function ownLook(look: ModelLook): boolean {
  return look === 'file' || look === 'brought'
}

/**
 * Whether the size limits hold for a model (decision 11 in
 * scene-files-proposal.md, the author's of 2026-11-26): 'on', unless its
 * scene file says `limits: off`, which lifts MODEL_MAX_BYTES,
 * MAX_TEXTURE_PIXELS and MAX_TEXTURE_TOTAL_PIXELS for the models of that
 * file's objects, for presentations that aren't lectures, or testing; and
 * with the side, MAX_LOADED_IMAGE_PIXELS, which is read with it, so with
 * limits off an image a browser can't open passes the build, as it did
 * before that ceiling (a proposal for the author, docs/handover.md). Every
 * other check that the file can be shown, offline and with its GPU memory
 * freed, and the extent check (a unit mistake, not a size) hold either way.
 * The checks take it last, 'on' when not given, so a caller that leaves it
 * out keeps the limits.
 */
export type ModelLimits = 'on' | 'off'

/** a model a lecture uses, as a scene file writes it; the compiler reports them, and the build and the panel read them */
export interface ModelRef {
  /** the path as written, from the lecture folder (where slides.md is) */
  src: string
  format: ModelFormat
  /** what the file is measured in, for the extent check */
  unit: ModelUnit
  /** where its look comes from, for the checks of its textures and materials */
  look: ModelLook
  /** whether the size limits hold for it: 'off' when its scene file says limits: off */
  limits: ModelLimits
  /** the object that shows it */
  object: string
  /** the scene file it is written in, `scenes/arm.yaml` */
  file: string
  /** the line of its `model:` value */
  line: number
}

/**
 * An image three draws may be at most this many pixels on a side: as RGBA with mipmaps, about 22
 * MB of GPU memory. One no drawn texture reads isn't uploaded, so isn't held to it (ownLookProblem;
 * the author's answer of 2026-12-04)
 */
export const MAX_TEXTURE_PIXELS = 2048

/**
 * An image the model loads, drawn or not, may be at most this many pixels on a side, so that a
 * browser can open it: GLTFLoader gives each image a loaded material's texture names to the
 * browser to open, and Chromium can't open one of 2^29 pixels or more (its width x height x 4
 * bytes overflow), which fails the model as the lecture loads it. The limit is on the pixels in
 * all; a side of 16384 keeps them under it (16384 x 16384 is 2^28) and says which side to scale.
 * Read with limits on only, as MAX_TEXTURE_PIXELS is; it never refuses an image the limit before
 * it, 2048 a side for every image, passed (ownLookProblem)
 */
const MAX_LOADED_IMAGE_PIXELS = 16384

/**
 * A model file's textures may have at most this many pixels in all: four
 * 2048 x 2048 images' worth, about 90 MB of GPU memory as RGBA with mipmaps
 * (decision 10 in scene-files-proposal.md, the author's answer of
 * 2026-11-26). What counts is each copy of an image the graphics card holds
 * (ownLookProblem): an image its materials use once for each filter and wrap
 * it is read with, and as a colour and as data apart, however many textures
 * or materials read it the same way; an image none uses not at all. Without
 * it, a 5 MB file could hold hundreds of flat 2048-pixel images, which PNG
 * packs into a few kB each and the graphics card holds at full size, or one
 * such image read a hundred ways.
 */
export const MAX_TEXTURE_TOTAL_PIXELS = 4 * MAX_TEXTURE_PIXELS * MAX_TEXTURE_PIXELS

/**
 * the three limits `limits: off` lifts, for the messages that name them; MAX_LOADED_IMAGE_PIXELS,
 * lifted with the side, isn't named, as it is there for the browser and not for size
 */
export const MODEL_LIMITS_LISTED =
  `${MODEL_MAX_BYTES / 1e6} MB per file, ${MAX_TEXTURE_PIXELS} pixels on a texture's side ` +
  `and ${grouped(MAX_TEXTURE_TOTAL_PIXELS)} pixels of textures per file`

/**
 * With material: file, a material without a metallic texture may be at most
 * this metallic. The stage has no reflections for a metal to show (no
 * environment map), so a metal shows only the key light's highlight and is
 * near black elsewhere. 0.6 is the `metal` preset's (src/scene/objects.ts).
 */
export const MAX_FILE_METALNESS = 0.6

/** where a model is written, as a compile error names it: `scenes/arm.yaml, line 12: object 'bracket'` */
export function modelWhere(ref: Pick<ModelRef, 'file' | 'line' | 'object'>): string {
  return `${ref.file}, line ${ref.line}: object '${ref.object}'`
}

/**
 * A model object, by its scene file and name, as the panel names one it
 * leaves without its model while showing the file to other objects
 * (panel-models.ts, deck-from-source.ts): `scenes/arm.yaml marker`. A scene
 * file's path has no spaces, so the two can't run together.
 */
export function modelObjectKey(ref: Pick<ModelRef, 'file' | 'object'>): string {
  return `${ref.file} ${ref.object}`
}

/**
 * How an object reads its model file, as the checks see it: its unit, its
 * look and its scene file's limits. The build (vite-plugin-slides.ts) and
 * the panel (panel-models.ts) check a file once for each way its objects
 * read it, and name a problem at the first object that reads it that way, so
 * one file can pass for an object in a scene file with limits: off and be
 * refused, at its own line, for one in a file without.
 */
export function modelReadWay(ref: Pick<ModelRef, 'unit' | 'look' | 'limits'>): string {
  return `${ref.unit} ${ref.look} ${ref.limits}`
}

/**
 * What is wrong with a model's path as written, or null. Only the text is
 * checked, so the compiler can say it with the scene file's line: where the
 * file is, and whether it is there, is for the build and the panel. As for
 * images, the path is from the lecture folder; unlike them it is taken
 * literally, without percent-decoding.
 */
export function modelPathProblem(src: string): string | null {
  // a drive letter, or a Windows share: never a web address
  if (/^[a-z]:|^\\\\/i.test(src)) {
    return (
      `model '${src}' is an absolute path on this computer: copy the file into the lecture folder (for example models/) ` +
      `or the course's assets/ folder, and give the path from the lecture folder`
    )
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('//')) {
    return (
      `model '${src}' is a web address. The lecture file must work offline: save the file into the lecture folder ` +
      `or the course's assets/ folder and give its path`
    )
  }
  if (src.includes('\\')) return `model '${src}' contains a backslash: use /, such as ${src.replace(/\\/g, '/')}`
  if (src.startsWith('/')) return `model '${src}' starts with '/': give the path from the lecture folder, such as models/bracket.stl`
  // the build would read these, but the released editor host (extension 0.3.0,
  // resolveInside in extension/src/logic.ts) won't: a hidden name, a Windows
  // short name (`ENV~1` for `.env`), and a ':' anywhere. Refused here, so the
  // build and the panel say the same, at the scene file's line
  const segments = src.split('/')
  for (const [k, segment] of segments.entries()) {
    if (segment === '' || segment === '.' || segment === '..') continue
    const kind = k === segments.length - 1 ? 'file' : 'folder'
    const panel = `which VS Code's panel won't read: rename the ${kind}`
    if (segment.startsWith('.')) return `model '${src}' has a ${kind} name starting with '.' ('${segment}'), ${panel}`
    if (/~\d/.test(segment)) return `model '${src}' has a ${kind} name with ~ and a digit ('${segment}'), like a Windows short name, ${panel}`
    if (segment.includes(':')) return `model '${src}' has a ${kind} name with a colon ('${segment}'), ${panel}`
  }
  const dot = src.lastIndexOf('.')
  if (dot > src.lastIndexOf('/') && src.slice(dot).toLowerCase() === '.gltf') {
    return `model '${src}' is glTF as text, which keeps its data in other files: export it as binary glTF (.glb)`
  }
  if (!modelFormat(src)) return `model '${src}' isn't a file a lecture can show: export it from the CAD program as .stl (binary) or .glb`
  return null
}

/**
 * A byte count in MB as the size messages write it ("the model is 40.1 MB"),
 * with as many decimals as it takes to show it is over `limit` bytes: the
 * build's 5 MB unless another is named, as the editor panel names VS Code's
 * 32 MB (panel-models.ts).
 */
export function megabytes(bytes: number, limit = MODEL_MAX_BYTES): string {
  for (let decimals = 1; decimals < 6; decimals++) {
    const shown = (bytes / 1e6).toFixed(decimals)
    if (Number(shown) > limit / 1e6) return shown
  }
  return (bytes / 1e6).toFixed(6)
}

/**
 * What to do about a model file over the limit; the editor panel also gives
 * it when VS Code won't read a file that large at all (panel-models.ts). A
 * GLB's textures count in it: a 2048-pixel photo is 5 MB or more as PNG, and
 * well under 1 MB as JPEG.
 */
export function modelSizeAdvice(format: ModelFormat): string {
  const limit = `a model may be at most ${MODEL_MAX_BYTES / 1e6} MB`
  return format === 'glb'
    ? `${limit}, its textures included. Export it with fewer triangles, or its textures as JPEG rather than PNG ` +
        `(in Blender's glTF export, under Data > Material, Images: JPEG Format) or smaller`
    : `${limit}. Export it with fewer triangles, or as binary STL rather than text STL (about five times smaller)`
}

/**
 * What is wrong with a model file of `bytes` bytes, or null. The build
 * asks before reading the file, and the panel from the length of the base64
 * the host sends, before decoding it. Nothing with `limits` off.
 */
export function modelSizeProblem(bytes: number, format: ModelFormat, limits: ModelLimits = 'on'): string | null {
  if (limits === 'off' || bytes <= MODEL_MAX_BYTES) return null
  return `the model is ${megabytes(bytes)} MB; ${modelSizeAdvice(format)}`
}

/**
 * What a GLB with bones or GPU instancing gets. Told from the JSON here, and
 * from what the loader built in model-check.ts. dispose.ts frees what both
 * hold on the GPU since step 17 (a bone texture, instanced buffers), which was
 * the first reason; what stays: parseModel keeps a mesh's shape and look only,
 * so a skin's bone weights are dropped and its mesh can't be drawn, and the
 * outline look leaves both out (looks/outline.ts). Whether to allow instancing
 * now is a question for when a lecture needs it.
 */
export const MODEL_BONES_PROBLEM = `the model has bones (a skin), which a lecture can't show: apply the armature, or export without it`
export const MODEL_INSTANCING_PROBLEM = `the model uses GPU instancing: export it without GPU instances`

const LFS_POINTER = 'version https://git-lfs.github.com/spec/v1'
const GLB_MAGIC = 0x46546c67 // 'glTF', little-endian
const GLB_JSON_CHUNK = 0x4e4f534a // 'JSON'
const GLB_BIN_CHUNK = 0x004e4942 // 'BIN'
/** the members of a glTF's JSON that GLTFLoader indexes as lists (GLTFParser) */
const GLTF_LISTS = [
  'accessors',
  'animations',
  'buffers',
  'bufferViews',
  'cameras',
  'extensionsRequired',
  'extensionsUsed',
  'images',
  'materials',
  'meshes',
  'nodes',
  'samplers',
  'scenes',
  'skins',
  'textures',
]
/**
 * these keep a texture's image as something other than PNG or JPEG, by the
 * name a message gives it: KTX2 needs a decoder in a worker, which the student
 * file can't use offline, and a lecture shows PNG and JPEG only
 */
const TEXTURE_EXTENSIONS: Record<string, string> = { KHR_texture_basisu: 'KTX2', EXT_texture_webp: 'WebP', EXT_texture_avif: 'AVIF' }
/**
 * the images a texture can be, by glTF's mimeType, and the name a message
 * gives each. glTF says image/jpeg; some programs write image/jpg, which
 * three.js shows as well (the bytes are checked to be a JPEG either way)
 */
const TEXTURE_IMAGES: Record<string, string> = { 'image/png': 'PNG', 'image/jpeg': 'JPEG', 'image/jpg': 'JPEG' }
/** in Blender's glTF export, where its textures are made PNG or JPEG */
const BLENDER_IMAGES = `in Blender's glTF export, under Data > Material, Images: JPEG Format, with Create WebP off`
/** these unpack in a worker or with wasm, which the student file can't use offline */
const COMPRESSION_EXTENSIONS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression']
/**
 * these make a material see-through: three draws transmission with a second
 * pass over the scene into a render target the renderer keeps, and the others
 * build on transmission or aren't read
 */
const SEE_THROUGH_EXTENSIONS = ['KHR_materials_transmission', 'KHR_materials_volume', 'KHR_materials_dispersion', 'KHR_materials_diffuse_transmission']
/** the material extensions GLTFLoader reads, but for the see-through ones: with material: file, a model that needs another is shown wrong */
const FILE_MATERIAL_EXTENSIONS = [
  'KHR_materials_anisotropy',
  'KHR_materials_clearcoat',
  'KHR_materials_emissive_strength',
  'KHR_materials_ior',
  'KHR_materials_iridescence',
  'KHR_materials_sheen',
  'KHR_materials_specular',
  'KHR_materials_unlit',
  'EXT_materials_bump',
]

/**
 * A required glTF extension the model can still be shown without: GLTFLoader
 * reads it, or, with a preset, the preset replaces what it changes (the
 * file's materials and textures are left out). With material: file, only
 * what GLTFLoader reads; a see-through material is refused on its own.
 */
function readableExtension(name: string, look: ModelLook): boolean {
  if (name === 'KHR_mesh_quantization' || name === 'KHR_texture_transform' || name === 'KHR_lights_punctual') return true
  if (ownLook(look)) return FILE_MATERIAL_EXTENSIONS.includes(name) || SEE_THROUGH_EXTENSIONS.includes(name)
  return name.startsWith('KHR_materials_') || name.startsWith('EXT_materials_') || (look === 'preset' && Object.hasOwn(TEXTURE_EXTENSIONS, name))
}

/** true when the bytes start with `text` (ASCII) at `offset` */
function startsWith(bytes: Uint8Array, text: string, offset = 0): boolean {
  if (bytes.length < offset + text.length) return false
  for (let i = 0; i < text.length; i++) if (bytes[offset + i] !== text.charCodeAt(i)) return false
  return true
}

/** what a GLB with textures and no material: line gets: the lecturer chooses how it looks */
export const MODEL_TEXTURES_UNCHOSEN =
  `the model has textures: write material: file to show them, with the file's own colours, ` +
  `or a colour such as material: grey to colour it all with that`

/**
 * What to do about a see-through material, with material: file: a
 * transmission one (glass), and with MODEL_BLEND_ADVICE a blended one.
 * Blender's glTF export writes a material as blended whenever the Principled
 * BSDF's Alpha is under 1 or has anything linked to it, but for alpha clip
 * (Blender 4.2 and later have no blend mode of their own); model-check.ts
 * says it too.
 */
export const MODEL_OPAQUE_ADVICE =
  `make it opaque in the program that made it (in Blender, the Principled BSDF's Alpha at 1, with nothing linked to it), ` +
  `or write a colour such as material: grey`

/**
 * What to do about a blended material (alpha mode BLEND), with material:
 * file: make it opaque, or cut its transparent parts out instead (alpha
 * clip, alpha mode MASK), which the stage draws, its shadow included. Blender
 * exports alpha clip for a Math node set to Round between the alpha and the
 * Principled BSDF's Alpha (or 1 - (alpha < cutoff) for another cutoff than 0.5).
 */
export const MODEL_BLEND_ADVICE =
  `make it opaque in the program that made it (in Blender, the Principled BSDF's Alpha at 1, with nothing linked to it), ` +
  `or for a transparent surround, such as a sticker's, use alpha clip (in Blender, a Math node set to Round between ` +
  `the texture's Alpha and the Principled BSDF's Alpha); or write a colour such as material: grey`

/**
 * What a GLB whose textures are kept as KTX2, WebP or AVIF gets, or null:
 * a lecture shows PNG and JPEG only. GLTFLoader reads a texture's extension
 * whatever extensionsUsed lists, so a texture's own counts too.
 */
function unshownTextures(json: Record<string, unknown>, used: Set<unknown>): string | null {
  const textures = Array.isArray(json.textures) ? json.textures : []
  const other = Object.keys(TEXTURE_EXTENSIONS).find(
    (name) => used.has(name) || textures.some((texture) => asJson(asJson(texture)?.extensions)?.[name] !== undefined),
  )
  if (!other) return null
  return `the model's textures are ${TEXTURE_EXTENSIONS[other]} (${other}), which a lecture can't show: export the textures as PNG or JPEG (${BLENDER_IMAGES})`
}

/**
 * What is wrong with a model file's bytes, or null: what can be told
 * without parsing it. For a GLB this reads the JSON chunk, so a file that
 * would need a request, a worker or wasm, or has bones or GPU instancing, is
 * refused before GLTFLoader ever sees it. `look` is where the
 * model's look comes from: with `file`, its textures' images (their type and
 * size, read from their headers) and its materials are checked too; with
 * `brought`, its textures' images, and the texture coordinates they are read
 * through, without which their shader doesn't compile. `src` is
 * the model's path as the scene file writes it, which a message about all
 * its textures together names. With `limits` off, the file's size and its
 * textures' pixels aren't limited; everything else is checked as ever.
 */
export function modelBytesProblem(
  buffer: ArrayBuffer,
  format: ModelFormat,
  look: ModelLook = 'default',
  src?: string,
  limits: ModelLimits = 'on',
): string | null {
  const size = modelSizeProblem(buffer.byteLength, format, limits)
  if (size) return size
  const bytes = new Uint8Array(buffer)
  if (startsWith(bytes, LFS_POINTER)) {
    return (
      `the model is a Git LFS pointer, not the model: the course build doesn't fetch LFS files. ` +
      `Keep the file in git itself (git lfs untrack, then commit it again)`
    )
  }
  const view = new DataView(buffer)
  if (format === 'stl') {
    // as STLLoader decides: binary when the length fits the triangle count in the
    // header, text when 'solid' starts within the first 5 bytes (after a byte order mark)
    const binary = buffer.byteLength >= 84 && 84 + 50 * view.getUint32(80, true) === buffer.byteLength
    const text = [0, 1, 2, 3, 4].some((offset) => startsWith(bytes, 'solid', offset))
    if (!binary && !text) {
      return `the model isn't an STL file: a binary STL is 84 bytes plus 50 per triangle, and a text STL starts with 'solid'. Export it again`
    }
    return null
  }

  const notGlb = `the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)`
  // the 12-byte header, then the chunks, each its length, its type and its
  // bytes, up to the length the header gives. GLTFLoader reads them all and
  // keeps the last JSON chunk, so the JSON read here must be the only one: the first chunk
  if (buffer.byteLength < 20) return notGlb
  if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== buffer.byteLength) return notGlb
  const jsonLength = view.getUint32(12, true)
  if (view.getUint32(16, true) !== GLB_JSON_CHUNK) return notGlb
  // the binary chunk: GLTFLoader keeps the last, and reads the images from it
  let binary: Uint8Array | undefined
  for (let at = 12; at < buffer.byteLength; ) {
    if (at + 8 > buffer.byteLength) return notGlb
    const length = view.getUint32(at, true)
    if (at + 8 + length > buffer.byteLength) return notGlb
    if (at > 12 && view.getUint32(at + 4, true) === GLB_JSON_CHUNK) return notGlb
    if (view.getUint32(at + 4, true) === GLB_BIN_CHUNK) binary = new Uint8Array(buffer, at + 8, length)
    at += 8 + length
  }
  let json: Record<string, unknown>
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)))
  } catch {
    return notGlb
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return notGlb
  const asset = json.asset as { version?: unknown } | undefined
  // GLTFLoader refuses glTF 1.0 itself, with a message that would need explaining
  if (typeof asset?.version !== 'string' || !asset.version.startsWith('2.')) return notGlb
  // GLTFLoader indexes these whatever they are, so one written as an object
  // would be read without the checks below seeing it
  if (GLTF_LISTS.some((name) => Object.hasOwn(json, name) && !Array.isArray(json[name]))) return notGlb

  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
  const required = list(json.extensionsRequired)
  const used = new Set([...list(json.extensionsUsed), ...required])
  const textured = list(json.images).length > 0 || list(json.textures).length > 0 || Object.keys(TEXTURE_EXTENSIONS).some((name) => used.has(name))
  if (textured && look === 'default') {
    // textures material: file can't show either: said now, not after the lecturer writes it
    const other = unshownTextures(json, used)
    return other
      ? `${other}, and write material: file to show them, or a colour such as material: grey to colour it all with that`
      : MODEL_TEXTURES_UNCHOSEN
  }
  // GLTFLoader fetches any buffer but the GLB's own: blocked offline and in the editor panel
  const buffers = list(json.buffers)
  if (buffers.length > 1 || (buffers.length === 1 && (buffers[0] as { uri?: unknown } | null)?.uri !== undefined)) {
    return `the model keeps data outside the .glb (in another file or a data: address): export it as one self-contained .glb`
  }
  // so a buffer view's buffer must be 0, the GLB's own: GLTFLoader fetches the
  // file of any other, even '0' (a string), whose address it takes as ''
  const bufferViews = list(json.bufferViews) as Array<{ buffer?: unknown; extensions?: Record<string, unknown> } | null>
  if (bufferViews.some((bufferView) => bufferView?.buffer !== 0)) return notGlb
  // GLTFLoader reads a meshopt buffer view as one whatever extensionsUsed lists,
  // and asks for the buffer its extension names before it looks for a decoder
  const compression = COMPRESSION_EXTENSIONS.find(
    (name) => used.has(name) || bufferViews.some((bufferView) => bufferView?.extensions?.[name] !== undefined),
  )
  if (compression) return `the model is compressed (${compression}), which the lecture file can't unpack offline: export it without compression`
  // as GLTFLoader decides: a node with a skin is a skinned mesh, and one with
  // the instancing extension is instanced, whatever extensionsUsed lists
  const nodes = list(json.nodes) as Array<{ skin?: unknown; extensions?: Record<string, unknown> } | null>
  if (list(json.skins).length > 0 || nodes.some((node) => node?.skin !== undefined)) return MODEL_BONES_PROBLEM
  const instanced = nodes.some((node) => node?.extensions?.EXT_mesh_gpu_instancing !== undefined)
  if (used.has('EXT_mesh_gpu_instancing') || instanced) return MODEL_INSTANCING_PROBLEM
  if (ownLook(look)) {
    const own = ownLookProblem(json, used, binary, src, limits, look === 'brought')
    if (own) return own
  }
  // GLTFLoader only warns about a required extension it doesn't know, and shows the model wrong
  const unread = required.find((name) => typeof name !== 'string' || !readableExtension(name, look))
  if (unread !== undefined) return `the model needs the glTF extension '${String(unread)}', which lysark doesn't read: export it without it`
  return null
}

type Json = Record<string, unknown>
const asJson = (value: unknown): Json | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : undefined)
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const isIndex = (value: unknown, length: number): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < length
/** whether two runs of bytes are the same, without Node's Buffer: the compiler runs in the browser too */
const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, k) => byte === b[k])

/** a glTF item as a message names it: by its name, or by its place in the file, counted from 1 */
function itemName(item: unknown, k: number): string {
  const name = asJson(item)?.name
  return typeof name === 'string' && name.trim() !== '' ? `'${name}'` : `number ${k + 1}`
}

/** whether an extension of the material has the factor above 0, compared as three compares it ('0.5' is above) */
const above0 = (extensions: Json, extension: string, factor: string) => (asJson(extensions[extension])?.[factor] as number) > 0

/**
 * the material extensions GLTFLoader reads textures from (three r185), in the
 * order it registers their readers, each with its textures in the order it
 * reads them, and whether it reads one as a colour, in sRGB (the others, a
 * normal map's say, are data); and whether three draws them, so uploads them,
 * with the material as GLTFLoader makes it (WebGLPrograms' HAS_CLEARCOAT and
 * the like): a clearcoat's, iridescence's or anisotropy's only with its
 * factor (strength) above 0, and a transmission's and a volume's thickness
 * only with the transmission factor above 0, as GLTFLoader leaves each at 0
 * when the file doesn't give it; a sheen's always, as GLTFLoader sets sheen 1
 */
const EXTENSION_TEXTURES: Array<{ extension: string; textures: Array<[key: string, colour: boolean]>; drawn: (extensions: Json) => boolean }> = [
  {
    extension: 'KHR_materials_clearcoat',
    textures: [['clearcoatTexture', false], ['clearcoatRoughnessTexture', false], ['clearcoatNormalTexture', false]],
    drawn: (extensions) => above0(extensions, 'KHR_materials_clearcoat', 'clearcoatFactor'),
  },
  { extension: 'KHR_materials_sheen', textures: [['sheenColorTexture', true], ['sheenRoughnessTexture', false]], drawn: () => true },
  {
    extension: 'KHR_materials_transmission',
    textures: [['transmissionTexture', false]],
    drawn: (extensions) => above0(extensions, 'KHR_materials_transmission', 'transmissionFactor'),
  },
  {
    extension: 'KHR_materials_volume',
    textures: [['thicknessTexture', false]],
    drawn: (extensions) => above0(extensions, 'KHR_materials_transmission', 'transmissionFactor'),
  },
  { extension: 'KHR_materials_specular', textures: [['specularTexture', false], ['specularColorTexture', true]], drawn: () => true },
  {
    extension: 'KHR_materials_iridescence',
    textures: [['iridescenceTexture', false], ['iridescenceThicknessTexture', false]],
    drawn: (extensions) => above0(extensions, 'KHR_materials_iridescence', 'iridescenceFactor'),
  },
  {
    extension: 'KHR_materials_anisotropy',
    textures: [['anisotropyTexture', false]],
    drawn: (extensions) => above0(extensions, 'KHR_materials_anisotropy', 'anisotropyStrength'),
  },
  { extension: 'EXT_materials_bump', textures: [['bumpTexture', false]], drawn: () => true },
]

/** a texture GLTFLoader loads for a material: whether it reads it as a colour, and whether three draws it */
interface Loaded {
  texture: Json
  colour: boolean
  drawn: boolean
}

/**
 * The textures GLTFLoader loads for a material (three r185, loadMaterial),
 * in the order it asks for them, each with whether it reads it as a colour
 * and whether three draws it: the base colour, the metal and roughness, each
 * extension's (EXTENSION_TEXTURES), then the normal map, the occlusion and
 * the emission. An unlit material (KHR_materials_unlit) has its base colour
 * only. A texture anywhere else, in an extension GLTFLoader doesn't read say,
 * is never loaded.
 */
function loadedTextures(value: unknown): Loaded[] {
  const material = asJson(value)
  const extensions = asJson(material?.extensions) ?? {}
  const pbr = asJson(material?.pbrMetallicRoughness) ?? {}
  const found: Loaded[] = []
  const add = (from: Json | undefined, key: string, colour: boolean, drawn = true) => {
    const texture = asJson(from?.[key])
    if (texture) found.push({ texture, colour, drawn })
  }
  add(pbr, 'baseColorTexture', true)
  if (extensions.KHR_materials_unlit) return found
  add(pbr, 'metallicRoughnessTexture', false)
  for (const { extension, textures, drawn } of EXTENSION_TEXTURES) {
    for (const [key, colour] of textures) add(asJson(extensions[extension]), key, colour, drawn(extensions))
  }
  add(material, 'normalTexture', false)
  add(material, 'occlusionTexture', false)
  add(material, 'emissiveTexture', true)
  return found
}

/**
 * The materials GLTFLoader loads, by index, in the order it loads them (three
 * r185): each scene's nodes depth first, a node's mesh's before its
 * children's, then the nodes the animations move, each node and material
 * once. A material no such node's mesh has is never loaded. And the
 * materials three can draw: a triangles primitive's (not a line's or points',
 * which parseModel drops, models.ts meshesOnly) under the scene the model
 * shows, the file's `scene` or else its first; with those meshes. Every
 * scene's materials are loaded, and the animations' (parseModel plays none),
 * though only those are drawn.
 *
 * Undefined for a file glTF doesn't allow on that way: a reference that isn't
 * an index, which GLTFLoader follows past this walk ('4' and [4] name the
 * fourth node as 4 does); a scene, node, mesh, primitive, animation or
 * channel target that isn't an object, or a list of them that isn't a list;
 * or a node under itself, or under two nodes; on which GLTFLoader fails, or
 * which it reads as none or leaves under the last it loads. No exporter
 * writes them.
 */
function loadedMaterials(json: Json, count: number): { order: number[]; drawn: Set<number>; meshes: Set<number> } | undefined {
  const nodes = listOf(json.nodes)
  const meshes = listOf(json.meshes)
  const order: number[] = []
  const visited = new Set<number>()
  const loaded = new Set<number>()
  /** each node's parent, as the walks find them */
  const parents = new Map<unknown, number>()
  /** follows the node and those under it, false for one glTF doesn't allow */
  const visit = (start: unknown): boolean => {
    const stack = [start]
    // a node this walk meets again is under itself
    const met = new Set<number>()
    while (stack.length > 0) {
      const n = stack.pop()
      if (!isIndex(n, nodes.length) || met.has(n)) return false
      met.add(n)
      // one an earlier walk followed, from another scene or an animation, is followed once
      if (visited.has(n)) continue
      visited.add(n)
      const node = asJson(nodes[n])
      if (!node) return false
      if (node.mesh !== undefined) {
        const mesh = isIndex(node.mesh, meshes.length) ? asJson(meshes[node.mesh]) : undefined
        if (!mesh || !Array.isArray(mesh.primitives)) return false
        for (const item of mesh.primitives) {
          const primitive = asJson(item)
          if (!primitive) return false
          const material = primitive.material
          if (material === undefined) continue
          if (!isIndex(material, count)) return false
          if (!loaded.has(material)) {
            loaded.add(material)
            order.push(material)
          }
        }
      }
      if (node.children !== undefined && !Array.isArray(node.children)) return false
      const children = listOf(node.children)
      for (let k = children.length - 1; k >= 0; k--) {
        if (parents.has(children[k])) return false
        parents.set(children[k], n)
        stack.push(children[k])
      }
    }
    return true
  }
  const scenes = listOf(json.scenes)
  for (const item of scenes) {
    const scene = asJson(item)
    if (!scene || (scene.nodes !== undefined && !Array.isArray(scene.nodes))) return undefined
    for (const n of listOf(scene.nodes)) if (!visit(n)) return undefined
  }
  for (const item of listOf(json.animations)) {
    const animation = asJson(item)
    if (!animation || !Array.isArray(animation.channels)) return undefined
    for (const channel of animation.channels) {
      const target = asJson(asJson(channel)?.target)
      // a channel with no node moves something else (KHR_animation_pointer), which GLTFLoader passes over
      if (!target || (target.node !== undefined && !visit(target.node))) return undefined
    }
  }
  // what three can draw: the shown scene's triangles, each of its nodes walked above, under one parent each
  if (json.scene !== undefined && !isIndex(json.scene, scenes.length)) return undefined
  const drawn = new Set<number>()
  const shown = new Set<number>()
  const stack = [...listOf(asJson(scenes[(json.scene as number | undefined) ?? 0])?.nodes)] as number[]
  // a node met again, as in a scene listing it twice, is walked once: so the walk ends even were a loop to pass the refusal above
  const walked = new Set<number>()
  while (stack.length > 0) {
    const n = stack.pop()!
    if (walked.has(n)) continue
    walked.add(n)
    const node = asJson(nodes[n])!
    if (node.mesh !== undefined) {
      shown.add(node.mesh as number)
      for (const item of listOf(asJson(meshes[node.mesh as number])!.primitives)) {
        const primitive = asJson(item)!
        if ([undefined, 4, 5, 6].includes(primitive.mode as number | undefined) && primitive.material !== undefined) drawn.add(primitive.material as number)
      }
    }
    // one at a time: a spread of a node's children into push() overflows the stack at some 125,000
    for (const child of listOf(node.children)) stack.push(child as number)
  }
  return { order, drawn, meshes: shown }
}

/**
 * Whether parseModel hides the material, so three never draws it: cut out
 * (alpha mode MASK) with its colour's alpha alone under the cutoff (models.ts,
 * shadowedCutOut). GLTFLoader makes the cutoff its alphaTest, 0.5 when the
 * file gives none, and the colour's alpha its opacity, which three leaves at 1
 * when it is undefined (three r185, loadMaterial, Material.setValues); both
 * as the file writes them, so they are compared as three compares them (an
 * undefined alpha, compared, is neither under nor over).
 */
function cutAway(value: unknown): boolean {
  const material = asJson(value)
  if (material?.alphaMode !== 'MASK') return false
  const cutoff = (material.alphaCutoff !== undefined ? material.alphaCutoff : 0.5) as number
  const colour = asJson(material.pbrMetallicRoughness)?.baseColorFactor
  const alpha = (Array.isArray(colour) ? colour[3] : 1) as number
  return !(cutoff <= 0 || alpha >= 1) && alpha < cutoff
}

/** the filter values GLTFLoader reads (WEBGL_FILTERS in three r185): nearest, linear and the four mipmap ones */
const SAMPLER_FILTERS = [9728, 9729, 9984, 9985, 9986, 9987]
/** the wrap values it reads (WEBGL_WRAPPINGS): clamp to edge, mirrored repeat, repeat */
const SAMPLER_WRAPS = [33071, 33648, 10497]
/** a sampler's settings GLTFLoader reads, with the values it knows and what it takes for any other (glTF's defaults) */
const SAMPLER_SETTINGS: Array<[name: string, values: number[], otherwise: number]> = [
  ['magFilter', SAMPLER_FILTERS, 9729],
  ['minFilter', SAMPLER_FILTERS, 9987],
  ['wrapS', SAMPLER_WRAPS, 10497],
  ['wrapT', SAMPLER_WRAPS, 10497],
]

/**
 * A texture's filters and wraps as GLTFLoader sets them from its sampler,
 * as one string: two textures read the same way have the same. As three
 * r185 reads it, `samplers[sampler]`, each value looked up in its table,
 * and a value the table doesn't have read as glTF's default; but a name the
 * table has from Object's prototype (a crafted 'constructor') three takes as
 * it finds it, so it is kept as itself.
 */
function samplerSettings(samplers: unknown[], sampler: unknown): string {
  const key = String(sampler)
  const settings = asJson(Object.hasOwn(samplers, key) ? (samplers as unknown as Json)[key] : undefined) ?? {}
  return SAMPLER_SETTINGS.map(([name, values, otherwise]) => {
    const value = String(settings[name])
    if (values.some((known) => String(known) === value)) return value
    return value in {} ? `'${value}'` : String(otherwise)
  }).join(' ')
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** a PNG's size in pixels, from its header (IHDR), without decoding it; undefined if it isn't a PNG */
export function pngSize(data: Uint8Array): { width: number; height: number } | undefined {
  if (data.length < 24 || PNG_SIGNATURE.some((byte, k) => data[k] !== byte) || !startsWith(data, 'IHDR', 12)) return undefined
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const width = view.getUint32(16)
  const height = view.getUint32(20)
  return width > 0 && height > 0 ? { width, height } : undefined
}

/**
 * A JPEG's size in pixels, from its frame header (SOF0 to SOF15), without
 * decoding it; undefined if it isn't a JPEG, has no frame header before its
 * image data, or has a marker libjpeg reads otherwise or refuses.
 */
export function jpegSize(data: Uint8Array): { width: number; height: number } | undefined {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return undefined
  let at = 2
  while (at + 4 <= data.length) {
    if (data[at] !== 0xff) return undefined
    const marker = data[at + 1]
    // a fill byte before a marker, and the markers without a length
    if (marker === 0xff) {
      at += 1
      continue
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2
      continue
    }
    // the start of another image, its end, or its data: no frame header came first
    if (marker === 0xd8 || marker === 0xd9 || marker === 0xda) return undefined
    // as libjpeg, the browsers' JPEG decoder, reads them. FF 00 isn't a marker:
    // libjpeg skips it and every byte up to the next FF, so a length read after
    // it could skip a frame header that libjpeg reads, and a larger image would
    // pass. And libjpeg refuses the reserved markers (0x02 to 0xbf, 0xc8, 0xde,
    // 0xdf, 0xf0 to 0xfd), so the image wouldn't show
    if (marker <= 0xbf || marker === 0xc8 || marker === 0xde || marker === 0xdf || (marker >= 0xf0 && marker <= 0xfd)) return undefined
    const length = (data[at + 2] << 8) | data[at + 3]
    if (length < 2) return undefined
    // the frame headers are 0xc0 to 0xcf, but for 0xc4 (Huffman tables) and 0xcc (arithmetic coding)
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xcc) {
      if (length < 8 || at + 9 > data.length) return undefined
      const height = (data[at + 5] << 8) | data[at + 6]
      const width = (data[at + 7] << 8) | data[at + 8]
      return width > 0 && height > 0 ? { width, height } : undefined
    }
    at += 2 + length
  }
  return undefined
}

/**
 * What is wrong with a GLB shown with material: file, its own materials and
 * textures, or null (decision 10 in scene-files-proposal.md). The rest of
 * the file has passed modelBytesProblem's checks. `binary` is its binary
 * chunk, where its images are.
 *
 * Its textures must be PNG or JPEG images in the file, their sizes read from their headers here;
 * those three draws at most MAX_TEXTURE_PIXELS on a side and MAX_TEXTURE_TOTAL_PIXELS in all, as
 * many copies as the graphics card holds. The materials three draws (the
 * shown scene's triangles', but not a cut-out one parseModel hides) mustn't be what the stage draws
 * wrong, black or not at all: see-through (blended, or transmission; a
 * cut-out material, alpha mode MASK, is drawn in the opaque pass and
 * allowed), or metallic beyond MAX_FILE_METALNESS without a metallic texture
 * (the stage has no reflections); and a textured mesh it draws must have the
 * texture coordinates its textures use. A mesh without a material is allowed: three
 * would give it a fully metallic default, near black on the stage, and
 * objects.ts makes it grey instead. `src` is the model's path, for the
 * message about all its textures together. With `limits` off, the images'
 * sides and their total aren't limited; their headers are still read, so a
 * broken or mislabelled image is still refused. A model a course's scene
 * brings (`brought`) has its textures checked, as they load and fill the
 * graphics card the same, and the texture coordinates they are read through
 * must be ones three.js has (TEXCOORD_0 to TEXCOORD_3), or their shader
 * doesn't compile; but not its materials' look, nor whether a mesh has the
 * coordinates a texture reads (one it lacks reads as 0), which are how the
 * scene's code shows it, and no message suggests a material: line.
 */
function ownLookProblem(
  json: Json,
  used: Set<unknown>,
  binary: Uint8Array | undefined,
  src: string | undefined,
  limits: ModelLimits,
  brought: boolean,
): string | null {
  const notGlb = `the model isn't a binary glTF 2.0 file. Export it again as glTF Binary (.glb)`
  // a scene file can write a colour instead; a course's scene has no material: line
  const orColour = (colour: string) => (brought ? '' : `, or write a colour such as material: ${colour}`)
  const images = listOf(json.images)
  const textures = listOf(json.textures)
  const materials = listOf(json.materials)
  const bufferViews = listOf(json.bufferViews)
  // GLTFLoader reads a texture's offset, scale and turn only when extensionsUsed lists the extension
  const transforms = listOf(json.extensionsUsed).includes('KHR_texture_transform')

  const other = unshownTextures(json, used)
  if (other) return other
  // each image's size, by its place in the file, and the first image of the same type and bytes: lysark's
  // loader gives each image a data: address of its type and bytes (models.ts, fileImages), so those are one
  const sizes: Array<{ width: number; height: number }> = []
  const same: number[] = []
  const kept: Array<{ type: string; data: Uint8Array }> = []
  for (const [k, item] of images.entries()) {
    const image = asJson(item)
    const name = itemName(item, k)
    if (image?.uri !== undefined) {
      return `the model keeps its image ${name} outside the .glb (in another file or a data: address): export it as one self-contained .glb`
    }
    const view = isIndex(image?.bufferView, bufferViews.length) ? asJson(bufferViews[image!.bufferView as number]) : undefined
    if (!view) return notGlb
    const type = image!.mimeType
    if (typeof type !== 'string' || !Object.hasOwn(TEXTURE_IMAGES, type)) {
      const what = typeof type === 'string' ? `'${type}'` : 'of no type it says'
      return `the model's image ${name} is ${what}: a lecture shows PNG and JPEG textures only. Export the textures as PNG or JPEG (${BLENDER_IMAGES})`
    }
    const start = view.byteOffset ?? 0
    const length = view.byteLength
    if (!binary || !Number.isInteger(start) || !Number.isInteger(length) || (start as number) < 0 || (start as number) + (length as number) > binary.length) {
      return notGlb
    }
    const data = binary.subarray(start as number, (start as number) + (length as number))
    const size = type === 'image/png' ? pngSize(data) : jpegSize(data)
    if (!size) return `the model's image ${name} isn't the ${TEXTURE_IMAGES[type]} the file says it is: export it again`
    const address = { type: type === 'image/jpg' ? 'image/jpeg' : type, data }
    const first = kept.findIndex((other) => other.type === address.type && sameBytes(other.data, data))
    same.push(first === -1 ? k : first)
    kept.push(address)
    sizes.push(size)
  }
  for (const [k, texture] of textures.entries()) {
    if (!isIndex(asJson(texture)?.source, images.length)) return `the model's texture ${itemName(texture, k)} has no image in the file: export it again`
  }
  // what the graphics card holds of them (three r185). GLTFLoader loads the
  // materials of the nodes its scenes and animations name (loadedMaterials)
  // and the textures each reads (loadedTextures), in that order; an image no
  // loaded texture uses is never loaded. It makes one texture for each image
  // address and sampler (by its index) they name, with the sampler's filters
  // and wraps, all before it gives any to a material, so each starts without
  // a colour space; its picture (three's Source) is the image the first
  // texture naming that address and sampler has, so two images of the same
  // bytes share one through the same sampler, and each image has one
  // whatever samplers read it. A material reading one as a colour sets sRGB
  // on it; one reading other texture coordinates (its own texCoord above 0),
  // or with an offset, scale, turn or other texCoord (KHR_texture_transform),
  // gets a copy of it, which keeps the colour space the texture has then:
  // sRGB if a colour read it uncopied before. three uploads a picture once for
  // each filter, wrap and colour space among the textures it draws
  // (WebGLTextures' cache key), so each counts once for each of those: not a
  // material's three doesn't draw (shownMaterial), though its reads set
  // colour spaces all the same, nor a texture it doesn't draw
  // (EXTENSION_TEXTURES). A texture the file lacks is refused below
  interface Read {
    /** GLTFLoader's texture, as it keeps it: by the image's address and the sampler */
    texture: string
    /** the image whose picture that texture has */
    image: number
    /** the image the texture names, which has the same bytes, so the same size */
    source: number
    /** its filters and wraps */
    how: string
    colour: boolean
    copied: boolean
    /** whether three draws it: a texture it draws, of a material it draws */
    drawn: boolean
  }
  const reads: Read[] = []
  const pictures = new Map<string, number>()
  const samplers = listOf(json.samplers)
  const loaded = loadedMaterials(json, materials.length)
  if (!loaded) return notGlb
  // the materials three draws: of the shown scene's triangles, but not one parseModel hides
  const shownMaterial = (k: number) => loaded.drawn.has(k) && !cutAway(materials[k])
  for (const k of loaded.order) {
    for (const { texture: info, colour, drawn } of loadedTextures(materials[k])) {
      if (!isIndex(info.index, textures.length)) continue
      const texture = asJson(textures[info.index])!
      // GLTFLoader's assignTexture and extendTexture: the texture's own texCoord copies it only above 0
      // (Blender writes -1 for none); a transform does unless it changes nothing, its texCoord none or
      // that channel, and no offset, turn or scale
      const channel = (info.texCoord as number) > 0 ? info.texCoord : 0
      const transform = transforms ? asJson(asJson(info.extensions)?.KHR_texture_transform) : undefined
      const moved =
        transform !== undefined &&
        ((transform.texCoord !== undefined && transform.texCoord !== channel) ||
          transform.offset !== undefined ||
          transform.rotation !== undefined ||
          transform.scale !== undefined)
      const cached = `${same[texture.source as number]} ${String(texture.sampler)}`
      if (!pictures.has(cached)) pictures.set(cached, texture.source as number)
      reads.push({
        texture: cached,
        image: pictures.get(cached)!,
        source: texture.source as number,
        how: samplerSettings(samplers, texture.sampler),
        colour,
        copied: channel !== 0 || moved,
        drawn: drawn && shownMaterial(k),
      })
    }
  }
  // each upload, by its picture, filters and wraps and colour space, and its pixels
  const copies = new Map<string, number>()
  for (const [k, read] of reads.entries()) {
    if (!read.drawn) continue
    const sharesColour = (other: Read) => other.texture === read.texture && other.colour && !other.copied
    // the texture is in sRGB, as it is drawn, once any colour reads it uncopied; a copy as it was when made
    const sRGB = read.colour || (read.copied ? reads.slice(0, k).some(sharesColour) : reads.some(sharesColour))
    const { width, height } = sizes[read.image]
    copies.set(`${read.image} ${read.how} ${sRGB ? 'colour' : 'data'}`, width * height)
  }
  const shown = new Set(reads.filter((read) => read.drawn).map((read) => read.image))
  // a side over the limit, in the file's order, of an image a texture three draws names: one only
  // another of the file's scenes, a part three never draws, or no texture reads is never uploaded
  // (the author's answer of 2026-12-04). Then one a loaded texture names, drawn or not, as the
  // browser still opens it (MAX_LOADED_IMAGE_PIXELS); one no loaded texture names is never opened.
  // The drawn first, as of two images of the same bytes, one drawn and one only loaded, the drawn
  // one is to be scaled to 2048, and a drawn image under the first limit is under the second. Before
  // the total, which names no image to scale down
  if (limits === 'on') {
    const drawn = new Set(reads.filter((read) => read.drawn).map((read) => read.source))
    const loaded = new Set(reads.map((read) => read.source))
    const scale = `Scale the image down (in Blender's Image Editor, Image > Resize, then Image > Save) and export again${orColour('grey')}`
    const over = (limit: number, among: Set<number>) =>
      sizes.findIndex(({ width, height }, k) => among.has(k) && Math.max(width, height) > limit)
    const big = over(MAX_TEXTURE_PIXELS, drawn)
    if (big >= 0) {
      const { width, height } = sizes[big]
      return `the model's image ${itemName(images[big], big)} is ${width} x ${height} pixels: a texture may be at most ${MAX_TEXTURE_PIXELS} pixels on a side. ${scale}`
    }
    const huge = over(MAX_LOADED_IMAGE_PIXELS, loaded)
    if (huge >= 0) {
      const { width, height } = sizes[huge]
      return (
        `the model's image ${itemName(images[huge], huge)} is ${width} x ${height} pixels: the model doesn't show it, ` +
        `but loads it, and an image it loads may be at most ${MAX_LOADED_IMAGE_PIXELS} pixels on a side, so that a browser can open it. ${scale}`
      )
    }
  }
  let total = 0
  for (const pixels of copies.values()) total += pixels
  if (limits === 'on' && total > MAX_TEXTURE_TOTAL_PIXELS) {
    // about 90 MB: as RGBA, 4 bytes a pixel, and a third more for the smaller copies (mipmaps)
    const held = `${shown.size} image${shown.size === 1 ? '' : 's'}${copies.size > shown.size ? `, held as ${copies.size} copies` : ''}`
    const why =
      copies.size > shown.size
        ? ` The graphics card holds an image once for each Interpolation and Extension its Image Texture nodes in Blender ` +
          `give it, and can hold it twice when it is both a colour and other data, such as a normal map.`
        : ''
    return (
      `${src === undefined ? 'the model' : `the model '${src}'`} has ${grouped(total)} pixels of textures in all (${held}); ` +
      `a model may have at most ${grouped(MAX_TEXTURE_TOTAL_PIXELS)}, four ${MAX_TEXTURE_PIXELS} x ${MAX_TEXTURE_PIXELS} textures' worth ` +
      `(about 90 MB of the graphics card's memory).${why} Use fewer textures or smaller ones (in Blender's Image Editor, Image > Resize, ` +
      `then Image > Save) and export again${orColour('grey')}`
    )
  }

  // the look of each material three draws, and the texture coordinates the textures it draws of those GLTFLoader
  // loads for it read. One it doesn't draw, another scene's say, shows nothing: Blender exports every scene
  const coordinates: Array<Set<unknown>> = []
  for (const [k, item] of materials.entries()) {
    const material = asJson(item)
    const name = itemName(item, k)
    const read = new Set<unknown>()
    let missing = false
    for (const { texture, drawn } of loadedTextures(material)) {
      if (!isIndex(texture.index, textures.length)) missing = true
      // a texture three doesn't draw reads none: no shader has a place for them
      if (!drawn || !shownMaterial(k)) continue
      // KHR_texture_transform may say which, as GLTFLoader reads it: any texCoord the transform has, null
      // too, is the texture's channel; the texture's own only above 0, any other (Blender writes -1 for a
      // mesh with no UV map) leaving it at 0
      const transform = transforms ? asJson(asJson(texture.extensions)?.KHR_texture_transform) : undefined
      const own = (texture.texCoord as number) > 0 ? texture.texCoord : 0
      read.add(transform !== undefined && transform.texCoord !== undefined ? transform.texCoord : own)
    }
    if (missing) return `the model's material ${name} uses a texture the file doesn't have: export it again`
    coordinates.push(read)
    const extensions = asJson(material?.extensions) ?? {}
    // what follows is how it would look on the stage, which a course's scene's code decides itself. A
    // see-through one (transmission) is drawn from a picture of the stage behind it, which three.js keeps
    // and the scene manager frees (src/scene/transmission-targets.ts)
    if (brought || !shownMaterial(k)) continue
    if (material?.alphaMode === 'BLEND') {
      return `the model's material ${name} is see-through (blended, alpha mode BLEND), which the stage draws wrong or not at all: ${MODEL_BLEND_ADVICE}`
    }
    // cut out (Blender's alpha clip): drawn where its alpha is at least the
    // cutoff, as three's alphaTest. GLTFLoader hands three whatever the file
    // says, and glTF allows no cutoff under 0
    const cutoff = material?.alphaCutoff
    if (material?.alphaMode === 'MASK' && cutoff !== undefined && (typeof cutoff !== 'number' || cutoff < 0)) return notGlb
    const through = SEE_THROUGH_EXTENSIONS.find((extension) => extensions[extension] !== undefined)
    if (through) return `the model's material ${name} is see-through (${through}), which the stage can't draw: ${MODEL_OPAQUE_ADVICE}`
    // an unlit material shows its colour whatever the light; a metallic texture's pixels can't be read here
    const pbr = asJson(material?.pbrMetallicRoughness)
    // GLTFLoader hands three whatever the file says, which takes a string '1' as 1
    if (pbr?.metallicFactor !== undefined && typeof pbr.metallicFactor !== 'number') return notGlb
    const metalness = (pbr?.metallicFactor as number | undefined) ?? 1
    if (extensions.KHR_materials_unlit === undefined && pbr?.metallicRoughnessTexture === undefined && metalness > MAX_FILE_METALNESS) {
      const said = pbr?.metallicFactor === undefined ? 'metallicFactor left out, which glTF reads as 1; Blender leaves it out at Metallic 1' : `metallicFactor ${metalness}`
      return (
        `the model's material ${name} is metallic (${said}): the stage has no reflections for a metal ` +
        `to show, so it would look near black. Set its metallic to at most ${MAX_FILE_METALNESS} in the program that made it, ` +
        `or write a colour such as material: metal`
      )
    }
  }

  // each shown mesh's triangles: texture coordinates for its material's textures (lines and points are left
  // out). One without a material is shown grey, as Blender shows it (objects.ts), and has no textures
  for (const [k, item] of listOf(json.meshes).entries()) {
    if (!loaded.meshes.has(k)) continue
    const mesh = asJson(item)
    for (const primitive of listOf(mesh?.primitives).map(asJson)) {
      if (![undefined, 4, 5, 6].includes(primitive?.mode as number | undefined)) continue
      const index = primitive?.material
      if (index === undefined) continue
      if (!isIndex(index, materials.length)) return notGlb
      const attributes = asJson(primitive?.attributes) ?? {}
      for (const n of coordinates[index]) {
        // GLTFLoader reads TEXCOORD_0 to TEXCOORD_3, and three.js's shaders have only those: a texture read
        // through another, or through one that isn't a whole number (null too), is a shader that doesn't
        // compile, whoever's code shows the model
        if (!isIndex(n, 4)) {
          if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) return notGlb
          return (
            `the model's mesh ${itemName(item, k)} has a texture on texture coordinates TEXCOORD_${n} (its UV map number ${n + 1}), ` +
            `and three.js reads only the first four (TEXCOORD_0 to TEXCOORD_3), so it can't be drawn: have the texture use one of ` +
            `the mesh's first four UV maps and export it again (in Blender, the UV map its Image Texture reads, from a UV Map node ` +
            `or the one marked for rendering in Object Data > UV Maps)${brought ? '' : orColour('grey')}`
          )
        }
        // a missing one of the four reads as 0: how it looks, which a course's scene's code decides
        if (!brought && attributes[`TEXCOORD_${n}`] === undefined) {
          return (
            `the model's mesh ${itemName(item, k)} has a texture but not the texture coordinates it uses (TEXCOORD_${n}, a UV map): ` +
            `unwrap it in the program that made it${orColour('grey')}`
          )
        }
      }
    }
  }
  return null
}

/** what a model whose points aren't all numbers gets, in any unit or none (model-check.ts) */
export const MODEL_POINTS_PROBLEM = `the model's points aren't all numbers: export it again`

/** a whole number with a comma between each three digits, as 16,777,216 */
function grouped(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+$)/g, ',')
}

/** a length to three significant digits, without trailing zeros */
function rounded(value: number): string {
  return String(Number(value.toPrecision(3)))
}

/**
 * What is wrong with a model's size, or null: `maxSide` is the
 * largest side of its bounding box in the file's own units, read in `unit`.
 * Larger than MAX_METRES or smaller than a millimetre is a file read in the
 * wrong unit, and the message says which to write.
 */
export function modelExtentProblem(maxSide: number, unit: ModelUnit): string | null {
  const metres = maxSide * MODEL_UNITS[unit]
  if (!Number.isFinite(metres)) return MODEL_POINTS_PROBLEM
  if (metres > MAX_METRES) {
    return unit === 'm'
      ? `the model is ${rounded(metres)} m across, read in m. Is the file in millimetres? Write unit: mm`
      : `the model is ${rounded(metres)} m across even read in ${unit}: check unit`
  }
  if (metres < MIN_MODEL_METRES) {
    return unit === 'm'
      ? `the model is ${rounded(metres * 1000)} mm across, read in m: a model is at least 1 mm across. Export it again at its real size`
      : `the model is ${rounded(metres * 1000)} mm across, read in ${unit}. Is the file in metres? Leave out unit`
  }
  return null
}
