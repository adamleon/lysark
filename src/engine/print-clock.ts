/**
 * The PDF export's clock (docs/pdf-clock.md; the author's answer of 2026-12-04, lysark-v2.md
 * section 8), so that every export of a deck makes the same pages. In the print theme the deck's
 * frame loop runs on it, not on the wall clock:
 *
 * - its time advances PRINT_FRAME_MS in each frame in which the slide's motion steps, and stands
 *   still in every other frame, so a slide's frames come at the same times of the clock in every
 *   export, however fast or slow the browser's frames come and however long anything waits;
 * - a slide's motion steps from when the slide is entered (its targets set) and its content is in
 *   place (`ready`, the overlay's swap: its widgets then see its motion from the first step),
 * - until it rests: once the motion has been settled on this slide for PRINT_REST_MS of the
 *   slide's time (the motion's own hold), or after PRINT_MAX_MS of it for a slide that never
 *   settles. It then holds that state, however long the export waits, until the next slide is
 *   entered.
 *
 * Before the first slide, it holds. The classroom deck doesn't use it.
 */
export interface PrintClockOptions {
  /** whether the entered slide's content is in place (src/overlay/overlay.ts, `swapping`) */
  ready(): boolean
  /** the browser's requestAnimationFrame unless given (tests) */
  requestFrame?: (callback: () => void) => void
}

/** the time a frame in which the motion steps stands for, in ms: 1/60 s */
export const PRINT_FRAME_MS = 1000 / 60

/** how long a slide's motion is to have been settled on the slide before it holds, in ms: settled()'s own hold */
export const PRINT_REST_MS = 150

/** how long a slide's motion steps at most, in ms of the clock's time: one that never settles holds after this long */
export const PRINT_MAX_MS = 4000

// the two in frames: the clock counts its frames in whole numbers, and works its times out from
// them, so no sum's rounding decides when a slide holds (1000/60 added 240 times isn't 4000)
const REST_FRAMES = Math.round(PRINT_REST_MS / PRINT_FRAME_MS)
const MAX_FRAMES = Math.round(PRINT_MAX_MS / PRINT_FRAME_MS)

export class PrintClock {
  /** the frames in which a slide's motion has stepped, since the deck started */
  private frames = 0
  /** those of the slide entered last */
  private slideFrames = 0
  private phase: 'held' | 'waiting' | 'stepping' = 'held'
  private readonly requestAnimation: (callback: () => void) => void

  constructor(private readonly opts: PrintClockOptions) {
    this.requestAnimation = opts.requestFrame ?? ((callback) => requestAnimationFrame(() => callback()))
  }

  /** the clock's time, in ms: the frame loop's `now`, and the features' */
  readonly now = (): number => this.frames * PRINT_FRAME_MS

  /** the frame loop's requestFrame: the frame runs at the browser's next, at the clock's time, advanced if it steps */
  readonly requestFrame = (callback: (now: number) => void): void => {
    this.requestAnimation(() => callback(this.advance()))
  }

  /** a slide is entered, its targets set: its motion steps once its content is in place */
  enter(): void {
    this.phase = 'waiting'
    this.slideFrames = 0
  }

  /** whether this frame's motion steps: the frame loop's frame asks, before it steps */
  get stepping(): boolean {
    return this.phase === 'stepping'
  }

  /** whether the slide's motion has come to rest and holds: the export takes its picture then */
  get held(): boolean {
    return this.phase === 'held'
  }

  /** how long the slide's motion has stepped, in ms of the clock's time */
  get slideMs(): number {
    return this.slideFrames * PRINT_FRAME_MS
  }

  /**
   * After a frame's motion has stepped, whether it has settled: it holds once it has been settled
   * on this slide for PRINT_REST_MS. Asked after the camera has followed its anchor, so the held
   * view looks where the anchor came to rest
   */
  stepped(settled: boolean): void {
    if (this.phase === 'stepping' && settled && this.slideFrames >= REST_FRAMES) this.phase = 'held'
  }

  /**
   * Before a frame: a waiting slide steps once its content is in place, and a stepping one holds
   * after PRINT_MAX_MS, here and not after the frame's motion, so one whose frames throw holds too
   */
  private advance(): number {
    if (this.phase === 'waiting' && this.opts.ready()) this.phase = 'stepping'
    if (this.phase === 'stepping' && this.slideFrames >= MAX_FRAMES) this.phase = 'held'
    if (this.phase === 'stepping') {
      this.frames++
      this.slideFrames++
    }
    return this.now()
  }
}
