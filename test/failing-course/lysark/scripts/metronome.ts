// A course script that puts away what it starts (docs/course-scripts.md, "What a script leaves"):
// a metronome that beats in an interval, swings its mark in a frame loop of its own, stops beating
// while a key is held, and puts its mark in the page's body. Its stop(), which the engine calls each
// time its slide is left, stops and takes away each; the slide starts it again the next time it is
// entered. scripts/check-left-behind.mjs builds two lectures with it: lysark check passes
// left-nothing, and in left-on-page, whose scene leaves what it starts, gives the script no line of
// its own (its verdict, the scenes' line, ends saying a widget or a script may have left it).
import type { Script } from 'lysark/api'

/** what a slide wrote, as the build checked it against metronome.yaml */
interface MetronomeSettings {
  name: 'metronome'
}

let beats = 0
let held = false
let beating: ReturnType<typeof setInterval> | undefined
let frame = 0
let mark: HTMLElement | null = null

const hold = (e: KeyboardEvent) => {
  held = e.type === 'keydown'
}

const metronome: Script<MetronomeSettings> = {
  start() {
    beating = setInterval(() => {
      if (!held) beats++
    }, 500)
    const swing = (now: number) => {
      mark?.style.setProperty('--metronome-swing', `${30 * Math.sin(now / 250)}deg`)
      frame = requestAnimationFrame(swing)
    }
    frame = requestAnimationFrame(swing)
    window.addEventListener('keydown', hold)
    window.addEventListener('keyup', hold)
    mark = document.body.appendChild(document.createElement('div'))
    mark.className = 'metronome-mark'
  },
  reveal(step) {
    if (mark) mark.textContent = `${beats} beats, step ${step}`
  },
  stop() {
    clearInterval(beating)
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', hold)
    window.removeEventListener('keyup', hold)
    mark?.remove()
    mark = null
  },
}

export default metronome
