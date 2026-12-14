import type { JointInfo, SceneDescription } from '../compiler/scene-descriptions'

export type { JointInfo, SceneDescription }

/**
 * The scenes a lecture can name, from their descriptions (docs/scene-catalogue.md):
 * the `.yaml` beside each scene's code. The compiler never reads files, so each
 * place that compiles fills the catalogue first, from the descriptions it has:
 * the build reads them from the engine's folder (vite-plugin-scenes.ts), the
 * editor runtime and the tests get them built in (`virtual:lysark-scene-descriptions`).
 * The compiler and the editor ask it for a scene's joints and anchors, where
 * they had fixed tables before (step 12 of lysark-for-others-proposal.md).
 */
let scenes = new Map<string, SceneDescription>()

/** the scenes there are, from now on: the engine's and a course's own (docs/course-scenes.md) */
export function useScenes(descriptions: readonly SceneDescription[]): void {
  scenes = new Map(descriptions.map((d) => [d.name, d]))
}

/** the names a slide can write in `scene:`, sorted */
export function sceneNames(): string[] {
  return [...scenes.keys()].sort()
}

export function sceneDescription(name: string): SceneDescription | undefined {
  return scenes.get(name)
}

/** a scene's joints, in order, with their limits; none for a scene there isn't */
export function sceneJoints(name: string): JointInfo[] {
  return scenes.get(name)?.joints ?? []
}

/**
 * every channel a slide can name in a scene (docs/scene-catalogue.md): its joints, then its
 * other channels; undefined for a scene there isn't, which the build reports itself
 */
export function sceneChannels(name: string): string[] | undefined {
  const scene = scenes.get(name)
  return scene && [...scene.joints.map((joint) => joint.name), ...scene.channels]
}

/** where a scene's code is, from the engine's folder: beside its description, as .ts */
export function sceneModulePath(name: string): string | undefined {
  // from the engine's folder, or the course's for a course's own scene (its description says)
  return scenes.get(name)?.path.replace(/\.ya?ml$/i, '.ts')
}
