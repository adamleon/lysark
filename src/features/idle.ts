import { channelNamed } from '../engine/channel-binding'
import type { Feature } from '../engine/features'
import type { PidChannel } from '../engine/motion-system'
import type { CompiledSlide } from '../engine/slide-types'

/**
 * `idle:`, a feature (src/engine/features.ts, docs/features.md): while a slide
 * with an `idle:` block shows, each channel it names sweeps its setpoint
 * sinusoidally, `center + amp·sin(2π·freq·t + phase)`, around `center`, or
 * without one around the setpoint the slide's joints gave it (§11). Leaving the
 * slide stops the sweep where it is: the next slide's joints take over, and a
 * joint they don't set stays where idle left it (a proposal in handover.md).
 * Its channels move all the time, so the motion never settles while it runs:
 * labels show once the camera has arrived instead.
 */
export function createIdle(): Feature {
  let specs: CompiledSlide['idle'] | null = null
  let channels: Record<string, PidChannel> | null = null
  const base = new Map<string, number>()
  let t0 = 0

  return {
    name: 'idle',
    start: ({ slide, scene, now }) => {
      if (!slide.idle || !scene) return
      specs = slide.idle
      channels = scene.channels
      for (const name of Object.keys(slide.idle)) {
        const ch = channelNamed(scene.channels, name)
        if (!ch) {
          console.warn(`idle: unknown channel '${name}'`)
          continue
        }
        // center defaults to the setpoint the slide's joints just gave it
        base.set(name, ch.setpoint)
      }
      t0 = now
    },
    stop: () => {
      base.clear()
      specs = null
      channels = null
    },
    // before the motion is stepped, so the integrator reads this frame's setpoints
    frame: (now) => {
      if (!specs || !channels) return
      const t = (now - t0) / 1000
      for (const [name, osc] of Object.entries(specs)) {
        const ch = channelNamed(channels, name)
        if (!ch) continue
        const center = osc.center ?? base.get(name) ?? 0
        ch.setpoint = center + osc.amp * Math.sin(2 * Math.PI * osc.freq * t + osc.phase)
      }
    },
    moving: () => specs !== null,
  }
}
