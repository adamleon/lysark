import type { CompiledSlide, WidgetSpec } from '../engine/slide-types'

/** a live overlay widget: its DOM element plus optional per-frame + teardown */
export interface WidgetHandle {
  el: HTMLElement
  /** advance the widget one frame (t in seconds) — plots sample here */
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
  private live: WidgetHandle[] = []
  private pendingSwap: number | null = null
  /** latest requested fragment count — read at swap time, not captured, so
      reveals issued during the fade window aren't lost (rapid keypresses) */
  private desiredChunks = 1

  constructor(host: HTMLElement, media?: SlideMedia) {
    this.host = host
    this.media = media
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
    for (const w of this.live) w.onFrame?.(t)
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
    for (const w of this.live) w.dispose?.()
    this.live = []
  }

  private build(
    slide: CompiledSlide,
    visibleChunks: number,
    ctx: OverlayContext,
  ): { el: HTMLElement; live: WidgetHandle[] } {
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

    const live: WidgetHandle[] = []
    if (slide.widgets.length > 0) {
      const widgetBox = document.createElement('div')
      widgetBox.className = 'slide-widgets'
      for (const spec of slide.widgets) {
        const handle = ctx.createWidget(spec)
        if (!handle) continue
        widgetBox.appendChild(handle.el)
        if (handle.onFrame || handle.dispose) live.push(handle)
      }
      content.appendChild(widgetBox)
    }
    this.media?.attach(content)
    return { el: content, live }
  }
}
