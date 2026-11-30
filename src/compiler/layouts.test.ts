import { describe, expect, it } from 'vitest'
import { compileSlides } from './compile-slides'

/** the pieces of each reveal step: [column, text] in order */
function pieces(html: string): Array<[number, string]> {
  return [...html.matchAll(/<div class="slide-piece" data-column="(\d+)">([\s\S]*?)<\/div>/g)].map((m) => [
    Number(m[1]),
    m[2].replace(/<[^>]+>/g, '').trim(),
  ])
}

describe('layout:', () => {
  it('takes the four layouts, and panel without one', () => {
    const slides = compileSlides(
      '---\nlayout: center\n---\na\n---\nlayout: graph\n---\nb\n---\nlayout: panel\n---\nc\n---\nlayout: split\n---\ns\n---\nid: d\n---\nd',
    )
    expect(slides.map((s) => s.layout)).toEqual(['center', 'graph', 'panel', 'split', 'panel'])
  })

  it('refuses a layout that is not one, at its line, with a guess', () => {
    expect(() => compileSlides('---\nid: a\n---\nx\n---\nid: b\nlayout: centre\n---\ny')).toThrow(
      "slides.md, line 7: slide 2 has layout: centre, which isn't a layout. Did you mean 'center'? The layouts are: panel, center, graph, split.",
    )
    expect(() => compileSlides('---\nlayout: 3\n---\nx')).toThrow(/slide 1 has layout: 3, which isn't a layout\. The layouts are/)
  })
})

describe('columns', () => {
  it('a slide without a column line is as before', () => {
    const [slide] = compileSlides('---\nid: a\n---\n# T\n\nx\n<!-- pause -->\ny')
    expect(slide.columns).toBeUndefined()
    expect(slide.fragments).toHaveLength(2)
    expect(slide.fragments[0]).not.toContain('slide-piece')
  })

  it('each column line starts the next column; the text before the first spans the slide', () => {
    const [slide] = compileSlides('---\nid: a\n---\n# Title\n<!-- column -->\nleft\n<!-- column -->\nright')
    expect(slide.columns).toBe(2)
    expect(slide.fragments).toHaveLength(1)
    expect(pieces(slide.fragments[0])).toEqual([
      [0, 'Title'],
      [1, 'left'],
      [2, 'right'],
    ])
  })

  it('pause lines make the reveal steps, in reading order: down a column, then the next', () => {
    const src = '---\nid: a\n---\n# T\n<!-- column -->\nl1\n<!-- pause -->\nl2\n<!-- column -->\nr1\n<!-- pause -->\nr2'
    const [slide] = compileSlides(src)
    expect(slide.columns).toBe(2)
    expect(slide.fragments.map(pieces)).toEqual([
      [
        [0, 'T'],
        [1, 'l1'],
      ],
      [
        [1, 'l2'],
        [2, 'r1'],
      ],
      [[2, 'r2']],
    ])
  })

  it('a slide may start with a column, and has no spanning text then', () => {
    const [slide] = compileSlides('---\nid: a\n---\n<!-- column -->\nleft\n<!-- column -->\nright')
    expect(pieces(slide.fragments[0])).toEqual([
      [1, 'left'],
      [2, 'right'],
    ])
  })

  it('ignores column and pause lines inside code blocks', () => {
    const [slide] = compileSlides('---\nid: a\n---\nx\n\n```\n<!-- column -->\n<!-- pause -->\n```\n')
    expect(slide.columns).toBeUndefined()
    expect(slide.fragments).toHaveLength(1)
    expect(slide.fragments[0]).toContain('&lt;!-- column --&gt;')
  })

  it('images in a column are built in, as anywhere else', () => {
    const [slide] = compileSlides('---\nid: a\n---\n<!-- column -->\n![a](a.png)\n<!-- column -->\nright')
    expect(slide.fragments[0]).not.toContain('a.png')
  })
})
