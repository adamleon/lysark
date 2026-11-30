/**
 * The course's logo in the lower right corner of every slide (lysark/logo.svg,
 * docs/course-files.md), with the slide counter moved to its left. The image
 * address comes from the build (vite-plugin-course.ts): a data: address in the
 * lecture file and the editor runtime, so the logo shows offline and in the
 * panel, whose page takes images only as data:.
 *
 * The counter is placed by its right edge; the logo's width is set as
 * `--course-logo-space` on the overlay whenever the logo is shown, and the
 * counter's rule (src/styles.css) keeps that much room. On a small stage the
 * stylesheet hides the logo and puts the counter back; without a logo the
 * counter is where it has always been.
 */
export function createCourseLogo(host: HTMLElement, src: string): HTMLImageElement {
  const img = document.createElement('img')
  img.className = 'course-logo'
  img.alt = ''
  img.setAttribute('aria-hidden', 'true')
  img.draggable = false
  // the layout width, not the shown one (the editor panel's 16:9 stage is
  // scaled), measured again whenever it changes: when the image has loaded, and
  // when the stage grows past the size where the logo is hidden
  const makeRoom = (): void => {
    if (img.offsetWidth > 0) host.style.setProperty('--course-logo-space', `${img.offsetWidth + 10}px`)
  }
  img.addEventListener('load', makeRoom)
  new ResizeObserver(makeRoom).observe(img)
  img.src = src
  host.appendChild(img)
  return img
}
