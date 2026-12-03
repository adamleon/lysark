import { compileLecture, IMAGE_TOKEN, MEDIA_ATTR, slideKeys, type MediaRef } from '../compiler/compile-slides'
import type { CompiledSlide } from '../engine/slide-types'
import { isMapping } from '../compiler/checks'
import { valueOf } from './slide-motion'

/**
 * Compile lecture text for the editor runtime: the normal compiler, with each
 * image filled from `images` (data URIs by src, read from the lecture folder
 * through VS Code; panel-images.ts), or shown as a placeholder naming its file
 * when the panel couldn't get it; the lecture's scene files as `sceneFiles`
 * (by path, docs/scene-files.md). Pure: the deck (deck-from-source.ts) and the
 * runtime's camera update (runtime.ts) both use it, with the same images.
 */
export function compileForEditor(
  text: string,
  images: Record<string, string> = {},
  sceneFiles: Record<string, string> = {},
): CompiledSlide[] {
  const { slides, images: refs, media } = compileLecture(text, sceneFiles)
  // the panel can't play video or audio (its page has no media-src): each is a
  // placeholder naming its file, which plays in the lecture file (docs/media.md)
  const placeholders = (html: string) => html.replace(MEDIA_ELEMENT, (_, kind: string, n: string) => mediaPlaceholder(media[Number(n)], kind))
  for (const slide of slides) {
    slide.fragments = slide.fragments.map(placeholders)
    for (const a of slide.anchored) {
      if (a.kind === 'label') a.html = placeholders(a.html)
      else a.symbolHtml = placeholders(a.symbolHtml)
    }
  }
  return JSON.parse(
    JSON.stringify(slides).replace(new RegExp(`${IMAGE_TOKEN}(\\d+)`, 'g'), (_, n: string) => {
      const src = refs[Number(n)].src
      return images[src] ?? imagePlaceholder(src)
    }),
  )
}

/** a <video> or <audio> as the compiler writes it, up to its end tag */
const MEDIA_ELEMENT = new RegExp(String.raw`<(video|audio)\b[^>]*\b${MEDIA_ATTR}="(\d+)"[^>]*>[\s\S]*?<\/\1>`, 'gi')

function mediaPlaceholder(ref: MediaRef | undefined, kind: string): string {
  const name = (ref?.src ?? '').replace(/[<>&"']/g, '')
  const what = kind.toLowerCase() === 'video' ? 'video' : 'audio'
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120">` +
    `<rect width="320" height="120" rx="8" fill="#8a8f98" fill-opacity="0.25" stroke="#8a8f98"/>` +
    `<text x="160" y="48" text-anchor="middle" font-family="system-ui" font-size="14" fill="#8a8f98">${what} not played in the preview</text>` +
    `<text x="160" y="70" text-anchor="middle" font-family="system-ui" font-size="12" fill="#8a8f98">${name}</text>` +
    `<text x="160" y="92" text-anchor="middle" font-family="system-ui" font-size="12" fill="#8a8f98">it plays in the lecture file</text></svg>`
  return `<img src="data:image/svg+xml,${encodeURIComponent(svg)}" alt="${what}: ${name}">`
}

function imagePlaceholder(src: string): string {
  const label = src.replace(/[<>&"']/g, '')
  // a data: image can't read the page's CSS colour tokens
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120" viewBox="0 0 320 120">` +
    `<rect width="320" height="120" rx="8" fill="#8a8f98" fill-opacity="0.25" stroke="#8a8f98"/>` +
    `<text x="160" y="56" text-anchor="middle" font-family="system-ui" font-size="14" fill="#8a8f98">image not shown</text>` +
    `<text x="160" y="80" text-anchor="middle" font-family="system-ui" font-size="12" fill="#8a8f98">${label}</text></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/**
 * The scenes of `all` the lecture runs: its slides', and those its scene files
 * place objects in. The editor runtime has every scene, the course's included
 * (src/editor/deck-from-source.ts), and registers only these, as a lecture's own
 * file has only its slides' (vite-plugin-lecture.ts): a course scene whose code
 * is wrong (its id isn't its name) then stops only the lectures that run it, in
 * the panel as in the file. A slide that names another scene loads the panel
 * afresh (updateTargets), which asks again.
 */
export function scenesRun<T>(all: Record<string, T>, slides: readonly CompiledSlide[], objects: Record<string, unknown>): Record<string, T> {
  const run = new Set([...slides.flatMap((slide) => (slide.scene ? [slide.scene] : [])), ...Object.keys(objects)])
  return Object.fromEntries(Object.entries(all).filter(([name]) => run.has(name)))
}

/**
 * Copy the cameras, joints and the parts of slide keys that may change in
 * place (a trajectory's ends: slide-keys.ts, `inPlace`) of `fresh` into
 * `running` (the deck's own slide objects, which the engine reads when it
 * enters a slide), if those are all that differ. Returns the indices whose
 * camera, joints or such a key changed, or null if anything else differs and
 * the panel must load afresh.
 */
export function updateTargets(running: CompiledSlide[], fresh: CompiledSlide[]): number[] | null {
  if (running.length !== fresh.length) return null
  const inPlace = slideKeys().filter((key) => key.inPlace)
  const rest = (s: CompiledSlide) =>
    JSON.stringify({
      ...s,
      effective: { ...s.effective, camera: undefined, joints: undefined },
      // a trajectory's ends may be poses (docs/scene-files.md), which change with them
      ...Object.fromEntries(
        inPlace.map((key) => {
          const value = valueOf(s, key)
          return [key.name, isMapping(value) ? { ...value, ...Object.fromEntries(key.inPlace!.map((part) => [part, undefined])) } : value]
        }),
      ),
    })
  for (let i = 0; i < running.length; i++) {
    if (rest(running[i]) !== rest(fresh[i])) return null
  }
  const changed: number[] = []
  for (let i = 0; i < running.length; i++) {
    let differs = false
    for (const key of ['camera', 'joints'] as const) {
      const value = fresh[i].effective[key]
      if (JSON.stringify(running[i].effective[key]) === JSON.stringify(value)) continue
      differs = true
      if (value) (running[i].effective as Record<string, unknown>)[key] = value
      else delete running[i].effective[key]
    }
    for (const key of inPlace) {
      const value = valueOf(fresh[i], key)
      if (JSON.stringify(valueOf(running[i], key)) === JSON.stringify(value)) continue
      differs = true
      ;(running[i] as unknown as Record<string, unknown>)[key.name] = value
    }
    if (differs) changed.push(i)
  }
  return changed
}
