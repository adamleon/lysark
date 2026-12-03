/**
 * What the panel's banner says (docs/editor-host.md, "The banner"). It has two
 * things to say and shows the newer one:
 *
 * - the panel's last message: a save and whether it worked, the text's error
 *   ("Not updated, …"), what isn't shown (images, models), the preview that
 *   failed to start;
 * - the error the slide shown ran into while it runs (a frame that throws, a
 *   widget that fails), the first one since the panel came to that slide.
 *
 * When the newer one goes (a save's message after a moment, the slide's error
 * when the panel shows another slide), the other shows again. The runtime
 * draws it (src/editor/runtime.ts); this is only what it says, so it can be
 * tested without a browser.
 */
export type BannerKind = 'error' | 'ok'

export interface BannerSays {
  text: string
  kind: BannerKind
}

/** the banner's words for an error while slide `slide` (from 0) runs */
export function slideErrorText(slide: number, error: string): string {
  return `An error on slide ${slide + 1}:\n${error}`
}

export class BannerState {
  private message: BannerSays | null = null
  private error: { slide: number; text: string } | null = null
  /** the slide's error came after the message */
  private errorNewer = false

  /** a message: it shows at once, over the slide's error */
  say(text: string, kind: BannerKind): void {
    this.message = { text, kind }
    this.errorNewer = false
  }

  /** the message goes: the slide's error, if there is one, shows again */
  clear(): void {
    this.message = null
  }

  /**
   * An error while slide `slide` (from 0) is shown: it shows at once, over the
   * message. A slide's error is said once: false, and nothing changes, if the
   * banner has one for that slide already.
   */
  slideError(slide: number, text: string): boolean {
    if (this.error?.slide === slide) return false
    this.error = { slide, text }
    this.errorNewer = true
    return true
  }

  /** the panel shows slide `slide` (from 0): another slide's error goes */
  slideShown(slide: number): void {
    if (this.error && this.error.slide !== slide) this.error = null
  }

  /** what the banner says now; null when it is hidden */
  get says(): BannerSays | null {
    if (this.error && (this.errorNewer || !this.message)) {
      return { text: slideErrorText(this.error.slide, this.error.text), kind: 'error' }
    }
    return this.message
  }
}
