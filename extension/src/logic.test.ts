import { describe, expect, it } from 'vitest'
import {
  bytesToBase64,
  CursorNote,
  cursorMove,
  cursorSlide,
  editorShowing,
  editorUrl,
  fileProblem,
  includePatterns,
  isCameraView,
  isCoursePackage,
  isCreatablePath,
  isEnginePackage,
  isWritablePath,
  notificationText,
  resolveInside,
  startingSlide,
} from './logic'

describe('startingSlide', () => {
  // two blank lines, then three slides; slide 2 has a body with a code block holding a ---
  const lines = [
    '', // 0
    '', // 1
    '---', // 2  slide 0 opens
    'id: first', // 3
    '---', // 4
    '# One', // 5
    '', // 6
    '---', // 7  slide 1 opens
    'id: second', // 8
    'scene: arm', // 9
    '---', // 10
    '## Two', // 11
    '```yaml', // 12
    '---', // 13  inside a code block: not a separator
    '```', // 14
    '---  ', // 15  slide 2 opens (trailing spaces allowed)
    '---', // 16  an empty settings block
    '## Three', // 17
    '', // 18
  ]
  const text = lines.join('\n')

  it('is the slide the cursor is in: its settings, its separator lines or its body', () => {
    expect(startingSlide(text, 5)).toBe(0)
    expect([7, 8, 9, 10, 11].map((line) => startingSlide(text, line))).toEqual([1, 1, 1, 1, 1])
    // a --- in a code block belongs to the slide's body
    expect([12, 13, 14].map((line) => startingSlide(text, line))).toEqual([1, 1, 1])
    expect([15, 16, 17, 18].map((line) => startingSlide(text, line))).toEqual([2, 2, 2, 2])
  })

  it("is the first slide in the first slide's settings, and above the first slide", () => {
    expect([2, 3, 4].map((line) => startingSlide(text, line))).toEqual([0, 0, 0])
    // the blank lines before the first --- are in no slide
    expect([0, 1].map((line) => startingSlide(text, line))).toEqual([0, 0])
  })

  it('is the last slide past the end of the text', () => {
    expect(startingSlide(text, 40)).toBe(2)
  })

  it("is the first slide with no cursor, or a text that doesn't split into slides", () => {
    expect(startingSlide(text, null)).toBe(0)
    // a new slide half typed: its --- pairs with the next slide's, and the text ends in a settings block
    expect(startingSlide(`${text}\n---\nid: fourth\n`, 18)).toBe(0)
    // text before the first ---
    expect(startingSlide(`# Notes\n${text}`, 12)).toBe(0)
    expect(startingSlide('', 0)).toBe(0)
  })

  it('counts lines the same with \\r\\n line endings and a byte order mark', () => {
    const crlf = `﻿${lines.join('\r\n')}`
    expect([0, 3, 7, 13, 15, 18].map((line) => startingSlide(crlf, line))).toEqual([0, 0, 1, 1, 2, 2])
  })
})

describe('cursorSlide', () => {
  const text = ['', '---', 'id: a', '---', '# A', '---', 'id: b', '---', '## B'].join('\n')

  it('is the slide at the line, as startingSlide counts it', () => {
    expect([1, 2, 3, 4].map((line) => cursorSlide(text, line))).toEqual([0, 0, 0, 0])
    expect([5, 8, 30].map((line) => cursorSlide(text, line))).toEqual([1, 1, 1])
  })

  it('is no slide (not slide 0) above the first slide, in a text that does not split, or with no cursor', () => {
    expect(cursorSlide(text, 0)).toBeNull()
    expect(cursorSlide(`${text}\n---\nid: c\n`, 5)).toBeNull()
    expect(cursorSlide(text, null)).toBeNull()
  })
})

describe('cursorMove', () => {
  const shown = ['---', 'id: a', '---', '# A', '---', 'id: b', '---', '## B', ''].join('\n')
  // a slide typed between the two: the panel doesn't have it yet
  const typed = ['---', 'id: a', '---', '# A', '---', 'id: new', '---', '## New', '---', 'id: b', '---', '## B', ''].join('\n')

  it('follows a move to a slide the panel has, counted in its text', () => {
    expect(cursorMove(typed, 3, shown)).toBe(0)
    expect(cursorMove(typed, 11, shown)).toBe(1)
    // a panel that shows no text yet (still loading) follows to the slide in the document
    expect(cursorMove(typed, 7, undefined)).toBe(1)
  })

  it("can't show a slide the panel doesn't have, or one in a text that doesn't split", () => {
    expect(cursorMove(typed, 7, shown)).toBe('not-shown')
    expect(cursorMove(`${shown}---\nid: half\n`, 3, shown)).toBe('not-shown')
  })

  it('finds no slide above the first one', () => {
    expect(cursorMove(`\n\n${shown}`, 0, shown)).toBe('no-slide')
  })
})

describe('CursorNote', () => {
  // the text the panel shows: three slides, the second without an id
  const lines = ['---', 'id: first', '---', '# One', '', '---', 'scene: arm', '---', '## Two', '', '---', 'id: third', '---', '## Three', '']
  const shown = lines.join('\n')
  /** `shown` with a slide typed after slide `after` (0-based), line by line */
  const typing = (after: number, typed: string[]) => {
    const starts = lines.flatMap((l, k) => (l === '---' && (k === 0 || lines[k - 1] === '') ? [k] : []))
    const at = after + 1 < starts.length ? starts[after + 1] : lines.length
    return { text: [...lines.slice(0, at), ...typed, ...lines.slice(at)].join('\n'), firstLine: at }
  }
  const newSlide = ['---', 'id: new', '---', '## New', '']
  const { text: typed, firstLine } = typing(0, newSlide)
  const inNew = firstLine + 3 // its heading line
  const editor = { id: 'editor' }
  /** the noted editor shows the document with its cursor on `line` */
  const cursorAt = (line: number) => (e: typeof editor) => (e === editor ? line : undefined)
  const hidden = () => undefined

  it('notes a move into a new slide, and Ctrl+S then names that slide, until the panel shows it', () => {
    const note = new CursorNote<typeof editor>()
    expect(note.moved(editor, typed, 7, inNew, shown)).toBeNull()
    expect(note.pending).toBe(true)
    // a note alone names nothing: only Ctrl+S or ▷ does
    expect(note.slideIn(typed)).toBeNull()
    // Ctrl+S: the cursor's slide in the text sent
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
    // the page loads afresh and the files go again on 'ready': the same slide
    expect(note.slideIn(typed)).toBe(1)
    // the page started there: done
    expect(note.shown(typed, 1)).toBeNull()
    expect(note.pending).toBe(false)
    expect(note.slideIn(typed)).toBeNull()
  })

  it('a move the panel follows forgets the note', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    // into slide 'third', which the panel has: slide 2 of its text
    expect(note.moved(editor, typed, 7, typed.split('\n').indexOf('## Three'), shown)).toBe(2)
    expect(note.pending).toBe(false)
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(typed)).toBeNull()
  })

  it('a slide chosen in the panel forgets the note, also after Ctrl+S aimed', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.panelWent(2, 0)).toBe(true)
    expect(note.pending).toBe(false)
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.panelWent(2, 0)).toBe(true)
    expect(note.slideIn(typed)).toBeNull()
  })

  it("the echo of the extension's own goto is no choice, also when it comes after a move was noted", () => {
    const note = new CursorNote<typeof editor>()
    // the cursor went to slide 2, then 1 (followed), then into the new slide (noted)
    note.posted(2)
    note.posted(1)
    note.moved(editor, typed, 7, inNew, shown)
    // the echoes come late: each is the slide a goto asked for
    expect(note.panelWent(2, 1)).toBe(false)
    expect(note.panelWent(1, 1)).toBe(false)
    expect(note.pending).toBe(true)
    // the slide the extension believes the page on (a page starting) is no news either
    expect(note.panelWent(1, 1)).toBe(false)
    expect(note.pending).toBe(true)
    // but slide 0 now is a choice
    expect(note.panelWent(0, 1)).toBe(true)
    expect(note.pending).toBe(false)
  })

  it('a goto with no echo (the page was there already) is passed by a later echo', () => {
    const note = new CursorNote<typeof editor>()
    note.posted(2)
    note.posted(0)
    expect(note.panelWent(0, 0)).toBe(false)
    // the goto to 2 is gone with it, so going to 2 in the panel is a choice
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.panelWent(2, 0)).toBe(true)
  })

  it('a slide chosen in the panel ends the gotos that had no echo, so choosing one of their slides later is a choice', () => {
    const note = new CursorNote<typeof editor>()
    // a goto to 2 that never echoed (the page was on 2 already), then slide 1 chosen in the panel
    note.posted(2)
    expect(note.panelWent(1, 2)).toBe(true)
    // later, with a move noted, slide 2 chosen in the panel
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.panelWent(2, 1)).toBe(true)
    expect(note.pending).toBe(false)
  })

  it('keeps the last 16 gotos', () => {
    const note = new CursorNote<typeof editor>()
    for (let slide = 0; slide <= 16; slide++) note.posted(slide)
    note.moved(editor, typed, 7, inNew, shown)
    // the oldest, to slide 0, was dropped: slide 0 now is a choice
    expect(note.panelWent(0, 16)).toBe(true)
    note.posted(3)
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.panelWent(3, 16)).toBe(false)
  })

  it("a new page's slides are choices: gotos to the old page don't echo", () => {
    const note = new CursorNote<typeof editor>()
    note.posted(2)
    note.newPage()
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.panelWent(2, 0)).toBe(true)
  })

  it('an edit the panel makes forgets the note and the aim', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    note.forget()
    expect(note.pending).toBe(false)
    expect(note.slideIn(typed)).toBeNull()
  })

  it('a cursor above the first slide forgets the note and never aims at slide 0', () => {
    const blank = `\n\n${typed}`
    const note = new CursorNote<typeof editor>()
    expect(note.moved(editor, blank, 7, inNew + 2, shown)).toBeNull()
    expect(note.pending).toBe(true)
    // moved above the first slide: no slide to show, and nothing noted
    expect(note.moved(editor, blank, 7, 0, shown)).toBeNull()
    expect(note.pending).toBe(false)
    // noted, but at Ctrl+S the cursor is above the first slide (moved there by an undo, say)
    note.moved(editor, blank, 7, inNew + 2, shown)
    note.resolve(blank, 8, cursorAt(1))
    expect(note.slideIn(blank)).toBeNull()
    expect(note.pending).toBe(true)
  })

  it("notes a move in a text that doesn't split, and aims only once it splits", () => {
    const half = typing(0, ['---', 'id: new']).text // the new --- pairs with the next slide's
    const note = new CursorNote<typeof editor>()
    expect(note.moved(editor, half, 3, firstLine + 1, shown)).toBeNull()
    expect(note.pending).toBe(true)
    // Ctrl+S on the half-typed text: no slide, and never slide 0 (the panel then says why)
    note.resolve(half, 3, cursorAt(firstLine + 1))
    expect(note.slideIn(half)).toBeNull()
    expect(note.slideIn(shown)).toBeNull()
    // finished and saved: the new slide
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
  })

  it('a text refused for an error keeps the note, so the next Ctrl+S aims again', () => {
    const bad = typing(0, ['---', 'id: new', 'scene: nowhere', '---', '## New', '']).text
    const note = new CursorNote<typeof editor>()
    note.moved(editor, bad, 4, inNew + 1, shown)
    note.resolve(bad, 4, cursorAt(inNew + 1))
    expect(note.slideIn(bad)).toBe(1)
    // the page keeps the old text and shows it again (a reload by ▷, say): the aim isn't in it
    expect(note.shown(shown, 0)).toBeNull()
    expect(note.pending).toBe(true)
    // and stays, so a scene file saved that fixes the error (slides.md as last sent) starts there
    expect(note.slideIn(bad)).toBe(1)
    // fixed and saved
    note.moved(editor, typed, 5, inNew, shown)
    note.resolve(typed, 5, cursorAt(inNew))
    expect(note.shown(typed, 1)).toBeNull()
    expect(note.pending).toBe(false)
  })

  it('a note alone names nothing in files sent without Ctrl+S; after it, files with the same slides.md name its slide', () => {
    // (files with slides.md as last sent never resolve: only Ctrl+S and ▷ call resolve, in extension.ts)
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    // a scene file saved: slides.md as last sent (the panel's), no Ctrl+S: nothing named
    expect(note.slideIn(shown)).toBeNull()
    // after Ctrl+S, a scene file saved: the same slides.md, the same slide
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(`${typed}`)).toBe(1)
  })

  it('finds the slide in a text sent that differs from the document', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    // Ctrl+S, then typing in slide 'third' before the page loaded afresh: the files sent again
    // on its 'ready' are those of Ctrl+S, and the slide stays the one found then
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
    // ▷ later, with more typing, reloading a page whose text is older: found in that text by its id
    const more = typed.replace('## Three', '## Three, edited')
    note.resolve(more, 9, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
    expect(note.slideIn(more)).toBe(1)
    // a slide that differs between the text aimed in and the text sent can't be found there: the
    // slide the panel shows, as before
    const fresh = new CursorNote<typeof editor>()
    const edited = typed.replace('## New', '## New, edited')
    fresh.moved(editor, edited, 10, inNew, shown)
    fresh.resolve(edited, 10, cursorAt(inNew))
    expect(fresh.slideIn(typed)).toBeNull()
    expect(fresh.slideIn(edited)).toBe(1)
  })

  it('a second Ctrl+S with changes while the panel loads afresh: each text starts on its own aim', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    // Ctrl+S: the page accepts the text and loads afresh
    note.resolve(typed, 7, cursorAt(inNew))
    // typing on in the new slide (each keystroke a move the old page's text can't follow), Ctrl+S
    const more = typed.replace('## New', '## New slide')
    note.moved(editor, more, 8, inNew, shown)
    note.resolve(more, 8, cursorAt(inNew))
    // the new page starts with the text it accepted, which lacks the slide as typed since: the older
    // aim names it there, so no other slide is shown first; then the newer text, on its own aim
    expect(note.slideIn(typed)).toBe(1)
    expect(note.slideIn(more)).toBe(1)
    // the first page started: its aim is done, the newer one (still on its way) and the note stay
    expect(note.shown(typed, 1)).toBeNull()
    expect(note.pending).toBe(true)
    expect(note.slideIn(more)).toBe(1)
    expect(note.slideIn(typed)).toBeNull()
    // the page loaded afresh for the newer text started there: done
    expect(note.shown(more, 1)).toBeNull()
    expect(note.pending).toBe(false)
  })

  it("a second Ctrl+S on a text that doesn't split, while the panel loads afresh, keeps the aim at the first", () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    // a slide begun under the new one (its --- pairs with the next slide's), and Ctrl+S: the text
    // doesn't split, so no slide to aim at in it
    const half = typed.replace('\n---\nscene: arm', '\n---\nid: half\n---\nscene: arm')
    const inHalf = half.split('\n').indexOf('id: half')
    expect(cursorSlide(half, inHalf)).toBeNull()
    note.moved(editor, half, 8, inHalf, shown)
    note.resolve(half, 8, cursorAt(inHalf))
    expect(note.slideIn(half)).toBeNull()
    // the page starts with the text it accepted, on the new slide (the half one it then refuses)
    expect(note.slideIn(typed)).toBe(1)
  })

  it('the note stays while a newer aim from it is on its way', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    // the document changed with no move (another extension's edit), Ctrl+S again
    const more = typed.replace('## Three', '## Three, edited')
    note.resolve(more, 8, cursorAt(inNew))
    expect(note.shown(typed, 1)).toBeNull()
    expect(note.pending).toBe(true)
    expect(note.shown(more, 1)).toBeNull()
    expect(note.pending).toBe(false)
  })

  it('a page that shows a newer text ends the older aims too', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    const more = typed.replace('## New', '## New slide')
    note.moved(editor, more, 8, inNew, shown)
    note.resolve(more, 8, cursorAt(inNew))
    // the page accepted the newer text before loading afresh, and started with it: past both
    expect(note.shown(more, 1)).toBeNull()
    expect(note.slideIn(typed)).toBeNull()
    expect(note.pending).toBe(false)
  })

  it('keeps one aim per text, and a few texts', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    const more = typed.replace('## New', '## New slide')
    note.moved(editor, more, 8, inNew, shown)
    // Ctrl+S again and again with nothing changed: the aim at the older text stays
    for (let k = 0; k < 6; k++) note.resolve(more, 8, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
    // texts sent one after another, none shown: the oldest are dropped
    for (let k = 0; k < 4; k++) {
      const text = typed.replace('## New', `## New ${k}`)
      note.moved(editor, text, 9 + k, inNew, shown)
      note.resolve(text, 9 + k, cursorAt(inNew))
    }
    expect(note.slideIn(typed)).toBeNull()
    expect(note.slideIn(typed.replace('## New', '## New 0'))).toBe(1)
  })

  it('a Ctrl+S that sends nothing new keeps the aim for the files on their way; a page that shows them goes there', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    // Ctrl+S again while the page loads afresh: the files are those last sent
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.slideIn(typed)).toBe(1)
    expect(note.pending).toBe(true)
    // the page already shows those files, on slide 0 (it took them in place): the slide now
    expect(note.shown(typed, 0)).toBe(1)
    expect(note.pending).toBe(false)
  })

  it('a move noted against the old text, while the panel loads afresh, is followed once the new text is shown', () => {
    const note = new CursorNote<typeof editor>()
    const two = typing(0, [...newSlide, '---', 'id: other', '---', '## Other', ''])
    const other = two.text.split('\n').indexOf('## Other')
    note.moved(editor, two.text, 7, two.firstLine + 3, shown)
    note.resolve(two.text, 7, cursorAt(two.firstLine + 3))
    // then the cursor to the other new slide, which the old page's text lacks too
    note.moved(editor, two.text, 7, other, shown)
    // the new page started on the aim; the cursor is in a slide it has: there, and the note is done
    expect(note.shown(two.text, 1)).toBeNull()
    expect(note.pending).toBe(true)
    expect(note.recheck(two.text, 7, cursorAt(other), two.text)).toBe(2)
    expect(note.pending).toBe(false)
    // a slide still not in the text shown (typed on in it): the note stays
    note.moved(editor, typed, 7, inNew, shown)
    expect(note.recheck(typed.replace('## New', '## New slide'), 8, cursorAt(inNew), typed)).toBeNull()
    expect(note.pending).toBe(true)
    // no cursor to read (another editor, the text changed): the note stays
    expect(note.recheck(typed, 9, hidden, typed)).toBeNull()
    expect(note.pending).toBe(true)
    // nothing noted: nothing to follow
    expect(new CursorNote<typeof editor>().recheck(typed, 7, cursorAt(inNew), typed)).toBeNull()
  })

  it('a page that took the files in place goes to the slide aimed at', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    expect(note.shown(typed, 0)).toBe(1)
    expect(note.pending).toBe(false)
  })

  it('a move noted after Ctrl+S stays when the panel shows the slide aimed at', () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    note.resolve(typed, 7, cursorAt(inNew))
    // typing on in the new slide while the page loads afresh
    const more = typed.replace('## New', '## New slide')
    note.moved(editor, more, 8, inNew, shown)
    expect(note.shown(typed, 1)).toBeNull()
    expect(note.pending).toBe(true)
    expect(note.slideIn(typed)).toBeNull()
  })

  it("reads the noted editor's cursor now; with no editor showing the document, the noted line if the text is the same", () => {
    const note = new CursorNote<typeof editor>()
    note.moved(editor, typed, 7, inNew, shown)
    // the cursor moved since by an edit (no move event): its line now counts
    const third = typed.split('\n').indexOf('## Three')
    note.resolve(typed, 7, cursorAt(third))
    expect(note.slideIn(typed)).toBe(3)
    // focus in the panel or another file's editor: the line noted, in the same text
    note.resolve(typed, 7, hidden)
    expect(note.slideIn(typed)).toBe(1)
    // the text changed since: that line may be elsewhere now, so no aim
    const later = new CursorNote<typeof editor>()
    later.moved(editor, typed, 7, inNew, shown)
    const changed = typed.replace('# One', '# One\n')
    later.resolve(changed, 8, hidden)
    expect(later.slideIn(changed)).toBeNull()
    expect(later.slideIn(typed)).toBeNull()
  })

  it('counts the same with \\r\\n line endings', () => {
    const crlf = typed.replace(/\n/g, '\r\n')
    const shownCrlf = shown.replace(/\n/g, '\r\n')
    const note = new CursorNote<typeof editor>()
    expect(note.moved(editor, crlf, 7, inNew, shownCrlf)).toBeNull()
    expect(note.moved(editor, crlf, 7, 3, shownCrlf)).toBe(0)
    note.moved(editor, crlf, 7, inNew, shownCrlf)
    note.resolve(crlf, 7, cursorAt(inNew))
    expect(note.slideIn(crlf)).toBe(1)
    // the panel's text with \n (the document's line endings changed): found by id and text
    expect(note.slideIn(typed)).toBe(1)
    expect(note.shown(crlf, 1)).toBeNull()
    expect(note.pending).toBe(false)
  })
})

describe('editorShowing', () => {
  const doc = { name: 'slides.md' }
  const other = { name: 'README.md' }
  const active = { document: doc, id: 'active' }
  const beside = { document: doc, id: 'beside' }
  const readme = { document: other, id: 'readme' }

  it('prefers the active editor, else the first visible one that shows the document', () => {
    expect(editorShowing(doc, active, [readme, beside, active])).toBe(active)
    expect(editorShowing(doc, readme, [readme, beside, active])).toBe(beside)
    expect(editorShowing(doc, undefined, [beside])).toBe(beside)
  })

  it('is none when no editor shows it (opened from the Explorer)', () => {
    expect(editorShowing(doc, readme, [readme])).toBeUndefined()
    expect(editorShowing(doc, undefined, [])).toBeUndefined()
  })
})

describe('notificationText', () => {
  // VS Code's link parser for extension messages (workbench notifications)
  const LINK = /\[([^\]]+)\]\(((?:https?:\/\/|command:|file:)[^)\s]+)(?:\s+"([^"]+)")?\)/gi

  it('leaves no text VS Code would turn into a link', () => {
    for (const text of [
      'version [Update](command:workbench.action.terminal.sendSequence?%7B%22text%22%3A%22x%22%7D)',
      'outside https://x/: /[a](https://evil.example/)',
      '[a]  (file:///etc/passwd)',
    ]) {
      expect(notificationText(text).match(LINK), text).toBeNull()
    }
  })

  it('keeps ordinary text, brackets included', () => {
    expect(notificationText('lookAt: [0, 1, 2] (a point)')).toBe('lookAt: [0, 1, 2] (a point)')
  })
})

describe('editorUrl', () => {
  it('adds _lysark/editor/ to the homepage, with or without a trailing slash', () => {
    const want = 'https://adamleon.github.io/ais2105-lectures/_lysark/editor/'
    expect(editorUrl('', { homepage: 'https://adamleon.github.io/ais2105-lectures/' })).toBe(want)
    expect(editorUrl('', { homepage: 'https://adamleon.github.io/ais2105-lectures' })).toBe(want)
  })

  it('prefers the setting, as a folder address', () => {
    expect(editorUrl(' http://localhost:4173/ ', { homepage: 'https://x.github.io/c/' })).toBe('http://localhost:4173/')
    expect(editorUrl('http://127.0.0.1:4173/_lysark/editor?x=1#y', null)).toBe('http://127.0.0.1:4173/_lysark/editor/')
  })

  it('refuses characters that would break the panel security policy', () => {
    expect(() => editorUrl('https://x.github.io/a;b/', null)).toThrow(/character/)
    expect(() => editorUrl('', { homepage: 'https://x.github.io/a,b' })).toThrow(/character/)
  })

  it('explains a missing or unusable address', () => {
    expect(() => editorUrl('', {})).toThrow(/no "homepage"/)
    expect(() => editorUrl('', null)).toThrow(/no "homepage"/)
    expect(() => editorUrl('', { homepage: 'adamleon.github.io/c' })).toThrow(/not a web address/)
    expect(() => editorUrl('', { homepage: 'http://adamleon.github.io/c/' })).toThrow(/https/)
    expect(() => editorUrl('file:///c:/x', {})).toThrow(/https/)
  })
})

describe('isCoursePackage', () => {
  it('is true only with the engine as a dependency', () => {
    expect(isCoursePackage({ dependencies: { lysark: 'github:adamleon/lysark#v2.1.0' } })).toBe(true)
    expect(isCoursePackage({ dependencies: { vite: '6' } })).toBe(false)
    expect(isCoursePackage({})).toBe(false)
    expect(isCoursePackage(null)).toBe(false)
  })
})

describe('isEnginePackage', () => {
  it('is true only for the engine’s own package.json', () => {
    expect(isEnginePackage({ name: 'lysark', version: '2.13.1' })).toBe(true)
    expect(isEnginePackage({ name: 'test-course', dependencies: { lysark: 'github:adamleon/lysark' } })).toBe(false)
    expect(isEnginePackage({})).toBe(false)
    expect(isEnginePackage(null)).toBe(false)
  })
})

describe('isCameraView', () => {
  it('accepts a point or an anchor name, with an offset', () => {
    expect(isCameraView({ lookAt: [0, 0.5, 0], offset: [1, 2, 3] })).toBe(true)
    expect(isCameraView({ lookAt: 'tool', offset: [1, 2, 3] })).toBe(true)
  })
  it('refuses anything else', () => {
    expect(isCameraView({ lookAt: [0, 0.5], offset: [1, 2, 3] })).toBe(false)
    expect(isCameraView({ lookAt: [0, 0.5, 0], offset: [1, 2, NaN] })).toBe(false)
    expect(isCameraView({ lookAt: [0, 0.5, 0] })).toBe(false)
    expect(isCameraView(null)).toBe(false)
  })
})

describe('resolveInside', () => {
  const lecture = '/course/lectures/intro'
  const roots = [lecture, '/course/assets']

  it('resolves paths inside the lecture folder and the course assets', () => {
    expect(resolveInside(lecture, 'slides.md', roots)).toBe('/course/lectures/intro/slides.md')
    expect(resolveInside(lecture, './img/a.png', roots)).toBe('/course/lectures/intro/img/a.png')
    expect(resolveInside(lecture, '../../assets/kuka.png', roots)).toBe('/course/assets/kuka.png')
    expect(resolveInside(lecture + '/', 'scenes/agilus.yaml', roots)).toBe('/course/lectures/intro/scenes/agilus.yaml')
    expect(resolveInside(lecture, '.', roots)).toBe(lecture)
    // an empty segment counts as none, as in the course build
    expect(resolveInside(lecture, 'images//a.png', roots)).toBe('/course/lectures/intro/images/a.png')
  })

  it('refuses anything that leaves them, or is not a plain relative path', () => {
    for (const rel of ['../other/slides.md', '../../package.json', '../intro-x/a.png', '/etc/passwd', 'c:/x', 'a:b.png', '', 'img/../../..', '.git/config', 'images/.hidden.png', '../../.env', 'ENV~1', 'GIT~1/config', '../../assets/CACHE~1/x.png']) {
      expect(resolveInside(lecture, rel, roots), rel).toBeNull()
    }
    expect(resolveInside(lecture, 'a' + String.fromCharCode(92) + 'b', roots)).toBeNull()
    expect(resolveInside(lecture, '../../assets/x.png', [lecture])).toBeNull()
  })
})

describe('isWritablePath and isCreatablePath', () => {
  it('allow slides.md and scene files only', () => {
    expect(isWritablePath('slides.md')).toBe(true)
    expect(isWritablePath('scenes/agilus.yaml')).toBe(true)
    expect(isWritablePath('scenes/agilus.yml')).toBe(true)
    for (const rel of ['./slides.md', 'scenes/../slides.md', 'scenes/a/b.yaml', 'scenes/.x.yaml', 'img/a.png', 'package.json', 'scenes/Agilus.yaml']) {
      expect(isWritablePath(rel), rel).toBe(false)
    }
    expect(isCreatablePath('scenes/agilus.yaml')).toBe(true)
    expect(isCreatablePath('scenes/agilus.yml')).toBe(false)
    expect(isCreatablePath('slides.md')).toBe(false)
  })
})

describe('includePatterns', () => {
  it('lists one folder and matches its files by extension', () => {
    const inc = includePatterns(['scenes/*.yaml', 'scenes/*.yml', '**/*', 'a/b/*.x', 'media/*.mp4', 42])
    expect(inc.dirs).toEqual(['scenes'])
    expect(inc.matches('scenes/agilus.yaml')).toBe(true)
    expect(inc.matches('scenes/agilus.yml')).toBe(true)
    for (const rel of ['scenes/.yaml', 'scenes/a/b.yaml', 'slides.md', 'scenes/a.yamlx', 'other/a.yaml']) {
      expect(inc.matches(rel), rel).toBe(false)
    }
    expect(includePatterns(undefined).dirs).toEqual([])
  })
})

describe('fileProblem', () => {
  it('gives a short reason by code, never the message with its path', () => {
    const err = Object.assign(new Error("ENOENT: no such file or directory, scandir 'c:\\Users\\someone\\x'"), { code: 'FileNotFound' })
    expect(fileProblem(err)).toBe('not found')
    expect(fileProblem(Object.assign(new Error('/home/someone/x'), { code: 'NoPermissions' }))).toBe('no permission')
    expect(fileProblem(new Error('/home/someone/x'))).toBe('could not be read')
    expect(fileProblem(null)).toBe('could not be read')
  })
})

describe('bytesToBase64', () => {
  it('matches the standard encoding, past one chunk', () => {
    const bytes = new Uint8Array(70000).map((_, i) => (i * 7) % 256)
    expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'))
    expect(bytesToBase64(new Uint8Array())).toBe('')
  })
})
