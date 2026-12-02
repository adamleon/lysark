import uPlot from 'uplot'
import { channelNamed, parseBinding, readField } from '../../engine/channel-binding'
import type { PlotWidgetSpec } from '../../engine/slide-types'
import { themeColor, themeFont } from '../../theme'
import type { WidgetHandle } from '../overlay'
import type { WidgetContext } from '../widgets'

export interface PlotOptions {
  label: string
  /** fixed y-axis range; auto-scales when omitted */
  range?: [number, number]
  /** seconds of history kept in the scrolling window */
  window: number
  /** live value source, sampled once per frame */
  sample: () => number
}

export interface PlotHandle {
  el: HTMLElement
  /** push one sample at time t (seconds) and redraw */
  onFrame(t: number): void
  dispose(): void
}

const PLOT_HEIGHT = 160

/**
 * Live channel plot (spec §8, §12): uPlot renders to its OWN 2D canvas in the
 * DOM overlay — never inside the WebGL scene. A ring buffer holds the last
 * `window` seconds; the x-scale follows the newest sample so the trace scrolls.
 */
export function createPlot(opts: PlotOptions): PlotHandle {
  // colours come from the theme tokens (src/theme.ts), read when the plot is made
  const AXIS = themeColor('--plot-axis')
  const GRID = themeColor('--plot-grid')
  const ACCENT = themeColor('--accent')
  const el = document.createElement('div')
  el.className = 'slide-plot'

  let plot: uPlot | null = null
  const xs: number[] = []
  const ys: number[] = []

  const init = (): void => {
    const width = el.clientWidth
    if (width === 0) return // not laid out yet — wait for a frame with a real size
    plot = new uPlot(
      {
        width,
        height: PLOT_HEIGHT,
        title: opts.label,
        cursor: { show: false },
        legend: { show: false },
        scales: {
          x: { time: false, range: (_u, _min, max) => [max - opts.window, max] },
          y: opts.range ? { range: [opts.range[0], opts.range[1]] } : {},
        },
        axes: [
          { stroke: AXIS, grid: { stroke: GRID, width: 1 }, ticks: { stroke: GRID }, size: 28, font: themeFont(11) },
          { stroke: AXIS, grid: { stroke: GRID, width: 1 }, ticks: { stroke: GRID }, size: 34, font: themeFont(11) },
        ],
        series: [{}, { stroke: ACCENT, width: 2, points: { show: false } }],
      },
      [xs, ys],
      el,
    )
  }

  return {
    el,
    onFrame(t) {
      if (!plot) {
        init()
        if (!plot) return
      }
      xs.push(t)
      ys.push(opts.sample())
      // drop samples that have scrolled off the window (keep a small margin)
      const cutoff = t - opts.window * 1.15
      while (xs.length > 2 && xs[0] < cutoff) {
        xs.shift()
        ys.shift()
      }
      plot.setData([xs, ys])
    },
    dispose() {
      plot?.destroy()
      plot = null
    },
  }
}

/**
 * The `plot` widget's builder (src/overlay/widgets.ts): a live plot of a
 * channel of the active scene, or of its setpoint or error (`joint2.error`),
 * over the last `window` seconds. plot.yaml, beside this, describes what a
 * slide writes; a lecture's file has this only if a slide has a plot
 * (vite-plugin-lecture.ts).
 */
export default function buildPlot(spec: PlotWidgetSpec, ctx: WidgetContext): WidgetHandle | null {
  const binding = ctx.scene()
  if (!binding) {
    console.warn(`widget bind: no active scene for '${spec.bind}'`)
    return null
  }
  const { channel, field } = parseBinding(spec.bind)
  const ch = channelNamed(binding.channels, channel)
  if (!ch) {
    console.warn(`plot bind: unknown channel '${channel}'`)
    return null
  }
  return createPlot({
    label: spec.label ?? spec.bind,
    range: spec.range,
    window: spec.window ?? 6,
    sample: () => readField(ch, field),
  })
}
