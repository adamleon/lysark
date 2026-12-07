import type { CompiledSlide, WidgetSpec } from './slide-types'
import type { SceneInstance } from './scene-types'
import type { SceneManager, TransitionResult } from './scene-manager'
import { channelNamed } from './channel-binding'
import { Overlay, type OverlayContext } from '../overlay/overlay'

export interface SlideEngineOptions {
  slides: CompiledSlide[]
  scenes: SceneManager
  overlay: Overlay
  overlayCtx: OverlayContext
  /** fired after a boundary transition, with the new binding (null = scene-less) */
  onSceneChange?(binding: SceneInstance | null): void
  /**
   * fired just before a slide's scene is built or restored at a boundary, so
   * the renderer has the slide's settings for the scene's first frame
   * (docs/render-settings.md); onSlideChange sets them for every slide too
   */
  onPrepareScene?(slide: CompiledSlide): void
  /**
   * the destination slide is entered, once its scene is in place and its joints
   * are set, before its text and widgets are shown: the features (the camera,
   * labels, idle, trajectories) stop for the slide before and start for this one
   * (src/engine/features.ts). Every slide, with a scene or without, so nothing
   * the slide before left lingers; `boundary` says a scene boundary was crossed.
   * Not on a navigation a faster one overtook, nor on reshow or a reveal step.
   */
  enterSlide?(slide: CompiledSlide, binding: SceneInstance | null, boundary: boolean): void
  /**
   * the slide shown has a reveal step more or fewer (next, prev,
   * showAllFragments), `step` from 0 (`step`): only when the step changed, after
   * its text is shown, and not while a slide is being entered, whose entry
   * carries its step. A course's script gets it (src/features/scripts.ts)
   */
  onReveal?(step: number): void
  /** fired for every destination slide (not just boundaries) — drives the
      presenter position indicator and overview highlight (§11) */
  onSlideChange?(index: number, slide: CompiledSlide): void
  /**
   * the slide's scene couldn't be put in place (src/engine/scene-manager.ts):
   * the slide was entered without it, just now (onSlideChange first), and
   * `error` says why, naming the scene. Not for a navigation a faster one
   * overtook. The navigation rejects with the error after this, so the page's
   * console (and the editor panel) hear of it as of any other
   */
  onSceneFailed?(slide: CompiledSlide, error: SlideSceneError): void
}

/**
 * The error a navigation rejects with when its slide's scene couldn't be put
 * in place: the scene manager's, which names the scene, with the slide's
 * number (from 0), so the editor panel's banner can tell one that belongs to a
 * slide the deck went past from the slide it shows (src/editor/panel-banner.ts)
 */
export class SlideSceneError extends Error {
  constructor(
    readonly slide: number,
    cause: unknown,
  ) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
  }
}

/**
 * Deck runtime (spec §4.3/§6): owns the slide index and fragment state,
 * applies each destination slide's effective targets (merged over scene
 * defaults) to the motion channels, and enters the slide for the features
 * (the camera among them). Navigation is reversible by construction because
 * targets are cumulative. Scene changes go through the
 * SceneManager; a navigation sequence token drops superseded transitions.
 */
export class SlideEngine {
  private index = -1
  private visibleChunks = 1
  private navSeq = 0
  /** a crossed boundary latched across supersession — the boundary belongs to
      the manager's state change, not to the navigation that requested it */
  private pendingBoundary = false
  /** destination overlay not shown yet: fragment keys must not touch the
      outgoing slide's DOM */
  private pendingShow = false
  /** why the slide shown has no scene, though it names one: its scene couldn't be put in place */
  private sceneFailure: SlideSceneError | null = null

  constructor(private readonly opts: SlideEngineOptions) {}

  get slideCount(): number {
    return this.opts.slides.length
  }

  get currentIndex(): number {
    return this.index
  }

  get current(): CompiledSlide {
    return this.opts.slides[this.index]
  }

  /**
   * the reveal step of the slide shown, from 0: its text up to the first `<!-- pause -->` is 0.
   * While a slide is being entered it is the step it will be shown at: entered forward, 0;
   * backward, its last (a course's script is started with it, src/features/scripts.ts)
   */
  get step(): number {
    return this.visibleChunks - 1
  }

  /** where a slide is in the deck, from 0, or -1: the PDF export names a widget's slide by it (scripts/export-pdf.mjs) */
  indexOf(slide: CompiledSlide): number {
    return this.opts.slides.indexOf(slide)
  }

  /**
   * The slide goTo asked for isn't entered yet: its scene, its joints' targets
   * and its features (the camera's flight) aren't in place, and the motion
   * still answers for the slide before. The PDF export waits for it before it
   * waits for the motion to settle (scripts/export-pdf.mjs).
   */
  get entering(): boolean {
    return this.pendingShow
  }

  /**
   * The error of the slide shown, entered without the scene it names because
   * the scene couldn't be put in place; null otherwise, and while a slide is
   * being entered. The PDF export stops on it (scripts/export-pdf.mjs).
   */
  get failure(): SlideSceneError | null {
    return this.pendingShow ? null : this.sceneFailure
  }

  start(index = 0): void {
    this.goTo(Math.min(Math.max(index, 0), this.slideCount - 1), 'forward')
  }

  next(): void {
    if (this.index < 0) return this.start()
    if (this.visibleChunks < this.current.fragments.length) {
      this.visibleChunks++
      // mid-transition the on-screen DOM is still the outgoing slide's;
      // show() reads visibleChunks when it fires, so the count arrives intact
      if (!this.pendingShow) this.revealed()
      return
    }
    if (this.index + 1 < this.slideCount) this.goTo(this.index + 1, 'forward')
  }

  prev(): void {
    if (this.index < 0) return this.start()
    if (this.visibleChunks > 1) {
      this.visibleChunks--
      if (!this.pendingShow) this.revealed()
      return
    }
    if (this.index > 0) this.goTo(this.index - 1, 'backward')
  }

  /**
   * Build the current slide's text and widgets again, at the same reveal step,
   * without moving the camera: after the stage changed size (the editor
   * panel's 16:9 shape, docs/stage.md), since plots take their size once.
   */
  reshow(): void {
    if (this.index < 0 || this.pendingShow) return
    this.opts.overlay.show(this.current, this.visibleChunks, this.opts.overlayCtx)
  }

  /** reveal every fragment of the current slide — the PDF exporter (§9c)
      wants each slide's complete end state, not its first reveal step */
  showAllFragments(): void {
    if (this.index < 0) return
    const before = this.visibleChunks
    this.visibleChunks = this.current.fragments.length
    // during a pending transition the queued overlay.show reads visibleChunks
    // when it fires, so we only push the count directly when already shown;
    // a slide already at its last step has no new one (the PDF export asks so of every slide)
    if (this.pendingShow) return
    if (this.visibleChunks === before) this.opts.overlay.setVisibleChunks(this.visibleChunks)
    else this.revealed()
  }

  /** the slide shown has a new reveal step: its text first, so nothing after can keep it from showing, then onReveal */
  private revealed(): void {
    this.opts.overlay.setVisibleChunks(this.visibleChunks)
    this.opts.onReveal?.(this.step)
  }

  /**
   * Jump to a slide. Entering forward shows the first fragment; entering
   * backward shows all fragments (you step back into the slide's end state).
   */
  goTo(index: number, direction: 'forward' | 'backward' = 'forward'): void {
    if (!Number.isInteger(index) || index < 0 || index >= this.slideCount || index === this.index) {
      return
    }
    const slide = this.opts.slides[index]
    this.index = index
    this.visibleChunks = direction === 'backward' ? slide.fragments.length : 1
    window.location.hash = String(index + 1)
    this.pendingShow = true
    this.sceneFailure = null
    void this.transitionAndApply(slide, index, ++this.navSeq)
  }

  private async transitionAndApply(slide: CompiledSlide, index: number, seq: number): Promise<void> {
    let result: TransitionResult
    try {
      result = await this.opts.scenes.transitionTo(slide.scene, () => this.opts.onPrepareScene?.(slide))
    } catch (error) {
      // the slide's scene couldn't be put in place, and the scene manager shows
      // none (it crosses a boundary with its next transition, the overtaking
      // navigation's included). A navigation still the deck's enters its slide
      // without the scene, at a boundary, and says why; then the error goes on
      // with the slide's number, as an error of entering the slide
      const failure = new SlideSceneError(index, error)
      if (seq !== this.navSeq) throw failure
      this.pendingBoundary = false
      this.sceneFailure = failure
      this.enter(slide, null, true)
      this.opts.onSceneFailed?.(slide, failure)
      throw failure
    }
    const { binding, boundary } = result
    // latch before the supersession check: if THIS navigation crossed the
    // boundary but a faster one wins, the survivor must still fire the
    // boundary side effects (snap camera, onSceneChange)
    this.pendingBoundary ||= boundary
    if (seq !== this.navSeq) return // superseded by faster navigation
    const crossed = this.pendingBoundary
    this.pendingBoundary = false
    this.enter(slide, binding, crossed)
  }

  /** the slide in place: its joints, the features, its text and widgets */
  private enter(slide: CompiledSlide, binding: SceneInstance | null, crossed: boolean): void {
    if (binding && slide.scene) this.applyTargets(slide, binding)
    if (crossed) this.opts.onSceneChange?.(binding)
    // the features on every slide (not just boundaries): moving within a scene
    // from a plain slide to an anchored one must swap the labels in, and a
    // scene-less slide must clear whatever the previous scene slide left up;
    // after the joints are set (idle sweeps around them) and before the
    // widgets are built (they read a trajectory's state)
    this.opts.enterSlide?.(slide, binding, crossed)
    this.pendingShow = false
    this.opts.overlay.show(slide, this.visibleChunks, this.opts.overlayCtx)
    // this.index is the survivor's index here (goTo set it synchronously)
    this.opts.onSlideChange?.(this.index, slide)
  }

  private applyTargets(slide: CompiledSlide, scene: SceneInstance): void {
    // gains first: restore scene defaults, then this slide's widget overrides
    for (const [name, gains] of Object.entries(scene.defaultGains)) {
      const pid = channelNamed(scene.channels, name)?.pid
      if (!pid) continue
      pid.kp = gains.kp
      pid.ki = gains.ki
      pid.kd = gains.kd
    }
    for (const widget of slide.widgets) {
      if (widget.type !== 'slider' || !widget.pid) continue // plots carry no gains
      const pid = channelNamed(scene.channels, widget.bind)?.pid
      if (!pid) continue
      if (widget.pid.kp !== undefined) pid.kp = widget.pid.kp
      if (widget.pid.ki !== undefined) pid.ki = widget.pid.ki
      if (widget.pid.kd !== undefined) pid.kd = widget.pid.kd
    }

    // joints: scene defaults ⊕ cumulative declared targets (spec §4.3)
    for (const [name, value] of Object.entries(slideJoints(slide, scene))) {
      const channel = channelNamed(scene.channels, name)
      if (!channel) {
        console.warn(`slide '${slide.id}': unknown joint channel '${name}'`)
        continue
      }
      channel.setpoint = value
    }
    // the camera's view is merged the same way, by the camera feature (src/features/camera.ts)
  }
}

/**
 * The joints a slide sets on its scene's channels when it is entered: the
 * scene's defaults, then the slide's cumulative declared targets over them
 * (spec §4.3). The defaults name every channel (the scene manager fills in
 * those the scene leaves out, src/engine/scene-manager.ts), so a slide sets
 * every joint, and looks the same however it was reached.
 */
export function slideJoints(slide: CompiledSlide, scene: SceneInstance): Record<string, number> {
  return { ...scene.defaults.joints, ...slide.effective.joints }
}

export type { WidgetSpec }
