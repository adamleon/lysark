import { channelNamed } from '../../engine/channel-binding'
import type { SliderWidgetSpec } from '../../engine/slide-types'
import type { WidgetHandle } from '../overlay'
import type { WidgetContext } from '../widgets'

export interface SliderOptions {
  label: string
  min: number
  max: number
  step?: number
  value: number
  format?: (v: number) => string
  onInput: (v: number) => void
}

export interface Slider {
  el: HTMLElement
  set(v: number): void
}

export function createSlider(opts: SliderOptions): Slider {
  const el = document.createElement('div')
  el.className = 'widget-slider'
  el.dataset.label = opts.label

  const label = document.createElement('label')
  label.textContent = opts.label

  const out = document.createElement('output')
  const fmt = opts.format ?? ((v: number) => v.toFixed(2))
  out.textContent = fmt(opts.value)

  const input = document.createElement('input')
  input.type = 'range'
  input.min = String(opts.min)
  input.max = String(opts.max)
  input.step = String(opts.step ?? 0.001)
  input.value = String(opts.value)
  input.addEventListener('input', () => {
    const v = Number(input.value)
    out.textContent = fmt(v)
    opts.onInput(v)
  })

  el.append(label, out, input)
  return {
    el,
    set(v) {
      input.value = String(v)
      out.textContent = fmt(v)
    },
  }
}

/**
 * The `slider` widget's builder (src/overlay/widgets.ts): a slider on a channel
 * of the active scene, which sets its setpoint. Its `pid:` gains are set by the
 * slide engine as the slide is entered, with the slide's joints.
 */
export function buildSlider(spec: SliderWidgetSpec, ctx: WidgetContext): WidgetHandle | null {
  const binding = ctx.scene()
  if (!binding) {
    console.warn(`widget bind: no active scene for '${spec.bind}'`)
    return null
  }
  const channel = channelNamed(binding.channels, spec.bind)
  if (!channel) {
    console.warn(`widget bind: unknown channel '${spec.bind}'`)
    return null
  }
  const limits = spec.range ?? [channel.min, channel.max]
  let shown = channel.setpoint
  const slider = createSlider({
    label: spec.label ?? spec.bind,
    min: limits[0],
    max: limits[1],
    value: shown,
    format: (v) => `${v.toFixed(2)} rad`,
    onInput: (v) => {
      shown = v
      channel.setpoint = v
      ctx.wake()
    },
  })
  return {
    el: slider.el,
    // the slider follows its joint when something else moves it (the debug
    // panel, the editor's joint sliders), so grabbing it never jumps
    onFrame: () => {
      if (channel.setpoint === shown) return
      shown = channel.setpoint
      slider.set(shown)
    },
  }
}
