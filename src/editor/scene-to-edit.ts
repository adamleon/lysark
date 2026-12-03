/**
 * Whether a slide's scene is there for the editor panel to edit: its joints,
 * objects, camera view and pose (src/editor/runtime.ts). A slide whose scene
 * couldn't be put in place (docs/course-scenes.md, "A scene that fails") is
 * shown without it and isn't tried again until the page loads again, so the
 * panel says why rather than that the scene is loading, which it never would be.
 */
export type SceneToEdit<A> = { state: 'failed'; why: string } | { state: 'loading' } | { state: 'shown'; active: A }

export function sceneToEdit<A>(
  /** the scene the slide names */
  scene: string,
  engine: { readonly failure: { readonly message: string } | null },
  manager: { readonly busy: boolean; readonly activeSceneId: string | undefined; readonly active: A | null },
): SceneToEdit<A> {
  if (engine.failure) return { state: 'failed', why: engine.failure.message }
  // the slide has changed but its scene is still being swapped in
  if (manager.busy || manager.activeSceneId !== scene || !manager.active) return { state: 'loading' }
  return { state: 'shown', active: manager.active }
}
