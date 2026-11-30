import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { courseSettings, coursePlugin } from './vite-plugin-course'
import { courseLanguage, INDEX_WORDS, writeIndex } from './scripts/site.mjs'
import { LANGUAGES } from './src/course/language.js'
import { readFileSync } from 'node:fs'

const made: string[] = []
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** a course folder with these files */
function course(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'lysark-course-'))
  made.push(root)
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const html = '<!doctype html>\n<html lang="en">\n<head></head><body></body></html>'
const transformHtml = (root: string): string => {
  const hook = coursePlugin({ courseRoot: root }).transformIndexHtml as (html: string) => string
  return hook(html)
}

describe("a course's lysark/ folder in the build", () => {
  it('gives the defaults without a course.yaml', () => {
    const root = course({})
    expect(courseSettings(root)).toEqual({ language: 'en' })
    expect(transformHtml(root)).toContain('<html lang="en">')
  })

  it("puts the course's language on the page", () => {
    const root = course({ 'lysark/course.yaml': 'language: nb\n' })
    expect(courseSettings(root)).toEqual({ language: 'nb' })
    expect(transformHtml(root)).toContain('<html lang="nb">')
  })

  it('fails the build on a mistake in course.yaml, naming the file and line', () => {
    const root = course({ 'lysark/course.yaml': 'language: nb\nlanguge: en\n' })
    expect(() => courseSettings(root)).toThrow("lysark/course.yaml, line 2: 'languge' isn't a course setting. Did you mean 'language'?")
    expect(() => transformHtml(root)).toThrow('lysark/course.yaml, line 2')
  })
})

describe("the course site's index page", () => {
  it("is in the course's language", () => {
    expect(courseLanguage(course({}))).toBe('en')
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: nb\n' }))).toBe('nb')
    // a file the build refuses: the lectures' build names the problem; the index stays English
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: no\n' }))).toBe('en')
    expect(courseLanguage(course({ 'lysark/course.yaml': 'language: [\n' }))).toBe('en')

    const out = course({})
    writeIndex(out, 'AIS2105', { lectures: { intro: { title: 'Intro', html: 'x', pdf: null } } }, 'nb')
    const page = readFileSync(join(out, 'index.html'), 'utf8')
    expect(page).toContain('<html lang="nb">')
    expect(page).toContain('>Åpne</a>')
    expect(page).toContain('>Last ned</a>')
    expect(page).toContain('PDF kommer')
  })

  it('has its words in every language the course setting accepts', () => {
    for (const language of LANGUAGES) expect(Object.keys(INDEX_WORDS[language]).sort()).toEqual(Object.keys(INDEX_WORDS.en).sort())
  })
})
