import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { readCourseSettings } from './src/course/course-settings'
import { deckModuleCode } from './vite-plugin-lecture'

/**
 * The course template, `template/` (docs/template.md): the files a new course starts from,
 * which the author copies into the template repo at each release. These tests hold it to the
 * engine it ships with, so a release that forgets it, or a change to the engine that breaks
 * it, fails here rather than in a new lecturer's first publish.
 */

const ROOT = dirname(fileURLToPath(import.meta.url))
const TEMPLATE = join(ROOT, 'template')
const read = (path: string): string => readFileSync(join(ROOT, path), 'utf8')
const engine = JSON.parse(read('package.json')) as { version: string }

describe('the template', () => {
  const pkg = JSON.parse(read('template/package.json')) as Record<string, unknown>

  it("pins the engine's own version, which a release moves with it", () => {
    expect((pkg.dependencies as Record<string, string>).lysark).toBe(`github:adamleon/lysark#v${engine.version}`)
  })

  it('has the fields a course needs and no homepage, which each course sets itself', () => {
    expect(pkg.private).toBe(true)
    expect(pkg.type).toBe('module')
    expect(typeof pkg.description).toBe('string')
    expect(pkg).not.toHaveProperty('homepage')
    expect(pkg.scripts).toEqual({ dev: 'lysark dev', build: 'lysark build' })
  })

  it('has settings the engine reads, the language among them, which a new course sets', () => {
    const text = read('template/lysark/course.yaml')
    expect(parse(text)).toEqual({ language: 'en' })
    expect(readCourseSettings(text).language).toBe('en')
  })

  it('has lectures the build takes: they compile, and name scenes the engine has', () => {
    const lectures = readdirSync(join(TEMPLATE, 'lectures'))
    expect(lectures.length).toBeGreaterThan(0)
    // the build's own step (vite-plugin-lecture.ts), which also says a scene it doesn't know
    for (const name of lectures) expect(() => deckModuleCode(ROOT, join(TEMPLATE, 'lectures', name), TEMPLATE), name).not.toThrow()
  })
})

describe("the template's workflows", () => {
  // what bin/lysark.mjs answers to: a workflow a course keeps forever must call only these
  const commands = [...read('bin/lysark.mjs').matchAll(/^\s*case '([a-z-]+)':/gm)].map((m) => m[1])
  const site = read('scripts/site.mjs')

  for (const file of ['build.yml', 'update-engine.yml']) {
    const text = read(`template/.github/workflows/${file}`)
    const steps = Object.values(parse(text).jobs as Record<string, { steps: { run?: string; with?: Record<string, unknown> }[] }>)
      .flatMap((job) => job.steps)

    it(`${file} parses, and runs Node 24`, () => {
      const nodes = steps.filter((s) => s.with?.['node-version'] !== undefined).map((s) => s.with!['node-version'])
      expect(nodes.length).toBeGreaterThan(0)
      expect(new Set(nodes)).toEqual(new Set([24]))
    })

    it(`${file} calls only lysark commands the engine has`, () => {
      const called = steps.flatMap((s) => [...(s.run ?? '').matchAll(/npx lysark ([a-z-]+)/g)].map((m) => m[1]))
      for (const command of called) expect(commands, command).toContain(command)
    })
  }

  it("reads only state that 'lysark site' writes", () => {
    const build = read('template/.github/workflows/build.yml')
    const fields = [...build.matchAll(/jq '\.(\w+)/g)].map((m) => m[1])
    expect(fields).toEqual(['pdfTodo'])
    for (const field of fields) expect(site).toMatch(new RegExp(`\\b${field}:`))
    expect(build).toContain('lysark-state.json')
    expect(site).toContain("'lysark-state.json'")
  })
})

/** GitHub's anchor for a heading: lower case, marks dropped, spaces to hyphens */
const slug = (heading: string): string =>
  heading
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-')

const anchorsOf = (file: string): Set<string> => {
  const seen = new Map<string, number>()
  const anchors = new Set<string>()
  let inCode = false
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    if (line.startsWith('```')) inCode = !inCode
    const heading = !inCode && /^#{1,6}\s+(.*)$/.exec(line)
    if (!heading) continue
    const base = slug(heading[1])
    const n = seen.get(base) ?? 0
    anchors.add(n === 0 ? base : `${base}-${n}`)
    seen.set(base, n + 1)
  }
  return anchors
}

const ENGINE = 'https://github.com/adamleon/lysark'

/** where a link in `from` points, as a file in this repo and an anchor, or nothing for another site */
const target = (from: string, link: string): { file: string; anchor: string } | undefined => {
  const [path, anchor = ''] = link.split('#')
  if (link.startsWith(`${ENGINE}/blob/main/`)) return { file: join(ROOT, path.slice(`${ENGINE}/blob/main/`.length)), anchor }
  if (path === ENGINE) return { file: join(ROOT, 'README.md'), anchor }
  if (/^[a-z]+:/.test(link)) return undefined
  return { file: path ? normalize(join(dirname(from), path)) : from, anchor }
}

describe('links', () => {
  // the template's own files, and the engine's README a template course links to
  for (const file of ['template/README.md', 'template/SETUP.md', 'README.md']) {
    it(`in ${file} point at files and headings that exist`, () => {
      const from = join(ROOT, file)
      const text = readFileSync(from, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '')
      for (const [, link] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const to = target(from, link)
        if (!to) continue
        // a course is the template's folder alone: a relative link out of it reaches nothing there
        if (file.startsWith('template/') && !/^[a-z]+:/.test(link)) expect(relative(TEMPLATE, to.file).startsWith('..'), `${link} leaves template/`).toBe(false)
        expect(existsSync(to.file), link).toBe(true)
        if (to.anchor && to.file.endsWith('.md')) expect([...anchorsOf(to.file)], link).toContain(to.anchor)
      }
    })
  }

  it('from the template into the engine name only its main branch', () => {
    for (const file of ['template/README.md', 'template/SETUP.md']) {
      for (const [, link] of read(file).matchAll(/\]\((https:\/\/github\.com\/adamleon\/lysark(?:[/#][^)\s]*)?)\)/g)) {
        // a file or folder on a tag or a commit: a course keeps the link long after the engine moves on
        expect(/\/(blob|tree|raw)\/(?!main\/)/.test(link), link).toBe(false)
      }
    }
  })
})
