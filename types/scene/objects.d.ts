// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import * as THREE from 'three';
import { type SceneObject } from '../engine/object-types.js';
import type { SceneInstance } from '../engine/scene-types.js';
/**
 * Add a scene file's objects to a scene as it is first built
 * (docs/scene-files.md, "Objects"). Each goes on its parent (an object before
 * it in the list, or an anchor of the scene) or into the scene's root, and
 * becomes an anchor of the scene by its name, which slides look at and label.
 * `color` reads a colour token when the object is built (src/theme.ts).
 * `models` are the model objects' models by object name, from the deck's
 * ModelLoader (src/scene/models.ts); a model object without one stays an
 * empty node, still an anchor and a parent.
 */
export declare function addObjects(scene: Pick<SceneInstance, 'root' | 'anchors'>, objects: SceneObject[], color?: (token: string) => string, models?: ReadonlyMap<string, THREE.Object3D>): void;
/**
 * Put an object's node where `at` and `rotate` say, in its parent's frame:
 * `rotate` in degrees about x, then the turned y, then the turned z. The
 * editor moves objects with it too (src/editor/object-handles.ts).
 */
export declare function placeNode(node: THREE.Object3D, place: Pick<SceneObject, 'at' | 'rotate'>): void;
/**
 * The object, its origin at `at`: a shape or a model stands on it, a frame's
 * axes start there. `model` is a model object's model (src/scene/models.ts);
 * without one, a model object is an empty node. `node.userData.middle` is how
 * high its middle is above `at` before `rotate`, where the editor's ring for
 * it sits (src/editor/object-handles.ts): 0 for a frame, a point and an empty
 * node.
 */
export declare function buildObject(spec: SceneObject, color?: (token: string) => string, model?: THREE.Object3D): THREE.Group;
/**
 * The grey preset, its token read now: what a model's mesh without a material
 * of its own gets, from a scene file (fitModel) or a course's scene
 * (loadModel, src/scene/models.ts), as Blender shows one
 */
export declare function greyMaterial(color?: (token: string) => string): THREE.MeshStandardMaterial;
