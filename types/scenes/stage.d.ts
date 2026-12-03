// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import * as THREE from 'three';
export { disposeSceneGraph } from '../scene/dispose.js';
/**
 * Shared stage furniture (lights, grid, shadow catcher) built INTO each
 * scene's root so suspend/dispose covers it (spec §4.1) — the persistent
 * SceneLayer owns none of the world. Its colours are the theme's tokens, read
 * as the scene is built (src/styles.css).
 */
export declare function buildStage(): THREE.Group;
