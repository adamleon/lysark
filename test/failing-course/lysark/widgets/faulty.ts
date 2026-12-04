// A course widget that fails where its slide says (docs/course-widgets.md, "A widget that
// fails"): `fails: built` throws in its builder, `fails: frame` in each frame, `fails: away` in
// its dispose(), which the engine calls as its slide goes. scripts/check-failed-widget.mjs builds
// the lecture failed-widget with it and requires the deck to go on past each, and lysark pdf to
// stop on the first, naming the widget's slide.
import type { WidgetBuilder } from 'lysark/api'

/** what a slide wrote, as the build checked it against faulty.yaml */
interface FaultySpec {
  type: 'faulty'
  fails: string
}

const buildFaulty: WidgetBuilder<FaultySpec> = (spec) => {
  const fail = (when: string) => {
    if (spec.fails === when) throw new Error(`told to fail ${when}`)
  }
  fail('built')
  const el = document.createElement('div')
  el.className = 'faulty'
  el.textContent = `fails ${spec.fails}`
  return {
    el,
    onFrame() {
      fail('frame')
    },
    dispose() {
      fail('away')
    },
  }
}

export default buildFaulty
