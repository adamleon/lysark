// usage: node scripts/check-failed-widget.mjs
//
// Engine CI's check of a course widget that fails (docs/course-widgets.md, "A widget that
// fails"). It copies the fixture course test/failing-course, whose widget `faulty` throws where
// its slide says, builds its lecture failed-widget with this checkout, opens the file in Chromium
// as a student does, and requires:
//
// - each slide shown with its text, and the deck going on past a widget that fails as its slide
//   goes, one that fails in each frame (shown, as it was), and one that fails as it is built (left
//   out); each error said once, as an uncaught one is;
// - the deck keeping the first widget error, with its widget's slide (overlay.failure), and not a
//   later one;
// - lysark pdf stopping on it, naming the widget's slide, and writing no PDF: for a widget that
//   failed as it was put away, the slide before the one being made; and in failed-widget-last, a
//   widget that fails in each frame of the last slide, which the export finds after its picture;
// - and lysark pdf making the PDF of a lecture whose widget doesn't fail (left-nothing's clock).
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { exportPdf } from './export-pdf.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
/** what the deck says of the widget failing `when` (src/overlay/overlay.ts, WidgetError) */
const said = (when, what) => `the widget 'faulty' failed ${when}: Error: told to fail ${what}`
const AWAY = said('as it was put away', 'away')
const FRAME = said('in a frame', 'frame')
const BUILT = said('as it was built', 'built')

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-failed-widget', what)
  }
}

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-failing-'))
const file = join(course, 'dist', 'failed-widget.html')
const last = join(course, 'dist', 'failed-widget-last.html')
const tidy = join(course, 'dist', 'left-nothing.html')
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  await buildLecture(resolveLecture('failed-widget', course), file, { quiet: true })
  await buildLecture(resolveLecture('failed-widget-last', course), last, { quiet: true })
  await buildLecture(resolveLecture('left-nothing', course), tidy, { quiet: true })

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
    /** goes to slide `id`, waits until it is entered and its text faded in, then for its widgets' frames */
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
    /** what the page shows, and the widget error the deck keeps, with its slide from 0 */
    const state = (page) =>
      page.evaluate(() => {
        const L = window.__lysark
        const failure = L.overlay.failure
        return {
          heading: document.querySelector('.slide-content.shown h2, .slide-content.shown h1')?.textContent ?? null,
          widgets: document.querySelectorAll('.slide-content.shown .faulty').length,
          failure: failure ? { message: failure.message, slide: L.engine.indexOf(failure.slide) } : null,
          ticking: L.isTicking(),
        }
      })
    const json = (x) => JSON.stringify(x)

    // a widget that fails as its slide goes
    {
      const { page, errors } = await open()
      await go(page, 'away')
      const before = await state(page)
      expect(
        before.heading === 'Fails as it is put away' && before.widgets === 1 && before.failure === null,
        `the slide is shown with its widget, and the deck has no widget error yet (${json(before)})`,
      )
      await go(page, 'after-away')
      const after = await state(page)
      expect(
        after.heading === 'After it' && after.failure?.message === AWAY && after.failure?.slide === 1,
        `as it goes, the next slide is shown, and the deck keeps the error with the widget's slide, the one before (${json(after)})`,
      )
      expect(json(errors) === json([AWAY]), `the error is said once, as an uncaught one is (${json(errors)})`)
      await page.close()
    }

    // a widget that fails in each frame, then one that fails as it is built
    {
      const { page, errors } = await open()
      await go(page, 'frame')
      const frame = await state(page)
      expect(
        frame.heading === 'Fails in a frame' && frame.widgets === 1 && frame.ticking,
        `the slide is shown with its widget, and the frames go on (${json(frame)})`,
      )
      expect(
        frame.failure?.message === FRAME && frame.failure?.slide === 3,
        `the deck keeps the frame's error, with its slide (${json(frame.failure)})`,
      )
      await go(page, 'built')
      const built = await state(page)
      expect(
        built.heading === 'Fails as it is built' && built.widgets === 0,
        `the next slide is shown without the widget that failed as it was built (${json(built)})`,
      )
      expect(
        built.failure?.message === FRAME && built.failure?.slide === 3,
        `the deck still keeps the first error, not the later one (${json(built.failure)})`,
      )
      await go(page, 'end')
      const end = await state(page)
      expect(end.heading === 'Without a scene, after them', `and goes on to the slide after them (${json(end)})`)
      expect(
        json(errors) === json([FRAME, BUILT]),
        `each error is said once, though the frame's came in every frame (${json(errors)})`,
      )
      await page.close()
    }

    // a widget that fails as it is built, first
    {
      const { page, errors } = await open()
      await go(page, 'built')
      const built = await state(page)
      expect(
        built.heading === 'Fails as it is built' &&
          built.widgets === 0 &&
          built.failure?.message === BUILT &&
          built.failure?.slide === 4,
        `the slide is shown without it, and the deck keeps its error with its slide (${json(built)})`,
      )
      expect(json(errors) === json([BUILT]), `the error is said once (${json(errors)})`)
      await page.close()
    }
  } finally {
    await browser.close()
  }

  const pdf = await exportPdf(file, join(course, 'failed-widget.pdf')).then(
    () => 'made',
    (error) => error.message,
  )
  expect(
    pdf === `slide 2: ${AWAY}` && !existsSync(join(course, 'failed-widget.pdf')),
    `the PDF export stops on the first, naming the widget's slide, the one before the slide being made, and writes no PDF (${pdf})`,
  )
  const lastPdf = await exportPdf(last, join(course, 'failed-widget-last.pdf')).then(
    () => 'made',
    (error) => error.message,
  )
  expect(
    lastPdf === `slide 2: ${FRAME}` && !existsSync(join(course, 'failed-widget-last.pdf')),
    `and on a widget that fails in each frame of the last slide, naming it, and writes no PDF (${lastPdf})`,
  )
  const made = await exportPdf(tidy, join(course, 'left-nothing.pdf')).then(
    (pages) => `${pages} pages`,
    (error) => error.message,
  )
  expect(made === '3 pages', `the PDF of a lecture whose widget doesn't fail is made (${made})`)
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with a widget that fails`)
  process.exit(1)
}
console.log('\nA widget that fails is left out or stopped, the deck goes on, and lysark pdf stops on it, naming its slide.')
