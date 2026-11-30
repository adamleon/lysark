/**
 * Scenes a lecture can name in its `scene:` frontmatter. Each name is also the
 * module's `id`. The build imports only the scenes a lecture uses, so a lecture
 * without the Agilus doesn't carry its meshes.
 */
export const SCENE_NAMES = ['arm', 'pendulum', 'agilus', 'agilus-duo'] as const

/**
 * Where each scene's module is, from the engine's folder: the general scenes in
 * src/scenes/, the robots in src/robotics/scenes/ (docs/robotics.md). A test
 * checks that every name has a file.
 */
export const SCENE_FILES: Record<(typeof SCENE_NAMES)[number], string> = {
  arm: 'src/robotics/scenes/arm.ts',
  pendulum: 'src/scenes/pendulum.ts',
  agilus: 'src/robotics/scenes/agilus.ts',
  'agilus-duo': 'src/robotics/scenes/agilus-duo.ts',
}
