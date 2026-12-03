import { channelNamed } from '../engine/channel-binding'
import type { Feature } from '../engine/features'
import type { PidChannel } from '../engine/motion-system'
import type { SceneInstance } from '../engine/scene-types'
import { slideJoints } from '../engine/slide-engine'
import type { CompiledSlide, IdleOsc } from '../engine/slide-types'

/**
 * `idle:`, a feature (src/engine/features.ts, docs/features.md): while a slide
 * with an `idle:` block shows, each channel it names sweeps its setpoint
 * sinusoidally, `center + amp·sin(2π·freq·t + phase)`, around `center`, or
 * without one around the setpoint the slide's joints gave it (§11). Its channels
 * move all the time, so the motion never settles while it runs: labels show
 * once the camera has arrived instead.
 *
 * Leaving the slide puts back the setpoints the sweep started from, so where a
 * joint goes next doesn't depend on how long the slide showed, and the slide
 * sweeps around its own pose when it is shown again (§4.3: navigation is
 * reversible). They go back at the next slide's start, not at stop: the slide
 * engine sets the next slide's joints before the features stop, so stop can't
 * tell a joint that slide set from one the sweep left, and start can (a joint
 * the slide sets keeps its target). Across a scene boundary the scene was put
 * away before the features stop, its state saved with the sweep's last
 * setpoints, and restoring it brings those back: its channels get theirs at the
 * start of the first slide in that scene again.
 */
export function createIdle(): Feature {
  /** the channels this slide sweeps, each with the setpoint it started from */
  let swept: Array<{ ch: PidChannel; osc: IdleOsc; from: number }> = []
  /** the setpoints owed to the channels of the slides left, until a slide in their scene starts */
  const owed = new Map<PidChannel, number>()
  let t0 = 0

  /** the scene's channels that are owed a setpoint get it, but those the slide sets */
  function putBack(slide: CompiledSlide, scene: SceneInstance): void {
    if (owed.size === 0) return
    const set = new Set(Object.keys(slideJoints(slide, scene)).map((name) => channelNamed(scene.channels, name)))
    for (const ch of Object.values(scene.channels)) {
      const setpoint = owed.get(ch)
      if (setpoint === undefined) continue
      if (!set.has(ch)) ch.setpoint = setpoint
      owed.delete(ch)
    }
  }

  return {
    name: 'idle',
    start: ({ slide, scene, now }) => {
      if (!scene) return
      // first: an idle slide shown again sweeps around its own pose, not around the last sweep's end
      putBack(slide, scene)
      if (!slide.idle) return
      for (const [name, osc] of Object.entries(slide.idle)) {
        const ch = channelNamed(scene.channels, name)
        if (!ch) {
          console.warn(`idle: unknown channel '${name}'`)
          continue
        }
        // center defaults to the setpoint the slide's joints just gave it
        swept.push({ ch, osc, from: ch.setpoint })
      }
      t0 = now
    },
    stop: () => {
      for (const { ch, from } of swept) owed.set(ch, from)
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
