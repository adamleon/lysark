import { inLanguage } from '../course/language.js'

/** the note's words, in the course's language (lysark/course.yaml) */
const words = () =>
  inLanguage({
    en: "The 3D scene couldn't be shown",
    nb: '3D-scenen kunne ikke vises',
  })

/**
 * The note on a slide whose scene couldn't be put in place
 * (src/engine/scene-manager.ts): the deck shows the slide's text without its
 * scene, and this says so in the stage's lower left corner, with why (the
 * error, which names the scene), as text on the page, never in the 3D view.
 * It goes with the slide.
 */
export function createSceneNote(host: HTMLElement): { show(error: Error): void; hide(): void } {
  const el = document.createElement('div')
  el.className = 'scene-note'
  el.setAttribute('role', 'status')
  const title = document.createElement('strong')
  const why = document.createElement('span')
  el.append(title, why)
  host.appendChild(el)
  return {
    show(error) {
      title.textContent = words()
      why.textContent = error.message
      el.classList.add('shown')
    },
    hide() {
      el.classList.remove('shown')
    },
  }
}
