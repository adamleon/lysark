// A course widget that puts away what it starts (docs/course-widgets.md, "What a widget leaves"):
// a clock that counts seconds in an interval, turns its hand in a frame loop of its own, stops
// counting while a key is held, and puts a tip in the page's body. Its dispose(), which the engine
// calls each time its slide goes, stops and takes away each; its slide builds it again the next
// time it is shown. scripts/check-left-behind.mjs builds two lectures with it: lysark check passes
// left-nothing, and in left-on-page, whose scene leaves what it starts, gives the widget no line of
// its own (its verdict, the scenes' line, ends saying a widget may have left it).
import type { WidgetBuilder } from 'lysark/api'

/** what a slide wrote, as the build checked it against clock.yaml */
interface ClockSpec {
  type: 'clock'
  label?: string
}

const buildClock: WidgetBuilder<ClockSpec> = (spec) => {
  const el = document.createElement('div')
  el.className = 'clock'
  let seconds = 0
  let held = false
  const show = () => {
    el.textContent = `${spec.label ?? 'seconds'}: ${seconds}`
  }
  show()
  const counting = setInterval(() => {
    if (!held) seconds++
    show()
  }, 1000)
  let frame = 0
  const turn = (now: number) => {
    el.style.setProperty('--clock-hand', `${((now / 1000) * 6) % 360}deg`)
    frame = requestAnimationFrame(turn)
  }
  frame = requestAnimationFrame(turn)
  const hold = (e: KeyboardEvent) => {
    held = e.type === 'keydown'
  }
  window.addEventListener('keydown', hold)
  window.addEventListener('keyup', hold)
  const tip = document.body.appendChild(document.createElement('div'))
  tip.className = 'clock-tip'

  return {
    el,
    dispose() {
      clearInterval(counting)
      cancelAnimationFrame(frame)
      window.removeEventListener('keydown', hold)
      window.removeEventListener('keyup', hold)
      tip.remove()
    },
  }
}

export default buildClock
