// A course script that fails where its slide says (docs/course-scripts.md, "A script that
// fails"): `fails: start` throws as its slide is entered, `fails: reveal` at a reveal step,
// `fails: frame` in each frame, `fails: stop` as its slide is left, and `fails: stop-at-first` as
// its slide is left from its first reveal step only, as ← leaves it in class.
// scripts/check-failed-script.mjs builds the lectures failed-script, failed-script-last and
// failed-script-at-first with it and requires the deck to go on past each, lysark check to fail
// it, and lysark pdf to stop on the first, naming the script's slide.
import type { Script } from 'lysark/api'

/** what a slide wrote, as the build checked it against faulty.yaml */
interface FaultySettings {
  name: 'faulty'
  fails: string
}

let fails: string | null = null
/** the slide's reveal step, as it was started and since */
let at = 0

const fail = (when: string) => {
  if (fails === when) throw new Error(`told to fail ${when}`)
}

const faulty: Script<FaultySettings> = {
  start({ settings, step }) {
    fails = settings.fails
    at = step
    fail('start')
  },
  reveal(step) {
    at = step
    fail('reveal')
  },
  frame() {
    fail('frame')
  },
  stop() {
    fail('stop')
    if (at === 0) fail('stop-at-first')
    fails = null
  },
}

export default faulty
