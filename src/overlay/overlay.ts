import { FrameErrors, messageOf, reportUncaught } from '../engine/frame-loop'
import type { CompiledSlide, WidgetSpec } from '../engine/slide-types'

/** a live overlay widget: its DOM element plus optional per-frame + teardown */
export interface WidgetHandle {
  el: HTMLElement
  /**
   * advance the widget one frame (t in seconds, from no promised origin) — plots sample here. In
   * the print theme only while the slide's motion steps, t the PDF's own clock (docs/pdf-clock.md)
   */
  onFrame?(t: number): void
  /** free resources on slide swap (uPlot instances, listeners) */
  dispose?(): void
}

export interface OverlayContext {
  /** returns a live widget handle for a spec, or null if it can't bind */
  createWidget(spec: WidgetSpec): WidgetHandle | null
}

const FADE_MS = 160

/**
 * a widget's error, named by its type and when it came, the error itself its
 * cause, with the slide the widget is on: the editor panel's banner says it
 * only while that slide is shown, so a widget put away as the next slide comes
 * in isn't said under the next one's number (src/editor/runtime.ts)
 */
export class WidgetError extends Error {
  constructor(
    readonly slide: CompiledSlide,
    type: string,
    when: string,
    cause: unknown,
  ) {
    super(`the widget '${type}' failed ${when}: ${messageOf(cause)}`, { cause })
  }
}

/**
 * Screen-mode overlay renderer (spec §4.2): swaps slide content with fades,
 * reveals fragments in place, and drives live widgets (plots) per frame.
 * Anchored-mode elements live in a separate AnchorLayer (projected per frame).
 */
/** what gives a slide's video and audio their files, and pauses them (src/overlay/media.ts) */
export interface SlideMedia {
  attach(content: HTMLElement): void
  detach(content: HTMLElement): void
  /** a reveal step was shown or hidden: what is in a hidden one stops */
  revealed(content: HTMLElement): void
}

export class Overlay {
  private readonly host: HTMLElement
  private readonly media: SlideMedia | undefined
  private content: HTMLElement | null = null
  private live: { type: string; handle: WidgetHandle }[] = []
  /** the slide the live widgets are on */
  private liveSlide: CompiledSlide | null = null
  private pendingSwap: number | null = null
  /** latest requested fragment count — read at swap time, not captured, so
      reveals issued during the fade window aren't lost (rapid keypresses) */
  private desiredChunks = 1
  private firstFailure: WidgetError | null = null

  constructor(host: HTMLElement, media?: SlideMedia) {
    this.host = host
    this.media = media
  }

  /**
   * The first widget error the deck has had, as it was built, in a frame or as it was put away, or
   * null. It doesn't stop the deck (docs/course-widgets.md, "A widget that fails"); the PDF export
   * stops on it, naming the widget's slide, as its page would be made without the widget, or with
   * it stopped, and one put away may leave what it didn't stop running (scripts/export-pdf.mjs)
   */
  get failure(): WidgetError | null {
    return this.firstFailure
  }

  /** a widget failed: the error, kept if it is the deck's first */
  private noted(error: WidgetError): WidgetError {
    this.firstFailure ??= error
    return error
  }

  /**
   * whether a slide's content waits to take the place of the one before as it fades: the PDF
   * export's clock lets the slide's motion step once it is in (src/engine/print-clock.ts)
   */
  get swapping(): boolean {
    return this.pendingSwap !== null
  }

  /** full slide swap with a fade; visibleChunks counts fragments shown (≥1) */
  show(slide: CompiledSlide, visibleChunks: number, ctx: OverlayContext): void {
    this.desiredChunks = visibleChunks
    if (this.pendingSwap !== null) window.clearTimeout(this.pendingSwap)
    const swap = () => {
      this.pendingSwap = null
      this.disposeLive()
      if (this.content) this.media?.detach(this.content)
      this.content?.remove()
      const built = this.build(slide, this.desiredChunks, ctx)
      this.content = built.el
      this.live = built.live
      this.liveSlide = slide
      this.host.appendChild(this.content)
      // double rAF so the fade-in transition actually runs after insert
      requestAnimationFrame(() =>
        requestAnimationFrame(() => this.content?.classList.add('shown')),
      )
    }
    if (this.content) {
      this.content.classList.remove('shown')
      // what plays stops as the slide fades, not after, and so do its widgets (tick)
      this.media?.detach(this.content)
      this.pendingSwap = window.setTimeout(swap, FADE_MS)
    } else {
      swap()
    }
  }

  /**
   * advance live widgets (plots) — called once per frame by the run loop. Not
   * while a slide fades out: its widgets stop as it starts to, as its video
   * does, and the next slide's tick once its text is in. The slide engine
   * shows a slide right after entering it, so from then on the frames do
   * nothing of the slide before, and an error its widgets throw isn't said
   * again under the next slide (src/main.ts, src/engine/frame-loop.ts)
   */
  tick(t: number): void {
    if (this.pendingSwap !== null) return
    // each widget ticks though one before it threw (a course's own, docs/course-widgets.md); their
    // errors then go on to the frame loop, which says each once on the slide
    const failed: WidgetError[] = []
    for (const { type, handle } of this.live) {
      try {
        handle.onFrame?.(t)
      } catch (error) {
        failed.push(this.noted(new WidgetError(this.liveSlide!, type, 'in a frame', error)))
      }
    }
    if (failed.length === 1) throw failed[0]
    if (failed.length > 1) throw new FrameErrors(failed)
  }

  /** fragment step within the current slide — no swap, just reveal/hide */
  setVisibleChunks(visibleChunks: number): void {
    this.desiredChunks = visibleChunks
    // mid-fade: the pending swap reads desiredChunks when it builds
    if (!this.content || this.pendingSwap !== null) return
    this.content.querySelectorAll<HTMLElement>('.fragment').forEach((el) => {
      // each fragment element names its reveal step (chunk 0 is never a fragment)
      el.classList.toggle('visible', Number(el.dataset.step) < visibleChunks)
    })
    this.media?.revealed(this.content)
  }

  private disposeLive(): void {
    // each widget is put away though one before it threw, and the next slide is shown: the error
    // is said as an uncaught one is (in the console, to the editor panel, and lysark check fails on it)
    for (const { type, handle } of this.live) {
      try {
        handle.dispose?.()
      } catch (error) {
        reportUncaught(this.noted(new WidgetError(this.liveSlide!, type, 'as it was put away', error)))
      }
    }
    this.live = []
    this.liveSlide = null
  }

  private build(
    slide: CompiledSlide,
    visibleChunks: number,
    ctx: OverlayContext,
  ): { el: HTMLElement; live: { type: string; handle: WidgetHandle }[] } {
    const content = document.createElement('div')
    content.className = `slide-content layout-${slide.layout}`

    // a chunk of reveal step i: steps after the first fade in (setVisibleChunks)
    const step = (el: HTMLElement, i: number) => {
      if (i === 0) return
      el.classList.add('fragment')
      el.dataset.step = String(i)
      if (i < visibleChunks) el.classList.add('visible')
    }
    if (slide.columns) {
      // columns (docs/layouts.md): each step's pieces go to the column they name;
      // column 0, the text before the first <!-- column --> line, spans the slide
      content.classList.add('has-columns')
      const span = document.createElement('div')
      span.className = 'slide-span'
      const grid = document.createElement('div')
      grid.className = 'slide-columns'
      grid.style.setProperty('--columns', String(slide.columns))
      const columns = Array.from({ length: slide.columns }, () => grid.appendChild(document.createElement('div')))
      for (const column of columns) column.className = 'slide-column'
      slide.fragments.forEach((html, i) => {
        const holder = document.createElement('div')
        holder.innerHTML = html
        for (const piece of [...holder.children] as HTMLElement[]) {
          step(piece, i)
          const n = Number(piece.dataset.column)
          ;(n >= 1 && n <= columns.length ? columns[n - 1] : span).appendChild(piece)
        }
      })
      content.append(span, grid)
    } else {
      slide.fragments.forEach((html, i) => {
        const chunk = document.createElement('div')
        chunk.innerHTML = html
        step(chunk, i)
        content.appendChild(chunk)
      })
    }

    // a link to a web page opens in a new tab, which also works from the
    // downloaded lecture file (docs/links.md); a link to a slide (#3) stays
    for (const a of content.querySelectorAll<HTMLAnchorElement>('a[href^="http://"], a[href^="https://"]')) {
      a.target = '_blank'
      a.rel = 'noopener'
    }

    const live: { type: string; handle: WidgetHandle }[] = []
    if (slide.widgets.length > 0) {
      const widgetBox = document.createElement('div')
      widgetBox.className = 'slide-widgets'
      for (const spec of slide.widgets) {
        // a widget whose builder throws, or gives what isn't a widget, is left out, and the slide and
        // its other widgets are shown; the error is said as an uncaught one is (a course's own
        // widget, docs/course-widgets.md, whose builder no type check may have looked at)
        let handle: WidgetHandle | null
        try {
          handle = ctx.createWidget(spec)
          if (handle !== null && (typeof handle !== 'object' || typeof handle.el !== 'object' || handle.el === null)) {
            throw new TypeError(`its builder gave ${handle === undefined ? 'nothing' : 'no element'}: a builder gives { el }, or null`)
          }
          if (handle) widgetBox.appendChild(handle.el)
        } catch (error) {
          reportUncaught(this.noted(new WidgetError(slide, spec.type, 'as it was built', error)))
          continue
        }
        if (!handle) continue
        if (handle.onFrame || handle.dispose) live.push({ type: spec.type, handle })
      }
      content.appendChild(widgetBox)
    }
    this.media?.attach(content)
    return { el: content, live }
  }
}
