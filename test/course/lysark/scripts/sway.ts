// The test course's own script (docs/course-scripts.md): the cart rests where the slides before put
// it, and from the slide's second reveal step on sways around that place, as far as `amplitude`,
// once in each `period`. In the PDF it holds one still state: the cart at the end of its sway. It is
// written as a course writes one, against lysark/api alone, and engine CI builds it in the test
// course with the engine installed as a course installs it, and checks each step on screen and the
// still state in the PDF (scripts/check-test-course.mjs). sway.yaml beside it says the joint it
// drives, x, and the settings a slide may give it.
import { channelNamed, type PidChannel, type Script } from 'lysark/api'

/** what a slide wrote, as the build checked it against sway.yaml, the defaults filled in */
interface SwaySettings {
  name: 'sway'
  amplitude: number
  period: number
}

/** the cart's channel, where the slides before put it, and when the sway began (ms), while the slide shows */
let swaying: { x: PidChannel; centre: number; amplitude: number; period: number; since: number | null } | null = null

const sway: Script<SwaySettings> = {
  start({ scene, settings, step, printing, now }) {
    const x = channelNamed(scene.channels, 'x')
    if (!x) throw new Error("the scene has no joint 'x'")
    swaying = { x, centre: x.setpoint, amplitude: settings.amplitude, period: settings.period, since: step >= 1 ? now : null }
    // the PDF's page shows every step: the cart still, at the end of its sway
    if (printing) {
      x.setpoint = swaying.centre + swaying.amplitude
      swaying = null
    }
  },
  reveal(step, now) {
    if (!swaying) return
    // the second step starts the sway; back on the first, the cart rests where it began
    swaying.since = step >= 1 ? (swaying.since ?? now) : null
    if (swaying.since === null) swaying.x.setpoint = swaying.centre
  },
  frame(now) {
    if (!swaying || swaying.since === null) return
    const { x, centre, amplitude, period, since } = swaying
    x.setpoint = centre + amplitude * Math.sin((2 * Math.PI * (now - since)) / 1000 / period)
  },
  stop() {
    swaying = null
  },
}

export default sway
