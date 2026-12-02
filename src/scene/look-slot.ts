import type * as THREE from 'three'
import { LOOKS, type LookEntry, type LookRun } from './looks'
import { sceneColor } from './scene-color'

/**
 * The one place a look draws (docs/looks.md): the scene layer draws every
 * frame through it. With no look, or no scene shown, it draws the scene as it
 * always did. With a look it starts the look's run at the first frame of the
 * scene shown, and the run's GPU resources live until the scene is put away
 * (hide, before the scene's own sweep, so two scenes' are never alive
 * together, spec §4.1) or the slide asks for another look.
 */
export class LookSlot {
  /** the look the slide shown asks for: 'none', or names such as 'toon outline' */
  private wanted = 'none'
  private root: THREE.Object3D | null = null
  /** the runs of the wanted looks for the scene shown, inner first; null until its first frame */
  private runs: LookRun[] | null = null
  /** a look that didn't draw once is said once, not every frame; a look asked for anew is checked anew */
  private said = false

  constructor(
    private readonly entries: readonly LookEntry[] = LOOKS,
    private readonly color: (token: string) => string = sceneColor,
  ) {}

  /** the look of the slide shown (its render settings' look, checked by the build or the token's reader) */
  want(look: string): void {
    if (look === this.wanted) return
    this.wanted = look
    this.said = false
    this.stop()
  }

  /** a scene is shown: its root, which a look draws */
  show(root: THREE.Object3D): void {
    this.stop()
    this.root = root
  }

  /** the scene is put away: the run frees what it made */
  hide(): void {
    this.stop()
    this.root = null
  }

  /** draws one frame: `draw` as it is, or inside the wanted looks' runs */
  render(draw: () => void): void {
    if (this.root === null || this.wanted === 'none') {
      draw()
      return
    }
    this.runs ??= this.start(this.root)
    let draws = 0
    const counted = () => {
      draws++
      draw()
    }
    // the first look draws inside the second, and so on
    const frame = this.runs.reduce<() => void>((inner, run) => () => run.render({ draw: inner }), counted)
    frame()
    if (draws !== 1 && !this.said) {
      this.said = true
      console.error(`the look '${this.wanted}' drew the scene ${draws} times in one frame, not once`)
    }
  }

  private start(root: THREE.Object3D): LookRun[] {
    const names = this.wanted.split(/\s+/)
    return this.entries.filter((entry) => names.includes(entry.name)).map((entry) => entry.start({ root, color: this.color }))
  }

  private stop(): void {
    for (const run of this.runs ?? []) run.dispose()
    this.runs = null
  }
}
