// usage: node scripts/check-template.mjs [--tgz <engine package>]
//
// The course template (template/, docs/template.md) made into a course the way a new lecturer
// makes one, with the engine installed as a course installs it, then run through what its
// README and its workflows run: the build script, lysark check, lysark typecheck and lysark dev,
// then the Publish lectures workflow's commands three times. The first publish finds no site (a
// server that answers 404, as Pages does before a course's first publish) and builds every
// lecture; site-pdf makes their PDFs; site-status passes. The second publish is served the first
// one's site and must find every lecture unchanged, copy it back byte for byte, and leave no PDF
// to make. In the third, the first lecture no longer builds: it must keep its published version
// and PDF, and site-status must fail the run.
//
// The live site is served at a path with no slash at its end, as Pages hands a project site's
// address to the workflow (configure-pages' base_url, https://<account>.github.io/<repo>).
//
// Without --tgz it packs this checkout first (npm pack). Engine CI passes the package its
// earlier step packed. Needs Chromium (npx playwright-core install chromium).
import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { ciError } from './ci-note.mjs'

const ENGINE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TEMPLATE = join(ENGINE_ROOT, 'template')
const windows = process.platform === 'win32'

// what a course's own .gitignore leaves out, and what lysark dev leaves in the engine's template/
const NOT_COPIED = new Set(['node_modules', 'dist', '_site', 'lysark-state.json'])

const tgzAt = process.argv.indexOf('--tgz')
const work = mkdtempSync(join(process.env.RUNNER_TEMP ?? tmpdir(), 'lysark-template-'))
const course = join(work, 'course')
const live = join(work, 'live')

/**
 * a command, run as a lecturer's terminal or the workflow runs it; resolves to its exit code and,
 * with `quiet`, what it printed, which then isn't printed. Asynchronous, as the site commands read
 * from a server in this process. The engine's own commit and branch are left out of its
 * environment: the course here has its own, and no origin for site-pdf to compare them with.
 */
function run(command, args, cwd = course, { quiet = false } = {}) {
  console.log(`\n$ ${[command, ...args].join(' ')}`)
  const env = { ...process.env }
  delete env.GITHUB_SHA
  delete env.GITHUB_REF
  const quoted = windows ? args.map((a) => (/[\s"]/.test(a) ? `"${a}"` : a)) : args
  return new Promise((done, fail) => {
    const child = spawn(command, quoted, { cwd, env, stdio: quiet ? ['ignore', 'pipe', 'pipe'] : 'inherit', shell: windows })
    let out = ''
    child.stdout?.on('data', (d) => (out += d))
    child.stderr?.on('data', (d) => (out += d))
    child.on('error', fail)
    child.on('exit', (code) => done({ code: code ?? 1, out }))
  })
}

async function must(command, args, cwd) {
  const { code } = await run(command, args, cwd)
  if (code !== 0) throw new Error(`${[command, ...args].join(' ')} exited with ${code}`)
}

// the course's commits, by no one, whatever this machine's git is set to
const git = (...args) =>
  must('git', ['-c', 'user.name=Lysark check', '-c', 'user.email=check@lysark.invalid', '-c', 'core.autocrlf=false', ...args])

/** a server for a course's live site at /course/: `dir`'s files, or a 404 for everything when dir is null */
function serve(dir) {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    const file = dir && path.startsWith('/course/') && resolve(dir, `.${path.slice('/course'.length)}`)
    const inside = file && (file === dir || file.startsWith(dir + sep))
    if (!inside || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200).end(readFileSync(file))
  })
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)))
}
// as configure-pages gives a project site's address: a path, and no slash at its end
const address = (server) => `http://127.0.0.1:${server.address().port}/course`

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const state = () => readJson(join(course, 'lysark-state.json'))
const versions = () => readJson(join(course, '_site', 'versions.json'))

const problems = []
const expect = (ok, problem) => {
  if (!ok) problems.push(problem)
  return ok
}

let pass = false
try {
  // the engine as a course gets it: a package, installed with npm
  let tgz
  if (tgzAt >= 0) {
    tgz = resolve(process.argv[tgzAt + 1])
  } else {
    await must('npm', ['pack', '--pack-destination', work], ENGINE_ROOT)
    tgz = join(work, readdirSync(work).find((f) => /^lysark-.*\.tgz$/.test(f)))
  }

  // the template's files, the hidden ones too, as a new course's first commit
  cpSync(TEMPLATE, course, { recursive: true, filter: (src) => !relative(TEMPLATE, src).split(sep).some((p) => NOT_COPIED.has(p)) })
  const lectures = readdirSync(join(course, 'lectures')).sort()
  console.log(`A course from template/ in ${course}, with lectures: ${lectures.join(', ')}`)
  await must('npm', ['install', '--omit=dev', '--no-audit', '--no-fund', tgz])
  await must('git', ['init', '-q', '-b', 'main'])
  await git('add', '-A')
  await git('commit', '-q', '-m', 'A course from the template')

  // what its README has a lecturer run: the build script, the offline check, the type check
  await must('npm', ['run', 'build'])
  for (const name of lectures) await must('npx', ['--no', 'lysark', 'check', `dist/${name}.html`])
  // no code and no tsconfig.json: passes with nothing installed (docs/api.md)
  await must('npx', ['--no', 'lysark', 'typecheck'])
  // npm run dev, with the engine where the course has it, in node_modules (vite.config.ts's
  // optimizeDeps): its first lecture opens with no error (scripts/check-dev.mjs)
  await must('node', ['node_modules/lysark/scripts/check-dev.mjs', `lectures/${lectures[0]}`])

  // its first publish: Pages has no site yet
  const nothing = await serve(null)
  try {
    await must('npx', ['--no', 'lysark', 'site', '--out', '_site', '--live', address(nothing)])
  } finally {
    nothing.close()
  }
  const first = state()
  expect(first.failed.length === 0, `the first publish failed: ${JSON.stringify(first.failed)}`)
  // the workflow's gate: jq '.pdfTodo | length'
  expect(isDeepStrictEqual([...first.pdfTodo].sort(), lectures), `the first publish left PDFs to make for ${first.pdfTodo}, not for every lecture`)
  for (const name of lectures) {
    const entry = versions().lectures[name]
    if (!expect(entry, `versions.json has no ${name}`)) continue
    expect(/^[0-9a-f]{16}$/.test(entry.html) && entry.pdf === null && entry.title, `versions.json's ${name} is ${JSON.stringify(entry)}`)
    expect(existsSync(join(course, '_site', `${name}.html`)), `_site/${name}.html is missing`)
  }
  expect(readFileSync(join(course, '_site', 'index.html'), 'utf8').includes(`${lectures[0]}.html`), "the index page doesn't link the first lecture")
  expect(existsSync(join(course, '_site', '_lysark', 'editor', 'index.html')), 'the editor runtime, _site/_lysark/editor/, is missing')

  // the workflow's second job: PDFs for what the first rebuilt, then the run's verdict
  await must('npx', ['--no', 'lysark', 'site-pdf'])
  for (const name of lectures) {
    const pdf = join(course, '_site', `${name}.pdf`)
    expect(existsSync(pdf) && readFileSync(pdf).subarray(0, 5).toString() === '%PDF-', `_site/${name}.pdf is missing or not a PDF`)
    const entry = versions().lectures[name]
    expect(entry && entry.pdf === entry.html, `versions.json's ${name} doesn't record its PDF: ${JSON.stringify(entry)}`)
  }
  expect(state().pdfTodo.length === 0, 'site-pdf left PDFs to make')
  await must('npx', ['--no', 'lysark', 'site-status'])

  // the next push, with nothing changed: the live site is the first publish's. Served from a copy
  // outside the course, as site empties --out before it copies anything back.
  cpSync(join(course, '_site'), live, { recursive: true })
  const published = await serve(live)
  try {
    await must('npx', ['--no', 'lysark', 'site', '--out', '_site', '--live', address(published)])
  } finally {
    published.close()
  }
  const second = state()
  expect(second.failed.length === 0, `the second publish failed: ${JSON.stringify(second.failed)}`)
  expect(second.pdfTodo.length === 0, `the second publish left PDFs to make for ${second.pdfTodo}`)
  for (const name of lectures) {
    expect(second.summary.includes(`= ${name}: unchanged`), `the second publish didn't find ${name} unchanged: ${second.summary.join('; ')}`)
    for (const file of [`${name}.html`, `${name}.pdf`]) {
      const copy = join(course, '_site', file)
      expect(existsSync(copy) && readFileSync(copy).equals(readFileSync(join(live, file))), `the second publish's ${file} isn't the live one`)
    }
  }
  expect(isDeepStrictEqual(versions(), readJson(join(live, 'versions.json'))), "the second publish's versions.json isn't the live one")
  expect(existsSync(join(course, '_site', '_lysark', 'editor', 'index.html')), "the second publish's editor runtime, _site/_lysark/editor/, is missing")
  await must('npx', ['--no', 'lysark', 'site-status'])

  // a push that breaks the first lecture: an image that isn't there stops its build (the
  // template's README, "Images"). The live site keeps what it had, and the run is red
  const broken = lectures[0]
  const slides = join(course, 'lectures', broken, 'slides.md')
  writeFileSync(slides, `${readFileSync(slides, 'utf8')}\n---\n\n![An image that isn't there](images/missing.png)\n`)
  await git('commit', '-q', '-a', '-m', 'A lecture that no longer builds')
  const stillPublished = await serve(live)
  try {
    await must('npx', ['--no', 'lysark', 'site', '--out', '_site', '--live', address(stillPublished)])
  } finally {
    stillPublished.close()
  }
  const third = state()
  expect(
    isDeepStrictEqual(third.failed.map((f) => [f.name, f.stage]), [[broken, 'html']]),
    `the third publish should fail ${broken} alone, at its html: ${JSON.stringify(third.failed)}`,
  )
  expect(third.summary.includes(`! ${broken}: FAILED, kept the previous version`), `the third publish didn't keep ${broken}'s previous version: ${third.summary.join('; ')}`)
  for (const file of [`${broken}.html`, `${broken}.pdf`]) {
    const copy = join(course, '_site', file)
    expect(existsSync(copy) && readFileSync(copy).equals(readFileSync(join(live, file))), `the third publish's ${file} isn't the live one`)
  }
  expect(isDeepStrictEqual(versions(), readJson(join(live, 'versions.json'))), "the third publish's versions.json isn't the live one")
  // quiet: its ::error line would put a failure among engine CI's annotations on a green run
  const status = await run('npx', ['--no', 'lysark', 'site-status'], course, { quiet: true })
  expect(status.code !== 0, 'site-status passed a publish in which a lecture failed')
  expect(status.out.includes(`::error title=${broken} (html)::`), `site-status didn't annotate ${broken}'s failure: ${status.out}`)

  pass = problems.length === 0
} catch (err) {
  problems.push(err.message)
}

if (pass) {
  console.log('\nThe template made a course that builds, checks, type-checks, opens in lysark dev, and publishes three times.')
  rmSync(work, { recursive: true, force: true })
} else {
  for (const p of problems) console.error(`check-template: ${p}`)
  console.error(`(the course is left in ${course})`)
  ciError('the course template (scripts/check-template.mjs)', problems.join('\n'))
  process.exitCode = 1
}
