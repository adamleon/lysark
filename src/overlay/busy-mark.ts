import dots from '../assets/brand/lysark-dots.svg?raw'

/** a scene that builds for less than this shows no indicator */
const SHOW_AFTER_MS = 300

/**
 * The scene-build indicator (docs/logo.md): the Lysark logo with its dashed
 * line marching, in the stage's lower right corner, while a scene builds for
 * longer than a moment (models, a large robot). It is an <img> of the SVG, so
 * the SVG's own styles stay inside it. It hides at once when the scene is
 * there, so the PDF export, which waits for that, never catches it.
 */
export function createBusyMark(host: HTMLElement): { update(busy: boolean, now: number): void } {
  const el = document.createElement('img')
  el.className = 'busy-mark'
  el.alt = ''
  el.src = `data:image/svg+xml,${encodeURIComponent(dots)}`
  host.appendChild(el)
  let since: number | null = null
  return {
    update(busy, now) {
      if (!busy) {
        since = null
        el.classList.remove('shown')
        return
      }
      since ??= now
      el.classList.toggle('shown', now - since >= SHOW_AFTER_MS)
    },
  }
}
