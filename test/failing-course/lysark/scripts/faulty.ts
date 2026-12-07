// A course script that fails where its slide says (docs/course-scripts.md, "A script that
// fails"): `fails: start` throws as its slide is entered, `fails: reveal` at a reveal step,
// `fails: frame` in each frame, `fails: stop` as its slide is left. scripts/check-failed-script.mjs
// builds the lectures failed-script and failed-script-last with it and requires the deck to go on
// past each, lysark check to fail it, and lysark pdf to stop on the first, naming the script's
// slide.
import type { Script } from 'lysark/api'

/** what a slide wrote, as the build checked it against faulty.yaml */
interface FaultySettings {
  name: 'faulty'
  fails: string
}

let fails: string | null = null

const fail = (when: string) => {
  if (fails === when) throw new Error(`told to fail ${when}`)
}

const faulty: Script<FaultySettings> = {
  start({ settings }) {
    fails = settings.fails
    fail('start')
  },
  reveal() {
    fail('reveal')
  },
  frame() {
    fail('frame')
  },
  stop() {
    fail('stop')
    fails = null
  },
}

export default faulty
