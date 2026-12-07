// A course script that leaves things behind after its slide is left, as script code can by mistake
// (docs/course-scripts.md, "What a script leaves"). Its start() starts an interval that counts, a
// frame loop of its own, a listener on the window and one set as the window's property, and puts a
// note in the page's body; its reveal(), at the first reveal step it is given after each start,
// adds a listener on the document; its stop(), which the engine calls each time its slide is left,
// fades the note in a timeout that sets itself again, and stops none of them.
// scripts/check-left-behind.mjs builds the lecture left-by-script with it and requires lysark check
// to name each as the script's, and nothing as the scene's.
import type { Script } from 'lysark/api'

/** what a slide wrote, as the build checked it against beacon.yaml */
interface BeaconSettings {
  name: 'beacon'
}

let flashes = 0
let note: HTMLElement | null = null
let listening = false

const beacon: Script<BeaconSettings> = {
  start() {
    listening = false
    setInterval(() => {
      flashes++
    }, 100)
    const blink = (now: number) => {
      if (note) note.style.opacity = String(0.8 + 0.2 * Math.sin(now / 300))
      requestAnimationFrame(blink)
    }
    requestAnimationFrame(blink)
    window.addEventListener('keydown', () => {
      flashes = 0
    })
    window.onresize = () => {
      flashes = 0
    }
    note = document.body.appendChild(document.createElement('div'))
    note.className = 'beacon-note'
  },
  reveal() {
    if (listening) return
    listening = true
    document.addEventListener('visibilitychange', () => {
      flashes = 0
    })
  },
  stop() {
    const fading = note
    let opacity = 1
    const fade = () => {
      opacity *= 0.9
      if (fading) fading.style.opacity = String(opacity)
      setTimeout(fade, 50)
    }
    setTimeout(fade, 50)
  },
}

export default beacon
