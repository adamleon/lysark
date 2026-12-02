import { MEDIA_ATTR } from '../compiler/compile-slides'
import logo from '../assets/brand/lysark-logo.svg?raw'
import { inLanguage } from '../course/language.js'

/** the PDF's note about a video or audio, in the course's language (lysark/course.yaml) */
const noteWords = () =>
  inLanguage({
    en: { video: 'Video', audio: 'Audio', where: 'in the lecture file' },
    nb: { video: 'Video', audio: 'Lyd', where: 'i forelesningsfilen' },
  })

/**
 * Video and audio on slides (docs/media.md). The build stores each file in
 * pieces after the page's script (scripts/media-pieces.mjs); the first time a
 * slide shows one, this joins its pieces into a playable `blob:` address,
 * which the page keeps, and frees the pieces' text. In `lysark dev` a file is
 * an address on the dev server instead.
 *
 * The overlay hands each slide it builds to `attach` and each it takes down to
 * `detach`, which pauses what plays: a video left playing outside the page
 * would go on being heard. `settled()` is true once every video and audio on
 * the slide shown has its first frame (in the PDF's colours, the frame the
 * PDF shows) or has failed; the PDF export and the offline check wait for it.
 */
export interface MediaEntry {
  /** the file as the slide names it, for messages */
  name: string
  /** its type, as a video or as audio (src/compiler/media-types.ts) */
  type: string
  /** in the lecture file: the number of its stored file, and how many pieces it is in */
  store?: number
  pieces?: number
  /** in lysark dev: its address on the dev server */
  url?: string
}

declare global {
  interface Uint8ArrayConstructor {
    /** Chrome 140, Firefox 133, Safari 18.2 */
    fromBase64?(text: string): Uint8Array
  }
}

/** base64 text as bytes */
function decode(text: string): Uint8Array {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text)
  const binary = atob(text)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

/** the pieces of a stored file in the page, in order */
function piecesOf(store: number): HTMLScriptElement[] {
  return [...document.querySelectorAll<HTMLScriptElement>(`script[type="application/octet-stream"][${MEDIA_ATTR}="${store}"]`)].sort(
    (a, b) => Number(a.dataset.piece) - Number(b.dataset.piece),
  )
}

export class MediaStore {
  private readonly urls = new Map<number, Promise<string>>()
  /** the media elements of the slide shown, and whether each is ready */
  private readonly shown = new Map<HTMLMediaElement, boolean>()

  constructor(
    private readonly entries: MediaEntry[],
    private readonly busy: (on: boolean) => void = () => {},
  ) {}

  /** the address a slide's media file plays from: its blob, joined once, or its dev address */
  url(n: number): Promise<string> {
    const entry = this.entries[n]
    if (!entry) return Promise.reject(new Error(`no video or audio number ${n} in this lecture`))
    if (entry.url) return Promise.resolve(entry.url)
    const store = entry.store ?? n
    let url = this.urls.get(store)
    if (!url) {
      url = this.join(entry, store)
      this.urls.set(store, url)
    }
    return url
  }

  private async join(entry: MediaEntry, store: number): Promise<string> {
    const pieces = piecesOf(store)
    if (pieces.length !== entry.pieces) {
      throw new Error(`the ${entry.type.split('/')[0]} '${entry.name}' is missing from the lecture file (${pieces.length} of ${entry.pieces} pieces)`)
    }
    this.busy(true)
    try {
      const parts: Uint8Array[] = []
      for (const piece of pieces) {
        parts.push(decode(piece.textContent ?? ''))
        // its text isn't needed again: the blob holds the file from now on
        piece.remove()
        // let the page draw between pieces of a large file
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      return URL.createObjectURL(new Blob(parts as BlobPart[], { type: entry.type }))
    } finally {
      this.busy(false)
    }
  }

  /** give a slide's media their files, as the slide is built */
  attach(content: HTMLElement): void {
    const print = document.documentElement.dataset.theme === 'print'
    for (const el of content.querySelectorAll<HTMLMediaElement>(`video[${MEDIA_ATTR}], audio[${MEDIA_ATTR}]`)) {
      const n = Number(el.getAttribute(MEDIA_ATTR))
      const entry = this.entries[n]
      const name = entry?.name ?? `number ${n}`
      const kind = el.tagName === 'VIDEO' ? 'video' : 'audio'
      this.shown.set(el, false)
      const ready = () => this.shown.set(el, true)
      el.addEventListener('error', () => {
        ready()
        // the offline check fails on this: a file this browser can't play
        console.error(`the ${kind} '${name}' can't be played by this browser (error ${el.error?.code ?? '?'}: ${el.error?.message || 'unknown'})`)
      })
      if (print) {
        // the PDF can't play it: a note names it, under the video's frame or
        // in place of the audio player (src/styles.css)
        const note = document.createElement('span')
        note.className = 'media-note'
        const mark = document.createElement('img')
        mark.alt = ''
        mark.src = `data:image/svg+xml,${encodeURIComponent(logo)}`
        const words = noteWords()
        note.append(mark, `${words[kind]}: ${name}, ${words.where}`)
        el.after(note)
      }
      if (print && kind === 'video') {
        // the PDF shows a frame of the video, without its controls: a tenth of
        // the way in (at most a second), past a first frame that is often dark,
        // or the poster, which shows as it is
        el.controls = false
        el.preload = 'auto'
        el.muted = true
        const seek = () => {
          const at = Number.isFinite(el.duration) && el.duration > 0 ? Math.min(1, el.duration / 10) : 0
          if ((el as HTMLVideoElement).poster || at === 0) ready()
          else {
            el.addEventListener('seeked', ready, { once: true })
            el.currentTime = at
          }
        }
        el.addEventListener('loadeddata', seek, { once: true })
      } else {
        // a video has a frame to show, audio is ready when it can play
        el.addEventListener(kind === 'video' ? 'loadeddata' : 'loadedmetadata', ready, { once: true })
      }
      this.url(n).then(
        (url) => {
          // a slide taken down before its file was joined
          if (!content.isConnected) return
          el.src = url
          if (el.autoplay && !print) el.play().catch(() => {})
        },
        (err: Error) => {
          ready()
          console.error(String(err.message ?? err))
        },
      )
    }
  }

  /** pause a slide's media as it is taken down */
  detach(content: HTMLElement): void {
    for (const el of content.querySelectorAll<HTMLMediaElement>('video, audio')) {
      el.pause()
      this.shown.delete(el)
    }
  }

  /** true when every video and audio on the slide shown has its frame, or has failed */
  settled(): boolean {
    for (const [el, ready] of this.shown) if (el.isConnected && !ready) return false
    return true
  }
}
