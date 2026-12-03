import { channelNamed } from '../engine/channel-binding'
import type { Feature } from '../engine/features'
import type { PidChannel } from '../engine/motion-system'
import type { IdleOsc } from '../engine/slide-types'

/**
 * `idle:`, a feature (src/engine/features.ts, docs/features.md): while a slide
 * with an `idle:` block shows, each channel it names sweeps its setpoint
 * sinusoidally, `center + amp·sin(2π·freq·t + phase)`, around `center`, or
 * without one around the setpoint the slide's joints gave it (§11). Its channels
 * move all the time, so the motion never settles while it runs: labels show
 * once the camera has arrived instead.
 *
 * Leaving the slide needs nothing put back: the next slide sets every joint of
 * its scene (every joint has a default, src/engine/scene-manager.ts), so where
 * a joint goes next doesn't depend on how long the slide showed, and the slide
 * sweeps around its own pose when it is shown again (§4.3: navigation is
 * reversible).
 *
 * In the PDF (`printing`, the print theme: src/main.ts) it doesn't sweep: each
 * channel it names is held where its sweep is centred, at `center`, or without
 * one where the slide's joints put it, and it isn't moving, so the motion
 * settles there and the export photographs that pose. A sweep would be
 * photographed wherever it happened to be after the export's wait, and the page
 * would change from one export to the next.
 */
export function createIdle({ printing = false }: { printing?: boolean } = {}): Feature {
  /** the channels this slide sweeps, each with the setpoint it started from */
  let swept: Array<{ ch: PidChannel; osc: IdleOsc; from: number }> = []
  let t0 = 0

  return {
    name: 'idle',
    start: ({ slide, scene, now }) => {
      if (!scene || !slide.idle) return
      for (const [name, osc] of Object.entries(slide.idle)) {
        const ch = channelNamed(scene.channels, name)
        if (!ch) {
          console.warn(`idle: unknown channel '${name}'`)
          continue
        }
        // center defaults to the setpoint the slide's joints just gave it; the PDF holds it there
        if (printing) ch.setpoint = osc.center ?? ch.setpoint
        else swept.push({ ch, osc, from: ch.setpoint })
      }
      t0 = now
    },
    stop: () => {
      swept = []
    },
    // before the motion is stepped, so the integrator reads this frame's setpoints
    frame: (now) => {
      const t = (now - t0) / 1000
      for (const { ch, osc, from } of swept) {
        ch.setpoint = (osc.center ?? from) + osc.amp * Math.sin(2 * Math.PI * osc.freq * t + osc.phase)
      }
    },
    moving: () => swept.length > 0,
  }
}
