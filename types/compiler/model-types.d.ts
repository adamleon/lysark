// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import { type ModelUnit } from '../engine/object-types.js';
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
export declare const MODEL_FORMATS: {
    readonly '.stl': "stl";
    readonly '.glb': "glb";
};
export type ModelFormat = (typeof MODEL_FORMATS)[keyof typeof MODEL_FORMATS];
/** the format of the model file at `path`, by its extension (any case); undefined if not a model */
export declare function modelFormat(path: string): ModelFormat | undefined;
/** metres per unit of what a file is measured in (`unit:`, m without it) */
export declare const MODEL_UNITS: Record<ModelUnit, number>;
/**
 * At most this many bytes per model file on disk. About 100k triangles as
 * binary STL, and far under the editor host's own 32 MB per file, so the
 * lecturer sees this advice rather than the host's.
 */
export declare const MODEL_MAX_BYTES = 5000000;
/** a model must be at least this large (its largest side, metres): anything smaller is metres read as millimetres */
export declare const MIN_MODEL_METRES = 0.001;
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
export type ModelLook = 'file' | 'preset' | 'default' | 'brought';
/** what the look checks read: the file's own materials and textures */
export declare function ownLook(look: ModelLook): boolean;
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
export type ModelLimits = 'on' | 'off';
/** a model a lecture uses, as a scene file writes it; the compiler reports them, and the build and the panel read them */
export interface ModelRef {
    /** the path as written, from the lecture folder (where slides.md is) */
    src: string;
    format: ModelFormat;
    /** what the file is measured in, for the extent check */
    unit: ModelUnit;
    /** where its look comes from, for the checks of its textures and materials */
    look: ModelLook;
    /** whether the size limits hold for it: 'off' when its scene file says limits: off */
    limits: ModelLimits;
    /** the object that shows it */
    object: string;
    /** the scene file it is written in, `scenes/arm.yaml` */
    file: string;
    /** the line of its `model:` value */
    line: number;
}
/**
 * An image three draws may be at most this many pixels on a side: as RGBA with mipmaps, about 22
 * MB of GPU memory. One no drawn texture reads isn't uploaded, so isn't held to it (ownLookProblem;
 * the author's answer of 2026-12-04)
 */
export declare const MAX_TEXTURE_PIXELS = 2048;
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
export declare const MAX_TEXTURE_TOTAL_PIXELS: number;
/**
 * the three limits `limits: off` lifts, for the messages that name them; MAX_LOADED_IMAGE_PIXELS,
 * lifted with the side, isn't named, as it is there for the browser and not for size
 */
export declare const MODEL_LIMITS_LISTED: string;
/**
 * With material: file, a material without a metallic texture may be at most
 * this metallic. The stage has no reflections for a metal to show (no
 * environment map), so a metal shows only the key light's highlight and is
 * near black elsewhere. 0.6 is the `metal` preset's (src/scene/objects.ts).
 */
export declare const MAX_FILE_METALNESS = 0.6;
/** where a model is written, as a compile error names it: `scenes/arm.yaml, line 12: object 'bracket'` */
export declare function modelWhere(ref: Pick<ModelRef, 'file' | 'line' | 'object'>): string;
/**
 * A model object, by its scene file and name, as the panel names one it
 * leaves without its model while showing the file to other objects
 * (panel-models.ts, deck-from-source.ts): `scenes/arm.yaml marker`. A scene
 * file's path has no spaces, so the two can't run together.
 */
export declare function modelObjectKey(ref: Pick<ModelRef, 'file' | 'object'>): string;
/**
 * How an object reads its model file, as the checks see it: its unit, its
 * look and its scene file's limits. The build (vite-plugin-slides.ts) and
 * the panel (panel-models.ts) check a file once for each way its objects
 * read it, and name a problem at the first object that reads it that way, so
 * one file can pass for an object in a scene file with limits: off and be
 * refused, at its own line, for one in a file without.
 */
export declare function modelReadWay(ref: Pick<ModelRef, 'unit' | 'look' | 'limits'>): string;
/**
 * What is wrong with a model's path as written, or null. Only the text is
 * checked, so the compiler can say it with the scene file's line: where the
 * file is, and whether it is there, is for the build and the panel. As for
 * images, the path is from the lecture folder; unlike them it is taken
 * literally, without percent-decoding.
 */
export declare function modelPathProblem(src: string): string | null;
/**
 * A byte count in MB as the size messages write it ("the model is 40.1 MB"),
 * with as many decimals as it takes to show it is over `limit` bytes: the
 * build's 5 MB unless another is named, as the editor panel names VS Code's
 * 32 MB (panel-models.ts).
 */
export declare function megabytes(bytes: number, limit?: number): string;
/**
 * What to do about a model file over the limit; the editor panel also gives
 * it when VS Code won't read a file that large at all (panel-models.ts). A
 * GLB's textures count in it: a 2048-pixel photo is 5 MB or more as PNG, and
 * well under 1 MB as JPEG.
 */
export declare function modelSizeAdvice(format: ModelFormat): string;
/**
 * What is wrong with a model file of `bytes` bytes, or null. The build
 * asks before reading the file, and the panel from the length of the base64
 * the host sends, before decoding it. Nothing with `limits` off.
 */
export declare function modelSizeProblem(bytes: number, format: ModelFormat, limits?: ModelLimits): string | null;
/**
 * What a GLB with bones or GPU instancing gets. Told from the JSON here, and
 * from what the loader built in model-check.ts. dispose.ts frees what both
 * hold on the GPU since step 17 (a bone texture, instanced buffers), which was
 * the first reason; what stays: parseModel keeps a mesh's shape and look only,
 * so a skin's bone weights are dropped and its mesh can't be drawn, and the
 * outline look leaves both out (looks/outline.ts). Whether to allow instancing
 * now is a question for when a lecture needs it.
 */
export declare const MODEL_BONES_PROBLEM = "the model has bones (a skin), which a lecture can't show: apply the armature, or export without it";
export declare const MODEL_INSTANCING_PROBLEM = "the model uses GPU instancing: export it without GPU instances";
/** what a GLB with textures and no material: line gets: the lecturer chooses how it looks */
export declare const MODEL_TEXTURES_UNCHOSEN: string;
/**
 * What to do about a see-through material, with material: file: a
 * transmission one (glass), and with MODEL_BLEND_ADVICE a blended one.
 * Blender's glTF export writes a material as blended whenever the Principled
 * BSDF's Alpha is under 1 or has anything linked to it, but for alpha clip
 * (Blender 4.2 and later have no blend mode of their own); model-check.ts
 * says it too.
 */
export declare const MODEL_OPAQUE_ADVICE: string;
/**
 * What to do about a blended material (alpha mode BLEND), with material:
 * file: make it opaque, or cut its transparent parts out instead (alpha
 * clip, alpha mode MASK), which the stage draws, its shadow included. Blender
 * exports alpha clip for a Math node set to Round between the alpha and the
 * Principled BSDF's Alpha (or 1 - (alpha < cutoff) for another cutoff than 0.5).
 */
export declare const MODEL_BLEND_ADVICE: string;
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
export declare function modelBytesProblem(buffer: ArrayBuffer, format: ModelFormat, look?: ModelLook, src?: string, limits?: ModelLimits): string | null;
/** a PNG's size in pixels, from its header (IHDR), without decoding it; undefined if it isn't a PNG */
export declare function pngSize(data: Uint8Array): {
    width: number;
    height: number;
} | undefined;
/**
 * A JPEG's size in pixels, from its frame header (SOF0 to SOF15), without
 * decoding it; undefined if it isn't a JPEG, has no frame header before its
 * image data, or has a marker libjpeg reads otherwise or refuses.
 */
export declare function jpegSize(data: Uint8Array): {
    width: number;
    height: number;
} | undefined;
/** what a model whose points aren't all numbers gets, in any unit or none (model-check.ts) */
export declare const MODEL_POINTS_PROBLEM = "the model's points aren't all numbers: export it again";
/**
 * What is wrong with a model's size, or null: `maxSide` is the
 * largest side of its bounding box in the file's own units, read in `unit`.
 * Larger than MAX_METRES or smaller than a millimetre is a file read in the
 * wrong unit, and the message says which to write.
 */
export declare function modelExtentProblem(maxSide: number, unit: ModelUnit): string | null;
