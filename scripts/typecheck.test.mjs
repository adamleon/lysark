import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { NO_CODE, NOT_A_COURSE, namedVersions, TYPECHECK_PACKAGES, typecheck } from './typecheck.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
const scratch = mkdtempSync(join(tmpdir(), 'lysark-typecheck-'))
const links = []
afterAll(() => {
  // the links first, so removing the folder never reaches through one into the engine
  for (const link of links) unlinkSync(link)
  rmSync(scratch, { recursive: true, force: true })
})

/** `path` made a link to `target`, a junction on Windows, as npm makes a linked package */
function link(target, path) {
  mkdirSync(dirname(path), { recursive: true })
  symlinkSync(target, path, 'junction')
  links.push(path)
}

/**
 * A course in the scratch folder named `name`, with `files` (its path from the course: its text),
 * the engine installed in its node_modules, and typescript and @types/three of the engine's own
 * node_modules, which are the versions it names; `packages: false` leaves those two out, and
 * `versions` puts a package of that version in their place
 */
function course(name, files, { packages = true, versions = {} } = {}) {
  const root = join(scratch, name)
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name, private: true }))
  link(ENGINE, join(root, 'node_modules', 'lysark'))
  for (const pkg of TYPECHECK_PACKAGES) {
    const at = join(root, 'node_modules', ...pkg.split('/'))
    if (versions[pkg]) {
      mkdirSync(at, { recursive: true })
      writeFileSync(join(at, 'package.json'), JSON.stringify({ name: pkg, version: versions[pkg] }))
    } else if (packages) link(join(ENGINE, 'node_modules', ...pkg.split('/')), at)
  }
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), text)
  }
  return root
}

const check = (courseRoot) => typecheck({ courseRoot, engineRoot: ENGINE })

const RIGHT = "import { THREE } from 'lysark/api'\n\nexport const reach: number = new THREE.Vector3(0.4, 0.3, 0).length()\n"
const WRONG = "import { THREE } from 'lysark/api'\n\nexport const reach: number = new THREE.Vector3(0.4, 0.3, 0).lenght()\n"

describe('lysark typecheck (scripts/typecheck.mjs, docs/api.md)', () => {
  it('holds a course to the versions the engine names in its devDependencies', () => {
    const pkg = JSON.parse(readFileSync(join(ENGINE, 'package.json'), 'utf8'))
    const named = namedVersions(ENGINE)
    expect(Object.keys(named)).toEqual(['typescript', '@types/three'])
    for (const name of TYPECHECK_PACKAGES) {
      expect(named[name]).toMatch(/^\d+\.\d+\.\d+$/)
      expect(pkg.devDependencies[name]).toBe(named[name])
    }
  })

  it('checks lysark/ with tsconfig.course.json when the course has no tsconfig.json', () => {
    expect(check(course('right', { 'lysark/scenes/reach.ts': RIGHT, 'lysark/scenes/reach.yaml': 'joints: []\n' }))).toEqual({
      ok: true,
      lines: ['no mistakes found in 1 file in lysark/'],
    })
  }, 60_000)

  it('names each mistake as tsc does: the file, the line and what is wrong', () => {
    const report = check(course('wrong', { 'lysark/scenes/reach.ts': WRONG, 'lysark/widgets/fine.js': 'export const half = 0.5\n' }))
    expect(report.ok).toBe(false)
    expect(report.lines[0]).toMatch(/^lysark\/scenes\/reach\.ts\(3,61\): error TS2551: Property 'lenght' does not exist on type 'Vector3'\. Did you mean 'length'\?/)
    expect(report.lines.at(-1)).toBe('1 mistake found, checking 2 files in lysark/')
  }, 60_000)

  it("checks what a course's own tsconfig.json names, with its settings", () => {
    const tsconfig = JSON.stringify({ extends: 'lysark/tsconfig.course.json', include: ['code'] })
    const report = check(course('own', { 'tsconfig.json': tsconfig, 'code/reach.ts': WRONG, 'lysark/scenes/reach.ts': RIGHT }))
    expect(report.ok).toBe(false)
    expect(report.lines[0]).toMatch(/^code\/reach\.ts\(3,61\): error TS2551/)
    expect(report.lines.at(-1)).toBe('1 mistake found, checking 1 file')
    // its settings over the engine's: without strict, a parameter with no type is allowed
    const loose = JSON.stringify({ extends: 'lysark/tsconfig.course.json', include: ['code'], compilerOptions: { strict: false } })
    const untyped = 'export function half(x) {\n  return x / 2\n}\n'
    expect(check(course('strict', { 'tsconfig.json': tsconfig, 'code/half.ts': untyped })).lines[0]).toMatch(/error TS7006: Parameter 'x' implicitly has an 'any' type/)
    expect(check(course('loose', { 'tsconfig.json': loose, 'code/half.ts': untyped })).ok).toBe(true)
  }, 60_000)

  it('says each mistake in a tsconfig.json with its line, as tsc does, once', () => {
    const tsconfig = '{\n  "extends": "lysark/tsconfig.course.json",\n  "include": [lysark, "lysark"],\n  "compilerOptions": {\n    "stric": true\n  }\n}\n'
    const report = check(course('broken', { 'tsconfig.json': tsconfig, 'lysark/scenes/reach.ts': WRONG }))
    expect(report.ok).toBe(false)
    // the code it names checked too, as tsc goes on to, and all of it by file name, as tsc sorts it
    expect(report.lines).toEqual([
      "lysark/scenes/reach.ts(3,61): error TS2551: Property 'lenght' does not exist on type 'Vector3'. Did you mean 'length'?",
      "tsconfig.json(3,15): error TS5024: Compiler option 'include' requires a value of type string.",
      "tsconfig.json(5,5): error TS5025: Unknown compiler option 'stric'. Did you mean 'strict'?",
      '3 mistakes found, checking 1 file',
    ])
    // one that names nothing: tsc's TS18003, not a pass
    const empty = check(course('empty', { 'tsconfig.json': '{ "include": ["code"] }', 'lysark/scenes/reach.ts': RIGHT }))
    expect(empty.ok).toBe(false)
    expect(empty.lines[0]).toMatch(/^error TS18003: No inputs were found in config file/)
    // one that can't be read at all
    const unreadable = check(course('unreadable', { 'tsconfig.json/x.txt': '', 'lysark/scenes/reach.ts': RIGHT }))
    expect(unreadable.ok).toBe(false)
    expect(unreadable.lines.join('\n')).toMatch(/error TS50\d\d: .*tsconfig\.json/)
  }, 60_000)

  it('says only the syntax mistakes when there are any, as tsc holds back what follows from them', () => {
    const typo = 'export function half(x: number {\n  return x / 2\n}\n'
    const report = check(course('syntax', { 'lysark/scenes/half.ts': typo, 'lysark/scenes/reach.ts': WRONG }))
    expect(report.ok).toBe(false)
    expect(report.lines.every((line) => !/TS2551|TS7010|TS2300/.test(line))).toBe(true)
    expect(report.lines.filter((line) => /^lysark\/scenes\/half\.ts\(\d+,\d+\): error TS1\d{3}:/.test(line))).toHaveLength(4)
    expect(report.lines.at(-1)).toBe('4 mistakes found, checking 2 files in lysark/')
    // a type a setting names that isn't there holds back the code's
    const types = JSON.stringify({ extends: 'lysark/tsconfig.course.json', include: ['lysark'], compilerOptions: { types: ['three', 'nonexistent-types'] } })
    const missing = check(course('types', { 'tsconfig.json': types, 'lysark/scenes/reach.ts': WRONG }))
    expect(missing.lines[0]).toMatch(/^error TS2688: Cannot find type definition file for 'nonexistent-types'/)
    expect(missing.lines.at(-1)).toBe('1 mistake found, checking 1 file')
  }, 60_000)

  it("writes in colour when the course's tsconfig.json says pretty, or the command's caller asks", () => {
    const pretty = JSON.stringify({ extends: 'lysark/tsconfig.course.json', include: ['lysark'], compilerOptions: { pretty: true } })
    expect(check(course('pretty', { 'tsconfig.json': pretty, 'lysark/scenes/reach.ts': WRONG })).lines.join('\n')).toContain('\x1b[')
    const plain = course('plain', { 'lysark/scenes/reach.ts': WRONG })
    expect(check(plain).lines.join('\n')).not.toContain('\x1b[')
    expect(typecheck({ courseRoot: plain, engineRoot: ENGINE, pretty: true }).lines.join('\n')).toContain('\x1b[')
  }, 60_000)

  it("passes a course with no code of its own, which needs nothing installed, reading lysark/ as TypeScript's include does", () => {
    const nothing = { ok: true, lines: [NO_CODE] }
    const none = (name, files = {}) =>
      check(course(name, { 'lysark/scenes/arm.yaml': 'joints: []\n', 'lysark/custom.css': '', ...files }, { packages: false }))
    expect(none('none')).toEqual(nothing)
    // what the include leaves out: names starting with '.', the package folders, a minified file
    expect(none('dot', { 'lysark/.prettierrc.cjs': '', 'lysark/.cache/x.js': '' })).toEqual(nothing)
    expect(none('packages', { 'lysark/widgets/node_modules/x/index.js': '', 'lysark/bower_components/y.js': '' })).toEqual(nothing)
    expect(none('minified', { 'lysark/widgets/lib.min.js': '' })).toEqual(nothing)
    // a .d.ts is code it reads, so the packages are asked for
    expect(none('declared', { 'lysark/types/extra.d.ts': 'export {}\n' }).ok).toBe(false)
  })

  it('leaves it to TypeScript, once installed, whether a name in another case is code', () => {
    // TypeScript leaves out lib.MIN.js where it matches names in any case (Windows, macOS)
    const caseless = !createRequire(join(ENGINE, 'package.json'))('typescript').sys.useCaseSensitiveFileNames
    const root = course('upper', { 'lysark/widgets/lib.MIN.js': '' })
    expect(check(root)).toEqual({ ok: true, lines: [caseless ? NO_CODE : 'no mistakes found in 1 file in lysark/'] })
  }, 60_000)

  it('checks the code in a folder lysark/ links to, as TypeScript and the build follow it', () => {
    const shared = join(scratch, 'shared-scenes')
    mkdirSync(shared, { recursive: true })
    writeFileSync(join(shared, 'reach.ts'), WRONG)
    const root = course('linked', { 'lysark/course.yaml': '' })
    link(shared, join(root, 'lysark', 'scenes'))
    expect(check(root).lines.join('\n')).toMatch(/reach\.ts\(3,61\): error TS2551/)
    // a link back into the course is walked once, not forever
    link(root, join(root, 'lysark', 'course'))
    expect(check(root).ok).toBe(false)
  }, 60_000)

  it("refuses to run in a folder that isn't a course's, where it would find no code and pass", () => {
    const root = course(join('repo', 'inside'), { 'lysark/scenes/reach.ts': WRONG })
    const refused = { ok: false, lines: [NOT_A_COURSE] }
    // a folder inside it, with no package.json
    expect(check(join(root, 'lysark', 'scenes'))).toEqual(refused)
    // a workspace's above it, with a package.json but no lectures/ or lysark/
    writeFileSync(join(scratch, 'repo', 'package.json'), JSON.stringify({ name: 'repo', private: true, workspaces: ['inside'] }))
    expect(check(join(scratch, 'repo'))).toEqual(refused)
    // a course with lectures/ and no lysark/ is one, with no code
    expect(check(course('lectures-only', { 'lectures/intro/slides.md': '# Intro\n' }, { packages: false }))).toEqual({ ok: true, lines: [NO_CODE] })
  })

  it('finds the packages where Node does, in a folder above the course (a workspace)', () => {
    const root = course(join('workspace', 'course'), { 'lysark/scenes/reach.ts': WRONG }, { packages: false })
    for (const pkg of TYPECHECK_PACKAGES) link(join(ENGINE, 'node_modules', ...pkg.split('/')), join(scratch, 'workspace', 'node_modules', ...pkg.split('/')))
    expect(check(root).lines[0]).toMatch(/^lysark\/scenes\/reach\.ts\(3,61\): error TS2551/)
  }, 60_000)

  it('says the line to install TypeScript and three.js types at the named versions when they are missing or differ', () => {
    const named = namedVersions(ENGINE)
    const install = `  npm install --save-dev --save-exact typescript@${named.typescript} @types/three@${named['@types/three']}`
    const missing = check(course('missing', { 'lysark/scenes/reach.ts': RIGHT }, { packages: false }))
    expect(missing.ok).toBe(false)
    expect(missing.lines).toContain(`  typescript ${named.typescript}: not installed`)
    expect(missing.lines).toContain(`  @types/three ${named['@types/three']}: not installed`)
    expect(missing.lines.at(-1)).toBe(install)
    // one that differs: only it is named, and nothing is checked with it
    const older = check(course('older', { 'lysark/scenes/reach.ts': WRONG }, { versions: { '@types/three': '0.184.0' } }))
    expect(older.ok).toBe(false)
    expect(older.lines.filter((line) => line.startsWith('  ') && line !== install)).toEqual([`  @types/three ${named['@types/three']}: 0.184.0 is installed`])
    expect(older.lines.at(-1)).toBe(install)
    expect(older.lines.join('\n')).not.toMatch(/TS2551/)
  })

  it('is the lysark command, which fails when the code has a mistake', () => {
    const { NO_COLOR, FORCE_COLOR, GITHUB_ACTIONS, ...env } = process.env
    const run = (root, more = {}) =>
      spawnSync(process.execPath, [join(ENGINE, 'bin', 'lysark.mjs'), 'typecheck'], { cwd: root, encoding: 'utf8', env: { ...env, ...more } })
    const right = run(course('cli-right', { 'lysark/scenes/reach.ts': RIGHT }))
    expect(right.status).toBe(0)
    expect(right.stdout.trim()).toBe('no mistakes found in 1 file in lysark/')
    const wrongRoot = course('cli-wrong', { 'lysark/scenes/reach.ts': WRONG })
    const wrong = run(wrongRoot)
    expect(wrong.status).toBe(1)
    expect(wrong.stdout).toMatch(/lysark\/scenes\/reach\.ts\(3,61\): error TS2551/)
    expect(wrong.stdout).not.toContain('\x1b[')
    // in colour as tsc decides: FORCE_COLOR asks for it, NO_COLOR wins; the annotation never has it
    const coloured = run(wrongRoot, { FORCE_COLOR: '1', GITHUB_ACTIONS: 'true' })
    expect(coloured.stdout).toContain('\x1b[')
    expect(coloured.stdout.split('\n').find((line) => line.startsWith('::error '))).toMatch(/^::error title=lysark typecheck::[^\x1b]*TS2551[^\x1b]*$/)
    expect(run(wrongRoot, { FORCE_COLOR: '1', NO_COLOR: '1' }).stdout).not.toContain('\x1b[')
  }, 60_000)
})
