// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import * as THREE from 'three';
import { type ModelFormat } from '../compiler/model-types.js';
import { type ModelLoader, type SceneObject } from '../engine/object-types.js';
/** how parseModel reads a file */
export interface ParseOptions {
    /** the file's own materials and textures (material: file); without, the meshes get no textures, and their materials are for fitModel to replace */
    ownLook?: boolean;
    /**
     * with ownLook, load the textures' images (true without). The build's
     * check in Node has no way to (model-check.ts): it reads their headers instead
     */
    images?: boolean;
}
/** a file's bytes from base64, in an ArrayBuffer exactly as long as the file (the loaders read the whole buffer) */
export declare function decodeBase64(base64: string): ArrayBuffer;
/**
 * A model a course's scene brings (docs/course-scenes.md, "Files a scene
 * brings"): `file` is its .glb or .stl imported with ?inline, which the
 * build has checked (vite-plugin-scenes.ts). Its meshes on a group of their
 * own, in the file's own units and axes, with the file's own materials and
 * textures, read as a scene file's models with material: file are, so a
 * GLB's textures come from the file itself, never from an address the
 * lecture file opened from disk couldn't load. As there, a mesh the file
 * gives no material, and an STL's, which has none, is grey (one material
 * for all of them, its colour the theme's when this is called: call it in
 * the scene's build, not as its module loads), and every mesh casts and
 * takes the stage's shadows; the scene's code can change both.
 */
export declare function loadModel(file: string): Promise<THREE.Group>;
/**
 * A model file's meshes, in the file's own units and axes, on a group of
 * their own. Rejects when the loader can't read the file, or one of the
 * images it loads. Only meshes are left: a GLB's lights, cameras, lines and
 * points go (the stage's own lights stay the only ones), and its animations
 * are not used. With `ownLook`, a GLB's meshes keep its materials and
 * textures, and one the file gives no material is marked WITHOUT_FILE_MATERIAL
 * for fitModel to make grey; without, they get no textures, and fitModel
 * gives them the preset.
 */
export declare function parseModel(buffer: ArrayBuffer, format: ModelFormat, { ownLook, images }?: ParseOptions): Promise<THREE.Group>;
/**
 * Builds the models of a scene's objects from the lecture's model files, as
 * base64 by the path the scene file writes (the student file's
 * `export const models` from vite-plugin-slides.ts, or the files the editor
 * panel read). Each object parses its own copy, so no two objects share
 * geometry, materials or textures. Never rejects: an object whose file it
 * hasn't got (the build and the panel have said why already) or can't read
 * keeps its empty node. So does an object in `leftOut`: the editor panel's
 * checks refused its file in its unit, look or scene file's limits, and
 * passed it for other objects (panel-models.ts).
 */
export declare function modelLoader(files: Record<string, string>, leftOut?: ReadonlySet<SceneObject>): ModelLoader;
/** an error's message, its first line only (a loader's can run on) */
export declare function firstLine(error: unknown): string;
