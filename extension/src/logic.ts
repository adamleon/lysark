/**
 * The extension's pure parts, kept apart from the vscode API so the engine's
 * tests can run them.
 */

import { slideAtLine, slideRanges } from '../../src/compiler/slide-ranges'
import { matchSlide } from '../../src/editor/slide-match'

export { matchSlide, singleEdit } from '../../src/editor/slide-match'

/**
 * The editor whose cursor a new preview of `document` opens at (0.4.1): the
 * active editor if it shows the document, else the first visible one that
 * does; none when no editor shows it (the preview opened from the
 * Explorer's context menu on a file that isn't open).
 */
export function editorShowing<E extends { document: unknown }>(document: unknown, active: E | undefined, visible: readonly E[]): E | undefined {
  return active?.document === document ? active : visible.find((editor) => editor.document === document)
}

/**
 * The slide (0-based) the cursor is in at `line` (0-based) of `text`, counted
 * as the compiler splits slides, so a `---` in a code block or a slide's
 * closing `---` counts as that slide. null when there is no cursor (`null`),
 * the cursor is above the first slide, or the text doesn't split into slides
 * right now.
 */
export function cursorSlide(text: string, line: number | null): number | null {
  if (line === null) return null
  try {
    const index = slideAtLine(slideRanges(text), line)
    return index >= 0 ? index : null
  } catch {
    return null
  }
}

/**
 * The slide a new preview opens on (0-based): the one the cursor is in at
 * `line` (0-based) of `text` (cursorSlide), so the first text the preview
 * gets names it and the deck starts there. Slide 0 when there is no cursor
 * (`null`), the cursor is above the first slide, or the text doesn't split
 * into slides right now (the preview then says why).
 */
export function startingSlide(text: string, line: number | null): number {
  return cursorSlide(text, line) ?? 0
}

/**
 * What a cursor move to `line` (0-based) of the document's `text` asks of a
 * panel showing the text `showing` (undefined: it shows none yet): the slide
 * to show, counted in `showing`; 'not-shown' when the panel can't show it (a
 * slide it doesn't have yet, new or edited and not saved, or a text that
 * doesn't split into slides right now, so the slide is unknown); 'no-slide'
 * above the first slide.
 */
export function cursorMove(text: string, line: number, showing: string | undefined): number | 'not-shown' | 'no-slide' {
  let index: number
  try {
    index = slideAtLine(slideRanges(text), line)
  } catch {
    return 'not-shown'
  }
  if (index < 0) return 'no-slide'
  if (showing === undefined) return index
  const target = matchSlide(text, showing, index)
  return target >= 0 ? target : 'not-shown'
}

/** gotos kept while their echo hasn't come back (a goto to the slide the page already shows has none) */
const GOTOS_KEPT = 16
/** aims kept for texts sent and not shown yet (one the page accepted, one it starts with, the latest, one it refused) */
const AIMS_KEPT = 4

/**
 * Following the cursor into a slide just typed (extension 0.4.2,
 * docs/slide-navigation.md). The preview follows each cursor move to a slide
 * the panel has; a move into one it doesn't have yet (typed and not saved) is
 * dropped. This remembers that move (the note), so that the next Ctrl+S or ▷
 * names the cursor's slide in the files it sends (the aim) and the deck
 * starts there, instead of on the slide the panel showed. A move the panel
 * follows, a move above the first slide, a slide chosen in the panel, or an
 * edit the panel makes forgets it, so it never overrides where you went in
 * the panel. `E` is an editor (vscode.TextEditor), kept only to read its
 * cursor again.
 */
export class CursorNote<E> {
  /** the last cursor move the panel couldn't follow: its editor, its line, and the document's version then */
  private note: { editor: E; line: number; version: number } | null = null
  /**
   * what Ctrl+S or ▷ found the note to mean, newest first: the cursor's slide,
   * counted in `text` (the document's text then, which is the text sent), and
   * the note it came from. Each stays until the page shows its text, or a
   * newer one's: a second Ctrl+S while the panel loads afresh for the first
   * has the page start with the first text and then load afresh for the
   * second, and each text starts on its own aim.
   */
  private aims: Array<{ text: string; slide: number; from: object }> = []
  /** the slides of the gotos posted to the page whose echo (its 'slide' message) hasn't come, oldest first */
  private gotos: number[] = []

  /** a move is noted */
  get pending(): boolean {
    return this.note !== null
  }

  /**
   * A cursor move in `editor` to `line` of the document's `text` (at
   * `version`), the panel showing `showing`: the slide the panel should go to
   * (counted in `showing`), or null. A move the panel can't follow is noted;
   * any other forgets the note.
   */
  moved(editor: E, text: string, version: number, line: number, showing: string | undefined): number | null {
    const move = cursorMove(text, line, showing)
    if (move === 'not-shown') {
      this.note = { editor, line, version }
      return null
    }
    this.forget()
    return move === 'no-slide' ? null : move
  }

  /** forget the note: a slide chosen in the panel, or an edit it made */
  forget(): void {
    this.note = null
    this.aims = []
  }

  /**
   * The noted cursor's line now: the noted editor's (`lineOf` gives its
   * primary cursor's line while it shows the document), or else the noted
   * line, if the document (now at `version`) hasn't changed since.
   */
  private lineNow(version: number, lineOf: (editor: E) => number | undefined): number | null {
    if (!this.note) return null
    return lineOf(this.note.editor) ?? (this.note.version === version ? this.note.line : null)
  }

  /**
   * Ctrl+S or ▷, sending the document's text `text` at `version`: if a move
   * is noted, aim at the slide the cursor is in now (lineNow). No slide there
   * (above the first, or a text that doesn't split) aims at nothing new, and
   * the files name the slide the panel shows, as before 0.4.2 (aims at texts
   * still on their way stay). The note stays until the panel shows the slide,
   * so a text refused for an error aims again at the next Ctrl+S.
   */
  resolve(text: string, version: number, lineOf: (editor: E) => number | undefined): void {
    if (!this.note) return
    const slide = cursorSlide(text, this.lineNow(version, lineOf))
    if (slide === null) return
    // a Ctrl+S that sends nothing new aims again at the same text: one aim per text
    this.aims = [{ text, slide, from: this.note }, ...this.aims.filter((aim) => aim.text !== text)].slice(0, AIMS_KEPT)
  }

  /**
   * The slide to name in files whose slides.md is `text`: the newest aim
   * found in that text (it may differ from the text an aim was found in, an
   * older text on its way, typing after Ctrl+S, or a refused text); null for
   * the slide the panel shows, as before 0.4.2.
   */
  slideIn(text: string): number | null {
    for (const aim of this.aims) {
      const slide = matchSlide(aim.text, text, aim.slide)
      if (slide >= 0) return slide
    }
    return null
  }

  /**
   * The page shows `text` at slide `index` ('shown'; also a Ctrl+S that sent
   * nothing new, when the page shows the files last sent): the aim found in
   * that very text is done, with the older ones (the page is past their
   * texts), and so is the note it came from, unless a newer move was noted
   * meanwhile or a newer aim, still on its way, came from it. Returns the
   * aim's slide when the page isn't on it (it took the files in place, without
   * loading afresh), else null. Aims at other texts (newer ones on their way,
   * a refused one) stay.
   */
  shown(text: string, index: number): number | null {
    const at = this.aims.findIndex((aim) => aim.text === text)
    if (at < 0) return null
    const done = this.aims[at]
    this.aims = this.aims.slice(0, at)
    if (this.note === done.from && !this.aims.some((aim) => aim.from === done.from)) this.note = null
    return done.slide === index ? null : done.slide
  }

  /**
   * The page shows `text` (its 'shown'), the document's text being `document`
   * at `version`: a move noted against an older text (while the panel loaded
   * afresh, it counts in the text the old page showed) may be to a slide this
   * one has. If so, the slide (counted in `text`), and the move counts as
   * followed: the note and aims are forgotten. Else null, and the note stays.
   */
  recheck(document: string, version: number, lineOf: (editor: E) => number | undefined, text: string): number | null {
    const line = this.lineNow(version, lineOf)
    if (line === null) return null
    const move = cursorMove(document, line, text)
    if (typeof move !== 'number') return null
    this.forget()
    return move
  }

  /** the extension posted a goto to `slide` */
  posted(slide: number): void {
    this.gotos.push(slide)
    if (this.gotos.length > GOTOS_KEPT) this.gotos.shift()
  }

  /**
   * a new panel page: gotos posted to the old one won't echo. Also once a page
   * has started ('shown'): a goto it got while starting only went into its
   * address, where the deck started, so it has no echo, or one with the slide
   * it started on, which panelWent takes as no news. (A goto that reached the
   * deck just after it started, before its 'shown' came, echoes its own slide,
   * which is then taken as a slide chosen in the panel: the note is forgotten,
   * which never overrides the panel. Keeping the gotos instead would take a
   * later choice of that slide in the panel for an echo.)
   */
  newPage(): void {
    this.gotos = []
  }

  /**
   * The page went to slide `index` (its 'slide' message, sent on every change
   * of its address), the extension believing it on `believed`. true if you
   * chose it in the panel, which forgets the note. false for the echo of a
   * goto the extension posted (also one that comes after a later move was
   * noted), or for the slide the extension believes it on (a page starting).
   */
  panelWent(index: number, believed: number): boolean {
    const echo = this.gotos.indexOf(index)
    if (echo >= 0) {
      // that goto, and older ones that had no echo (the page was there already)
      this.gotos.splice(0, echo + 1)
      return false
    }
    if (index === believed) return false
    this.gotos = []
    this.forget()
    return true
  }
}

/**
 * Text for a VS Code notification. VS Code turns `[label](command:…)` (or
 * https:, file:) in an extension's message into a link that runs or opens it
 * when clicked, even in Restricted Mode; messages here carry text from the
 * workspace and the course site. Breaking `](` keeps the text readable and
 * makes no link.
 */
export function notificationText(text: string): string {
  return text.replace(/\]\s*\(/g, '] (')
}

/** the folder the course site publishes the editor runtime in (scripts/site.mjs) */
export const EDITOR_PATH = '_lysark/editor/'

/**
 * Where to load the editor runtime from, as a folder address ending in `/`:
 * the `lysark.editorUrl` setting if set, otherwise the course package.json's
 * `homepage` (its GitHub Pages address) plus `_lysark/editor/`. Throws with a
 * message for the author if neither works.
 */
export function editorUrl(setting: string, packageJson: unknown): string {
  const fromSetting = setting.trim()
  if (fromSetting) return checkedFolder(fromSetting, 'The lysark.editorUrl setting')
  const homepage = (packageJson as { homepage?: unknown } | null)?.homepage
  if (typeof homepage !== 'string' || !homepage.trim()) {
    throw new Error(
      "The course's package.json has no \"homepage\". Add the course's GitHub Pages address, " +
        'for example "homepage": "https://adamleon.github.io/ais2105-lectures/".',
    )
  }
  const site = checkedFolder(homepage.trim(), 'The "homepage" in package.json')
  return new URL(EDITOR_PATH, site).href
}

/** a web address as a folder: https (or http on this computer), no query, ending in `/` */
function checkedFolder(text: string, what: string): string {
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new Error(`${what} is not a web address: ${text}`)
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.hostname))) {
    throw new Error(`${what} must start with https:// (got ${text})`)
  }
  url.search = ''
  url.hash = ''
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  // the address goes into the panel's Content-Security-Policy, where these
  // characters would end or split it
  if (/[\s;,'"]/.test(url.href)) throw new Error(`${what} contains a character it can't have: ${text}`)
  return url.href
}

function isLocal(host: string): boolean {
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

const isVec3 = (v: unknown): v is [number, number, number] =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n))

/** a saved view as the runtime sends it: lookAt is a point or an anchor name */
export function isCameraView(v: unknown): v is { lookAt: [number, number, number] | string; offset: [number, number, number] } {
  const view = v as { lookAt?: unknown; offset?: unknown } | null
  return !!view && typeof view === 'object' && isVec3(view.offset) && (typeof view.lookAt === 'string' || isVec3(view.lookAt))
}

/** true if package.json belongs to a Lysark course (it depends on the engine) */
export function isCoursePackage(packageJson: unknown): boolean {
  const deps = (packageJson as { dependencies?: Record<string, unknown> } | null)?.dependencies
  return !!deps && typeof deps === 'object' && 'lysark' in deps
}

/** true if package.json is the engine's own (its repository has the demo lecture) */
export function isEnginePackage(packageJson: unknown): boolean {
  return (packageJson as { name?: unknown } | null)?.name === 'lysark'
}

// ---- the host's rules for message version 3 (read, list, edit) -------------

/**
 * Where a path the panel asked for points, as a folder path (`uri.path`
 * style, forward slashes): `rel` is relative to the lecture folder, like an
 * image path in slides.md. null unless it is one of `roots` or lands inside
 * one (the lecture folder, and the course's assets/ folder when the course is
 * known). Refuses absolute paths, backslashes, colons (drive letters, and
 * Windows' alternate data streams) and hidden names (`.git`, `.env`, also by
 * their Windows short names such as `GIT~1`); an empty
 * segment counts as none, as in the course build. Only the text of the path:
 * links are the caller's to check.
 */
export function resolveInside(lectureDir: string, rel: string, roots: string[]): string | null {
  if (!rel || rel.startsWith('/') || /[\\:\0]/.test(rel)) return null
  const parts = lectureDir.replace(/\/+$/, '').split('/')
  for (const segment of rel.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment.startsWith('.') && segment !== '..') return null
    // a Windows short name (`ENV~1` for `.env`) reaches a hidden file by another name
    if (/~\d/.test(segment)) return null
    if (segment === '..') {
      if (parts.length <= 1) return null
      parts.pop()
    } else parts.push(segment)
  }
  const path = parts.join('/')
  return roots.some((root) => {
    const dir = root.replace(/\/+$/, '')
    return path === dir || path.startsWith(dir + '/')
  })
    ? path
    : null
}

/** a file the panel may change: the lecture's slides.md, or one of its scene files */
export function isWritablePath(rel: string): boolean {
  return rel === 'slides.md' || /^scenes\/[a-z][a-z0-9-]*\.ya?ml$/.test(rel)
}

/** a file the panel may create: a new scene file */
export function isCreatablePath(rel: string): boolean {
  return /^scenes\/[a-z][a-z0-9-]*\.yaml$/.test(rel)
}

/**
 * The panel's include patterns (`scenes/*.yaml`): one folder below the lecture
 * folder and a `*` file name with a YAML extension, the only form supported
 * (the files are sent as text with every update). Returns the folders to list,
 * and a test for a path relative to the lecture folder.
 */
export function includePatterns(patterns: unknown): { dirs: string[]; matches: (rel: string) => boolean } {
  const rules: Array<{ dir: string; ext: string }> = []
  for (const p of Array.isArray(patterns) ? patterns.slice(0, 16) : []) {
    const m = typeof p === 'string' ? p.match(/^([a-z][a-z0-9-]*)\/\*(\.ya?ml)$/) : null
    if (m) rules.push({ dir: m[1], ext: m[2] })
  }
  const matches = (rel: string): boolean => {
    const slash = rel.indexOf('/')
    const dir = rel.slice(0, slash)
    const name = rel.slice(slash + 1)
    if (slash < 0 || name.includes('/') || name.startsWith('.')) return false
    return rules.some((r) => r.dir === dir && name.length > r.ext.length && name.endsWith(r.ext))
  }
  return { dirs: [...new Set(rules.map((r) => r.dir))], matches }
}

/**
 * What went wrong with a file, for the panel: a short reason from the error's
 * code, never its message, which can hold the absolute path on this computer
 * (and so the user name).
 */
export function fileProblem(err: unknown): string {
  const code = (err as { code?: unknown } | null)?.code
  const reasons: Record<string, string> = {
    FileNotFound: 'not found',
    EntryNotFound: 'not found',
    FileNotADirectory: 'not a folder',
    EntryNotADirectory: 'not a folder',
    FileIsADirectory: 'a folder, not a file',
    EntryIsADirectory: 'a folder, not a file',
    FileExists: 'already exists',
    EntryExists: 'already exists',
    NoPermissions: 'no permission',
    Unavailable: 'unavailable',
  }
  return (typeof code === 'string' && reasons[code]) || 'could not be read'
}

/** bytes as base64, in both extension hosts (the web one has no Buffer) */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}
