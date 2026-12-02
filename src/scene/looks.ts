import type * as THREE from 'three'
import { outline } from './looks/outline'
import { toon } from './looks/toon'

/**
 * The named looks (docs/looks.md): ways of drawing the 3D view beyond the
 * renderer's settings, such as toon shading or outlines. A look is an entry by
 * name, as a layout is (src/engine/layouts.ts). For the scene shown it starts a
 * run, which draws each frame and frees what it made when the scene is put
 * away or the look changes (src/scene/look-slot.ts). The build checks a look's
 * name against LOOK_NAMES (src/compiler/render-types.ts), which a test keeps
 * the same as these.
 */

/** what a look's run gets: the scene shown, and the theme's colours */
export interface LookContext {
  /** the scene's root: what the run may change while it draws, and puts back before the draw returns */
  root: THREE.Object3D
  /** a colour token's value for the 3D view (src/scene/scene-color.ts), read when the run starts */
  color(token: string): string
}

/** one frame: draw() renders the scene, and a look calls it exactly once */
export interface LookFrame {
  draw(): void
}

/** a look at work on one scene */
export interface LookRun {
  /**
   * Draws one frame: calls frame.draw() once, synchronously, with what the
   * look changes under the root in place, and puts everything back before it
   * returns, even when the draw throws. It keeps nothing that changes from
   * frame to frame, so two PDFs of one lecture are the same.
   */
  render(frame: LookFrame): void
  /** frees everything the run made, and nothing the scene owns */
  dispose(): void
}

export interface LookEntry {
  name: string
  start(ctx: LookContext): LookRun
}

/** the engine's looks, in the order they nest: a look draws inside the ones after it */
export const LOOKS: readonly LookEntry[] = [toon, outline]
