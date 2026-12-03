// A course scene whose build waits and then fails, as one that waits for
// something it never gets would (docs/course-scenes.md, "A scene that fails").
// scripts/check-failed-scene.mjs builds a lecture with it and checks what the
// deck does: the slide is shown without its scene, with a note saying why.
import type { SceneModule } from 'lysark/api'

const scene: SceneModule = {
  id: 'broken',
  build: async () => {
    // long enough for a faster key to go on to the next slide meanwhile
    await new Promise((resolve) => setTimeout(resolve, 400))
    throw new Error('the rope was never loaded')
  },
}
export default scene
