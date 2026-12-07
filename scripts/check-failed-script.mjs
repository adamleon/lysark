// usage: node scripts/check-failed-script.mjs
//
// Engine CI's check of a course script that fails (docs/course-scripts.md, "A script that
// fails"; the author's answer 6, 2026-12-04). It copies the fixture course test/failing-course,
// whose script `faulty` throws where its slide says, builds its lectures failed-script,
// failed-script-last and failed-script-at-first with this checkout, opens the file in Chromium as
// a student does, and requires:
//
// - each slide shown with its text, and the deck going on past a script that fails as its slide
//   goes, one that fails in a frame, one that fails at a reveal step, and one that fails as it
//   starts; the script stopped (nothing of it running), and each error said once, as an uncaught
//   one is, naming the script;
// - the deck keeping the first script error, with its slide (scripts.failure), and not a later one;
// - lysark check failing the lecture, naming the script that fails at a reveal step, which only
//   stepping finds (the PDF never steps); and failing failed-script-at-first, whose script fails
//   only as its slide, the lecture's last, is left from its first reveal step, as ← leaves it in
//   class, which the check's pass back over the lecture never enters;
// - lysark pdf stopping on the first, naming the script's slide, and writing no PDF: for a script
//   that failed as it was stopped, the slide before the one being made; and in failed-script-last,
//   a script that fails in a frame of the last slide, which the export finds after its picture.
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline } from './check-offline.mjs'
import { exportPdf } from './export-pdf.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
/** what the deck says of the script failing `when` (src/features/scripts.ts, ScriptError) */
const said = (when, what) => `the script 'faulty' failed ${when}: Error: told to fail ${what}`
const STOP = said('as it was stopped', 'stop')
const FRAME = said('in a frame', 'frame')
const REVEAL = said('at a reveal step', 'reveal')
const START = said('as it was started', 'start')
const STOP_AT_FIRST = said('as it was stopped', 'stop-at-first')

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-failed-script', what)
  }
}

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-failing-'))
const file = join(course, 'dist', 'failed-script.html')
const last = join(course, 'dist', 'failed-script-last.html')
const atFirst = join(course, 'dist', 'failed-script-at-first.html')
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  await buildLecture(resolveLecture('failed-script', course), file, { quiet: true })
  await buildLecture(resolveLecture('failed-script-last', course), last, { quiet: true })
  await buildLecture(resolveLecture('failed-script-at-first', course), atFirst, { quiet: true })

  const browser = await launchChromium()
  try {
    /** the lecture, opened from disk, with the errors it tells, and the console's */
    const open = async () => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(`console: ${m.text()}`)
      })
      await page.goto(pathToFileURL(file).href)
      await page.waitForFunction(() => !!window.__lysark, null, { timeout: 30_000 })
      return { page, errors }
    }
    /** goes to slide `id`, waits until it is entered and its text faded in, then for a few frames */
    const go = async (page, id) => {
      await page.evaluate((id) => {
        const L = window.__lysark
        L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === id), 'forward')
      }, id)
      await page.waitForFunction(
        (id) =>
          window.__lysark.engine.current.id === id &&
          !window.__lysark.engine.entering &&
          !window.__lysark.sceneManager.busy &&
          // the text swaps in after the slide before fades out (Overlay.show)
          !!document.querySelector('.slide-content.shown'),
        id,
        { timeout: 30_000 },
      )
      await page.waitForTimeout(300)
    }
    /** what the page shows, the script running, and the script error the deck keeps, with its slide from 0 */
    const state = (page) =>
      page.evaluate(() => {
        const L = window.__lysark
        const failure = L.scripts.failure
        return {
          heading: document.querySelector('.slide-content.shown h2, .slide-content.shown h1')?.textContent ?? null,
          // the paragraphs shown: those in a reveal step only once the step is (Overlay.setVisibleChunks)
          visible: [...document.querySelectorAll('.slide-content.shown p')].filter((p) => p.closest('.fragment')?.classList.contains('visible') ?? true).length,
          running: L.scripts.running,
          failure: failure ? { message: failure.message, slide: L.engine.indexOf(failure.slide) } : null,
          ticking: L.isTicking(),
        }
      })
    const json = (x) => JSON.stringify(x)

    // a script that fails as its slide goes
    {
      const { page, errors } = await open()
      await go(page, 'stop')
      const before = await state(page)
      expect(
        before.heading === 'Fails as it is stopped' && before.running === 'faulty' && before.failure === null,
        `the slide is shown, its script running, and the deck has no script error yet (${json(before)})`,
      )
      await go(page, 'after-stop')
      const after = await state(page)
      expect(
        after.heading === 'After it' && after.running === null && after.failure?.message === STOP && after.failure?.slide === 1,
        `as it goes, the next slide is shown, and the deck keeps the error with the script's slide, the one before (${json(after)})`,
      )
      expect(json(errors) === json([STOP]), `the error is said once, as an uncaught one is (${json(errors)})`)
      await page.close()
    }

    // a script that fails in a frame, then one at a reveal step, then one as it starts
    {
      const { page, errors } = await open()
      await go(page, 'frame')
      const frame = await state(page)
      expect(
        frame.heading === 'Fails in a frame' && frame.running === null && frame.ticking,
        `the slide stays shown, the script is stopped, and the frames go on (${json(frame)})`,
      )
      expect(frame.failure?.message === FRAME && frame.failure?.slide === 3, `the deck keeps the frame's error, with its slide (${json(frame.failure)})`)
      await go(page, 'reveal')
      const entered = await state(page)
      expect(entered.running === 'faulty', `the next slide's script starts afresh (${json(entered)})`)
      await page.evaluate(() => window.__lysark.engine.next())
      await page.waitForTimeout(300)
      const revealed = await state(page)
      expect(
        revealed.heading === 'Fails at a reveal step' && revealed.visible === 1 && revealed.running === null,
        `at the reveal step, its text is shown and the script is stopped (${json(revealed)})`,
      )
      expect(revealed.failure?.message === FRAME && revealed.failure?.slide === 3, `the deck still keeps the first error, not the later one (${json(revealed.failure)})`)
      await go(page, 'start')
      const start = await state(page)
      expect(start.heading === 'Fails as it is started' && start.running === null, `a slide whose script fails as it starts is shown, the script stopped (${json(start)})`)
      await go(page, 'end')
      const end = await state(page)
      expect(end.heading === 'Without a scene, after them', `and the deck goes on to the slide after them (${json(end)})`)
      expect(json(errors) === json([FRAME, REVEAL, START]), `each error is said once, though the frame's came in a frame of many (${json(errors)})`)
      await page.close()
    }

    // a script that fails as it starts, first
    {
      const { page, errors } = await open()
      await go(page, 'start')
      const start = await state(page)
      expect(
        start.heading === 'Fails as it is started' && start.failure?.message === START && start.failure?.slide === 5,
        `the slide is shown, and the deck keeps its error with its slide (${json(start)})`,
      )
      expect(json(errors) === json([START]), `the error is said once (${json(errors)})`)
      await page.close()
    }
  } finally {
    await browser.close()
  }

  const report = await checkOffline(file)
  expect(
    !report.ok && report.lines.some((line) => line.includes(`pageerror: ${REVEAL}`)),
    `lysark check fails the lecture, naming the script that fails at a reveal step (${report.lines.filter((l) => l.includes('pageerror')).join('; ')})`,
  )
  const atFirstReport = await checkOffline(atFirst)
  expect(
    !atFirstReport.ok && atFirstReport.problems.includes(`pageerror: ${STOP_AT_FIRST}`),
    `and the one whose script fails only as the last slide is left from its first step (${JSON.stringify(atFirstReport.problems)})`,
  )
  const pdf = await exportPdf(file, join(course, 'failed-script.pdf')).then(
    () => 'made',
    (error) => error.message,
  )
  expect(
    pdf === `slide 2: ${STOP}` && !existsSync(join(course, 'failed-script.pdf')),
    `the PDF export stops on the first, naming the script's slide, the one before the slide being made, and writes no PDF (${pdf})`,
  )
  const lastPdf = await exportPdf(last, join(course, 'failed-script-last.pdf')).then(
    () => 'made',
    (error) => error.message,
  )
  expect(
    lastPdf === `slide 2: ${FRAME}` && !existsSync(join(course, 'failed-script-last.pdf')),
    `and on a script that fails in a frame of the last slide, naming it, and writes no PDF (${lastPdf})`,
  )
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with a script that fails`)
  process.exit(1)
}
console.log('\nA script that fails is stopped, its slide stays shown, the deck goes on, and lysark check and lysark pdf stop on it, naming its slide.')
