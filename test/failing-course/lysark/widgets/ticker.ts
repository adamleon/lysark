// A course widget that leaves things behind after its slide goes, as widget code can by mistake
// (docs/course-widgets.md, "What a widget leaves"). Its builder starts an interval that counts and
// asks the engine for frames to show the count (wake()), a frame loop of its own, a listener on
// the window and one set as the window's property, and puts a tip in the page's body; its onFrame,
// in its first frame, adds a listener on the document; its dispose(), which the engine calls each
// time its slide goes, fades the tip in a timeout that sets itself again, and stops none of them.
// scripts/check-left-behind.mjs builds the lecture left-by-widget with it and requires lysark
// check to name each as the widget's, and nothing as the scene's.
import type { WidgetBuilder } from 'lysark/api'

/** what a slide wrote, as the build checked it against ticker.yaml */
interface TickerSpec {
  type: 'ticker'
  label?: string
}

const buildTicker: WidgetBuilder<TickerSpec> = (spec, ctx) => {
  const el = document.createElement('div')
  el.className = 'ticker'
  let ticks = 0
  const show = () => {
    el.textContent = `${spec.label ?? 'ticks'}: ${ticks}`
  }
  show()
  setInterval(() => {
    ticks++
    show()
    ctx.wake()
  }, 100)
  const pulse = (now: number) => {
    el.style.opacity = String(0.8 + 0.2 * Math.sin(now / 300))
    requestAnimationFrame(pulse)
  }
  requestAnimationFrame(pulse)
  window.addEventListener('keydown', () => {
    ticks = 0
  })
  window.onresize = () => show()
  const tip = document.body.appendChild(document.createElement('div'))
  tip.className = 'ticker-tip'
  let listening = false

  return {
    el,
    // once it is drawn, it starts again when the page has been hidden
    onFrame() {
      if (listening) return
      listening = true
      document.addEventListener('visibilitychange', () => {
        ticks = 0
      })
    },
    dispose() {
      let opacity = 1
      const fade = () => {
        opacity *= 0.9
        tip.style.opacity = String(opacity)
        setTimeout(fade, 50)
      }
      setTimeout(fade, 50)
    },
  }
}

export default buildTicker
