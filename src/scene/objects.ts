import * as THREE from 'three'
import { MODEL_UNITS } from '../compiler/model-types'
import { MATERIAL_FILE, WITHOUT_FILE_MATERIAL, type ObjectMaterial, type SceneObject } from '../engine/object-types'
import type { SceneInstance } from '../engine/scene-types'
import { sceneColor } from './scene-color'

/** how each colour takes the scene's light; the colour itself is its token, `--object-<name>` */
const SURFACE: Record<ObjectMaterial, { roughness: number; metalness: number }> = {
  grey: { roughness: 0.7, metalness: 0 },
  white: { roughness: 0.6, metalness: 0 },
  black: { roughness: 0.6, metalness: 0 },
  red: { roughness: 0.55, metalness: 0 },
  yellow: { roughness: 0.55, metalness: 0 },
  green: { roughness: 0.55, metalness: 0 },
  blue: { roughness: 0.55, metalness: 0 },
  wood: { roughness: 0.85, metalness: 0 },
  metal: { roughness: 0.35, metalness: 0.6 },
}

/** a frame's axes: their thickness and arrowheads, as parts of the axis length */
const AXIS_RADIUS = 0.025
const HEAD_LENGTH = 0.2
const HEAD_RADIUS = 0.06
/** however short the axes, this thick (metres), so a small frame still shows */
const MIN_AXIS_RADIUS = 0.002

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
export function addObjects(
  scene: Pick<SceneInstance, 'root' | 'anchors'>,
  objects: SceneObject[],
  color: (token: string) => string = sceneColor,
  models?: ReadonlyMap<string, THREE.Object3D>,
): void {
  for (const spec of objects) {
    // the compiler has checked both; this guards a deck built by other means
    // (own keys only: the anchors are a plain object, where 'constructor' and the like are taken)
    const parent = spec.parent === undefined ? scene.root : Object.hasOwn(scene.anchors, spec.parent) ? scene.anchors[spec.parent] : undefined
    if (!parent) throw new Error(`object '${spec.name}': its parent '${spec.parent}' isn't in the scene`)
    if (spec.name in Object.prototype) throw new Error(`object '${spec.name}': a name JavaScript keeps for itself`)
    if (Object.hasOwn(scene.anchors, spec.name)) throw new Error(`object '${spec.name}': the scene has an anchor of that name already`)
    const node = buildObject(spec, color, models?.get(spec.name))
    parent.add(node)
    scene.anchors[spec.name] = node
  }
}

/**
 * Put an object's node where `at` and `rotate` say, in its parent's frame:
 * `rotate` in degrees about x, then the turned y, then the turned z. The
 * editor moves objects with it too (src/editor/object-handles.ts).
 */
export function placeNode(node: THREE.Object3D, place: Pick<SceneObject, 'at' | 'rotate'>): void {
  node.position.set(...place.at)
  const [x, y, z] = place.rotate.map((degrees) => THREE.MathUtils.degToRad(degrees))
  node.rotation.set(x, y, z, 'XYZ')
}

/**
 * The object, its origin at `at`: a shape or a model stands on it, a frame's
 * axes start there. `model` is a model object's model (src/scene/models.ts);
 * without one, a model object is an empty node. `node.userData.middle` is how
 * high its middle is above `at` before `rotate`, where the editor's ring for
 * it sits (src/editor/object-handles.ts): 0 for a frame, a point and an empty
 * node.
 */
export function buildObject(spec: SceneObject, color: (token: string) => string = sceneColor, model?: THREE.Object3D): THREE.Group {
  const node = new THREE.Group()
  node.name = `object:${spec.name}`
  placeNode(node, spec)
  node.userData.middle = 0
  if (spec.shape === 'frame') {
    node.add(...frameAxes(spec.size[0], color))
    return node
  }
  if (spec.shape === 'point') return node
  if (spec.shape === 'model') {
    // with material: file, the model keeps the materials and textures it was parsed with
    // (src/scene/models.ts), but for a mesh its file gives no material, which is grey
    if (model && spec.model) node.userData.middle = fitModel(node, model, spec.model, () => presetMaterial(spec, color), spec.material === MATERIAL_FILE)
    return node
  }
  let geometry: THREE.BufferGeometry
  let height: number
  if (spec.shape === 'box') {
    const [width, h, depth] = spec.size
    geometry = new THREE.BoxGeometry(width, h, depth)
    height = h
  } else if (spec.shape === 'cylinder') {
    const [diameter, h] = spec.size
    geometry = new THREE.CylinderGeometry(diameter / 2, diameter / 2, h, 48)
    height = h
  } else {
    const [diameter] = spec.size
    geometry = new THREE.SphereGeometry(diameter / 2, 48, 24)
    height = diameter
  }
  const mesh = new THREE.Mesh(geometry, presetMaterial(spec, color))
  mesh.name = `object:${spec.name}:${spec.shape}`
  // standing on its origin, the middle of its underside
  mesh.position.y = height / 2
  mesh.castShadow = true
  mesh.receiveShadow = true
  node.add(mesh)
  node.userData.middle = height / 2
  return node
}

/**
 * The object's colour preset as a material, its token read now, when the
 * object is built (src/theme.ts). Grey for material: file: what a model's
 * mesh without a material of its own gets, and a shape, which the compiler
 * refuses.
 */
function presetMaterial(spec: SceneObject, color: (token: string) => string): THREE.MeshStandardMaterial {
  const material = spec.material === undefined || spec.material === MATERIAL_FILE ? 'grey' : spec.material
  return new THREE.MeshStandardMaterial({ color: color(`--object-${material}`), ...SURFACE[material] })
}

/**
 * The grey preset, its token read now: what a model's mesh without a material
 * of its own gets, from a scene file (fitModel) or a course's scene
 * (loadModel, src/scene/models.ts), as Blender shows one
 */
export function greyMaterial(color: (token: string) => string = sceneColor): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: color('--object-grey'), ...SURFACE.grey })
}

/**
 * Hangs a model on its object's node, so that the node's origin, `at`, is the
 * middle of the underside of the model's bounding box, measured after `unit`
 * and `up` and before `rotate`, which turns the node (decision 7 in
 * scene-files-proposal.md); the file's own origin is not used. Every mesh
 * gets the object's one preset, made by `preset`, in place of the file's
 * own; or, with `ownLook` (material: file), keeps the file's, but for a mesh
 * the file gives none (WITHOUT_FILE_MATERIAL), which gets the preset, grey.
 * The preset is made only if a mesh takes it. Returns how high the model's
 * middle is.
 */
function fitModel(
  node: THREE.Object3D,
  model: THREE.Object3D,
  { unit, up }: NonNullable<SceneObject['model']>,
  preset: () => THREE.Material,
  ownLook: boolean,
): number {
  // the model on a node of its own, so the node keeps only at and rotate, and
  // objects hung on the node (added after this) never count in the box
  const inner = new THREE.Group()
  inner.name = `${node.name}:model`
  inner.add(model)
  inner.scale.setScalar(MODEL_UNITS[unit])
  // a z-up file (ROS meshes, many CAD programs) is turned as the KUKA's URDF is (src/scenes/agilus.ts)
  if (up === 'z') inner.rotation.x = -Math.PI / 2
  // measured while inner has no parent and no position, so the box is in the
  // node's frame, in metres, as is inner's position, which three applies after its turn and scale
  const box = new THREE.Box3().setFromObject(inner, true)
  let middle = 0
  if (!box.isEmpty()) {
    inner.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2)
    middle = (box.max.y - box.min.y) / 2
  }
  let material: THREE.Material | undefined
  inner.traverse((part) => {
    const mesh = part as THREE.Mesh
    if (!mesh.isMesh) return
    // one material for all of them, as a frame's axes share theirs: dispose.ts frees it once
    if (!ownLook || mesh.userData[WITHOUT_FILE_MATERIAL]) mesh.material = material ??= preset()
    mesh.castShadow = true
    mesh.receiveShadow = true
  })
  node.add(inner)
  return middle
}

/** x, y and z as arrows of `length`, in the axis colours; unlit, so each shows its token's colour */
function frameAxes(length: number, color: (token: string) => string): THREE.Group[] {
  const radius = Math.max(length * AXIS_RADIUS, MIN_AXIS_RADIUS)
  const head = Math.min(length * HEAD_LENGTH, length / 2)
  const shaft = length - head
  const axes: Array<[string, string, THREE.Euler]> = [
    ['x', '--axis-x', new THREE.Euler(0, 0, -Math.PI / 2)],
    ['y', '--axis-y', new THREE.Euler(0, 0, 0)],
    ['z', '--axis-z', new THREE.Euler(Math.PI / 2, 0, 0)],
  ]
  return axes.map(([axis, token, turn]) => {
    // the theme's colour exactly, whatever the tone mapping (docs/render-settings.md)
    const material = new THREE.MeshBasicMaterial({ color: color(token), toneMapped: false })
    // built along y, from the origin out, then turned onto its axis
    const line = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, shaft, 16), material)
    line.position.y = shaft / 2
    const tip = new THREE.Mesh(new THREE.ConeGeometry(Math.max(length * HEAD_RADIUS, radius * 2.4), head, 24), material)
    tip.position.y = shaft + head / 2
    const arrow = new THREE.Group()
    arrow.name = `axis:${axis}`
    arrow.add(line, tip)
    arrow.rotation.copy(turn)
    return arrow
  })
}
