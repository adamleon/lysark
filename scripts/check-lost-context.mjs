// usage: node scripts/check-lost-context.mjs
//
// Engine CI's check of what lysark check does when the browser loses the deck's WebGL context as it
// runs (docs/course-scenes.md, "Freed and counted"; docs/context-loss-proposal.md). First, in a page
// of its own with a stand-in for the deck: before the deck has started, every canvas's losses
// count; once it has, only the engine's canvas's, each with the slide it came on and whether three.js
// had drawn yet, read as it came, and its giving back. Then it copies the fixture course
// test/failing-course and builds its lecture lost-context, whose scene `blackout` loses the engine's
// context each time it is shown and gives it back, and requires lysark check to check it twice and
// fail it on the loss alone: the loss its one problem and first line, saying where each came in both
// runs, both GPU lines not checked, and the loss a warning annotation in GitHub Actions. Its
// lecture lost-at-start loses the context as three.js makes the deck's renderer, which keeps the
// deck from starting, and the check must see that loss too; and its lecture never-loads never
// finishes loading, and the check must come back from it. How the second run's verdict is made,
// scripts/check-offline.test.mjs tests with stand-in runs.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline, countGlObjects, whenLost } from './check-offline.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-lost-context', what)
  }
}

// which canvas's losses count: three canvases with a WebGL context each, the engine's between the
// others, as a course module's may come before the deck's and a scene's own after it, each lost and
// given back. Before the deck has started (no window.__lysark), the engine's and the one before it
// are lost, and both count; once it has, the engine's alone, the others lost again
{
  console.log('\nwhose losses count, in a page of its own:')
  const browser = await launchChromium()
  try {
    const page = await browser.newPage()
    await page.addInitScript(countGlObjects)
    await page.goto('data:text/html,<!doctype html><title>whose losses count</title>')
    const seen = await page.evaluate(async () => {
      // the stand-in deck's renderer, its frame count made anew as the context is given back, by a
      // listener added before the context is asked for, as three.js's are
      const renderer = { info: { render: { frame: 0 } } }
      const canvas = (engine) => {
        const el = document.body.appendChild(document.createElement('canvas'))
        // as three.js does, so the context can be given back
        el.addEventListener('webglcontextlost', (e) => e.preventDefault())
        if (engine) el.addEventListener('webglcontextrestored', () => (renderer.info = { render: { frame: 0 } }))
        const gl = el.getContext('webgl2')
        return { el, lose: gl.getExtension('WEBGL_lose_context') }
      }
      const before = canvas(false)
      const engine = canvas(true)
      const after = canvas(false)
      renderer.domElement = engine.el
      const loseAndGiveBack = async ({ el, lose }) => {
        const back = new Promise((resolve) => el.addEventListener('webglcontextrestored', resolve, { once: true }))
        el.addEventListener('webglcontextlost', () => setTimeout(() => lose.restoreContext(), 0), { once: true })
        lose.loseContext()
        await back
      }
      // as the page loads
      await loseAndGiveBack(engine)
      await loseAndGiveBack(before)
      const loading = window.__lysarkContextLosses()
      // the deck started, on slide 1, nothing drawn yet
      window.__lysark = { engine: { currentIndex: 0 }, sceneLayer: { renderer } }
      await loseAndGiveBack(before)
      await loseAndGiveBack(after)
      const others = window.__lysarkContextLosses()
      await loseAndGiveBack(engine)
      // on slide 5, drawn twice; then on slide 7, before three draws again after giving it back
      window.__lysark.engine.currentIndex = 4
      renderer.info.render.frame = 2
      await loseAndGiveBack(engine)
      window.__lysark.engine.currentIndex = 6
      await loseAndGiveBack(engine)
      // read after all of it, on slide 9: each loss's own slide is still said
      window.__lysark.engine.currentIndex = 8
      return { loading, others, after: window.__lysarkContextLosses() }
    })
    const loss = (slide, drawn) => [
      { lost: true, slide, drawn },
      { lost: false, slide, drawn },
    ]
    expect(
      JSON.stringify(seen.loading) === JSON.stringify([...loss(null, false), ...loss(null, false)]),
      `before the deck has started, both canvases lost count, with no slide (${JSON.stringify(seen.loading)})`,
    )
    expect(
      JSON.stringify(seen.others) === JSON.stringify(loss(null, false)),
      `once it has, the engine's canvas's alone, though the canvases before and after it are lost again (${JSON.stringify(seen.others)})`,
    )
    const all = [...loss(null, false), ...loss(0, false), ...loss(4, true), ...loss(6, true)]
    expect(
      JSON.stringify(seen.after) === JSON.stringify(all),
      `the engine's canvas's losses and givings back count, each with the slide it came on and whether three.js had drawn, kept once it had (${JSON.stringify(seen.after)})`,
    )
    const said = whenLost(seen.after)
    expect(
      said === 'as the page loaded, given back; on slide 1, before the deck drew anything in 3D, given back; on slide 5, given back; on slide 7, given back',
      `and are said so (${said})`,
    )
  } finally {
    await browser.close()
  }
}

/**
 * lysark check of `file`, as in GitHub Actions, with what it prints kept, not printed: a warning
 * annotation here would come in every run of engine CI, as these lectures lose their context on
 * purpose. Its report, and the warning annotations it would have made
 */
async function checkAsInActions(file) {
  const printed = []
  const { log } = console
  const wasActions = process.env.GITHUB_ACTIONS
  process.env.GITHUB_ACTIONS = 'true'
  console.log = (...args) => printed.push(args.join(' '))
  let report
  try {
    report = await checkOffline(file)
  } finally {
    console.log = log
    if (wasActions === undefined) delete process.env.GITHUB_ACTIONS
    else process.env.GITHUB_ACTIONS = wasActions
  }
  for (const line of report.lines) console.log(`   ${line}`)
  const warnings = printed.filter((l) => l.startsWith('::warning '))
  expect(
    warnings.length === 1 && warnings[0].startsWith(`::warning title=lysark check ${file.replace(/:/g, '%3A')}::WebGL context: lost in both runs`),
    `in GitHub Actions the loss is one warning annotation, titled with the file and saying the loss line (${warnings.map((l) => l.slice(0, 160)).join(' | ')})`,
  )
  return report
}

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-lost-context-'))
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  console.log('\nlost-context (blackout):')
  const file = join(course, 'dist', 'lost-context.html')
  await buildLecture(resolveLecture('lost-context', course), file, { quiet: true })
  const report = await checkAsInActions(file)

  // shown forward and backward in each run, each time lost and given back
  const twice = 'on slide 2, given back; on slide 2, given back'
  const loss = report.problems[0] ?? ''
  expect(!report.ok && report.contextLost === 2, `lysark check fails it, both its runs having lost the context (contextLost ${report.contextLost})`)
  expect(
    loss.startsWith(`WebGL context: lost in both runs of the check (the first ${twice}; the second ${twice}), so the GPU lines can't be checked — `),
    `its problem says where each loss came in both runs, and that each was given back (${loss})`,
  )
  expect(report.problems.length === 1 && report.lines[0] === loss, `the loss is its one problem, and its first line (${JSON.stringify(report.problems)})`)
  for (const line of [
    'GPU memory on slide 3 (no scene): not checked, as the WebGL context was lost in this run (the first line says when)',
    'WebGL objects left behind by the scenes: not checked, as the WebGL context was lost in this run (the first line says when)',
  ]) {
    expect(report.lines.includes(line), `and says: ${line}`)
  }
  for (const line of ['console errors: 0', 'uncaught exceptions: 0', 'external/network requests: 0', 'scenes as described: blackout yes']) {
    expect(report.lines.includes(line), `nothing else fails: ${line}`)
  }
  expect(!report.lines.some((l) => l.startsWith('  ')), 'no line under another (a console error, a page error, a request)')

  // lost as three.js makes the engine's renderer, which then throws: the deck never starts, and the
  // loss is seen all the same, on the one canvas there was
  console.log('\nlost-at-start (blackout-at-start):')
  const atStart = join(course, 'dist', 'lost-at-start.html')
  await buildLecture(resolveLecture('lost-at-start', course), atStart, { quiet: true })
  const started = await checkAsInActions(atStart)
  const never = 'as the page loaded, not given back'
  expect(!started.ok && started.contextLost === 2, `lysark check sees the loss in both its runs, though the deck never started (contextLost ${started.contextLost})`)
  expect(
    (started.problems[0] ?? '').startsWith(`WebGL context: lost in both runs of the check (the first ${never}; the second ${never})`),
    `its first problem says each run lost it as the page loaded (${started.problems[0]})`,
  )
  expect(
    started.problems[1] === "deck did not start: Cannot read properties of null (reading 'precision')",
    `then that the deck didn't start, three.js having read the shaders' precision from the lost context (${started.problems[1]})`,
  )

  // a page whose main thread never comes free: as the check reads the context's losses it waits for
  // the page a few seconds only, as page.evaluate has no timeout of its own
  console.log('\nnever-loads (endless):')
  const endless = join(course, 'dist', 'never-loads.html')
  await buildLecture(resolveLecture('never-loads', course), endless, { quiet: true })
  let watchdog
  const hung = new Promise((resolve) => (watchdog = setTimeout(() => resolve('hung'), 120000)))
  const looped = await Promise.race([checkOffline(endless), hung])
  clearTimeout(watchdog)
  if (looped === 'hung') {
    expect(false, 'lysark check comes back from a page that never finishes loading (no report after 120 s)')
  } else {
    for (const line of looped.lines) console.log(`   ${line}`)
    expect(
      !looped.ok && looped.contextLost === 0 && (looped.problems[0] ?? '').startsWith('deck did not start: page.goto: Timeout'),
      `lysark check comes back from a page that never finishes loading, failing it for a deck that didn't start (${looped.problems[0]})`,
    )
  }
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with a lost WebGL context`)
  // at once: a check that never came back holds its browser, which would keep this process alive
  process.exit(1)
}
console.log("\nlysark check notices a lost WebGL context on the engine's canvas alone, the deck started or not, checks the lecture again, and fails it on the loss alone when it comes again.")
