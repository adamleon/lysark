// usage: node scripts/check-failed-scene.mjs
//
// Engine CI's check of a slide whose scene can't be put in place
// (docs/course-scenes.md, "A scene that fails"). It copies the fixture course
// test/failing-course, whose scene `broken` waits and then fails as it is
// built, builds its lecture with this checkout, opens the file in Chromium as a
// student does, and requires:
//
// - the slide shown without its scene: its text, no picture of the scene
//   before over it, the 3D view hidden, and a note saying the scene couldn't be
//   shown and why, naming the scene; the page's error says it too, and nothing
//   else on the slide fails: what needs the scene (its joint, camera, label,
//   slider and plot) is left out;
// - a slide without a scene after it, and the broken scene's next slide, which
//   fails at once (it isn't built again), and a slide of another scene after
//   them that shows it as usual, with no picture left over it;
// - a faster key that goes past the broken slide while its scene is being
//   built: the slide it goes to is shown as usual, with no note;
// - lysark check failing the file, naming the scene, and the PDF export
//   stopping on the slide, naming it too.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline } from './check-offline.mjs'
import { exportPdf } from './export-pdf.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')
const WHY = "scene 'broken' couldn't be built: the rope was never loaded"

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-failed-scene', what)
  }
}

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-failing-'))
const file = join(course, 'dist', 'failed-scene.html')
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  await buildLecture(resolveLecture('failed-scene', course), file, { quiet: true })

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
    /** goes to slide `id`, and waits until it is entered, its text faded in, and its scene in place (or not) */
    const go = async (page, id) => {
      await page.evaluate((id) => {
        const L = window.__lysark
        L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === id), 'forward')
      }, id)
      await settled(page, id)
    }
    /** waits until slide `id` is entered, its text faded in, and its scene in place (or not) */
    const settled = (page, id) =>
      page.waitForFunction(
        (id) =>
          window.__lysark.engine.current.id === id &&
          !window.__lysark.engine.entering &&
          !window.__lysark.sceneManager.busy &&
          // the text swaps in after the slide before fades out (Overlay.show)
          !!document.querySelector('.slide-content.shown'),
        id,
        { timeout: 30_000 },
      )
    /** what the page shows */
    const state = (page) =>
      page.evaluate(() => {
        const L = window.__lysark
        const note = document.querySelector('.scene-note')
        const canvas = L.sceneLayer.renderer.domElement
        return {
          heading: document.querySelector('.slide-content.shown h2, .slide-content.shown h1')?.textContent ?? null,
          note: note?.classList.contains('shown') ? note.textContent : null,
          failure: L.engine.failure?.message ?? null,
          pictures: document.querySelectorAll('.scene-snapshot').length,
          labels: document.querySelectorAll('.anchor-label').length,
          canvas: canvas.style.visibility,
          scene: L.sceneManager.activeSceneId ?? null,
        }
      })

    const { page, errors } = await open()
    await go(page, 'arm')
    await page.waitForTimeout(600)
    const arm = await state(page)
    expect(
      arm.scene === 'arm' && arm.canvas === 'visible' && arm.note === null && arm.labels === 1,
      `the arm is shown before, with its label (${JSON.stringify(arm)})`,
    )

    await go(page, 'broken')
    const broken = await state(page)
    expect(broken.heading === 'The broken scene', `the broken slide's text is shown (${broken.heading})`)
    expect(
      broken.note === `The 3D scene couldn't be shown${WHY}`,
      `a note on the slide says the scene couldn't be shown, and why (${JSON.stringify(broken.note)})`,
    )
    expect(
      broken.pictures === 0 && broken.canvas === 'hidden' && broken.scene === null && broken.labels === 0,
      `no picture of the arm over it, no 3D view, and no label of the scene (${JSON.stringify(broken)})`,
    )
    expect(broken.failure === WHY, `the deck says the slide's failure, for the PDF export (${broken.failure})`)
    // the presenter's overview (o) covers the note, as it covers the slide
    await page.keyboard.press('o')
    const covered = await page.evaluate(() => {
      // the note lets clicks through, so elementFromPoint would pass over it: for this look only, it doesn't
      const note = document.querySelector('.scene-note')
      note.style.pointerEvents = 'auto'
      const box = note.getBoundingClientRect()
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      note.style.pointerEvents = ''
      return { overview: !!top?.closest('.overview'), note: !!top?.closest('.scene-note') }
    })
    await page.keyboard.press('Escape')
    expect(covered.overview && !covered.note, `the presenter's overview covers the note (${JSON.stringify(covered)})`)
    await page.waitForTimeout(100)
    expect(
      errors.length === 1 && errors[0] === WHY,
      `the page's error names the scene, and nothing else on the slide fails (${JSON.stringify(errors)})`,
    )

    await go(page, 'plain')
    const plain = await state(page)
    expect(
      plain.heading === 'Without a scene' && plain.note === null && plain.failure === null && plain.canvas === 'hidden',
      `the slide after it, without a scene, has no note (${JSON.stringify(plain)})`,
    )

    // timed up to the failure, not the text's fade after it: built again, it would take 400 ms
    const took = await page.evaluate(
      () =>
        new Promise((done) => {
          const L = window.__lysark
          const t0 = performance.now()
          L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'broken-again'), 'forward')
          const look = () => (L.engine.failure ? done(Math.round(performance.now() - t0)) : setTimeout(look, 5))
          look()
        }),
    )
    await settled(page, 'broken-again')
    const again = await state(page)
    await page.waitForTimeout(100)
    expect(
      again.note === `The 3D scene couldn't be shown${WHY}` && took < 200 && errors.length === 2,
      `the broken scene's next slide fails at once, not built again (${took} ms, ${errors.length} errors)`,
    )

    await go(page, 'pendulum')
    await page.waitForTimeout(600)
    const after = await state(page)
    expect(
      after.scene === 'pendulum' && after.canvas === 'visible' && after.pictures === 0 && after.note === null && after.failure === null,
      `the pendulum is shown as usual after it, with no picture left over it (${JSON.stringify(after)})`,
    )
    await page.close()

    // a faster key, on past the broken slide while its scene is still being built
    const fresh = await open()
    await go(fresh.page, 'arm')
    await fresh.page.evaluate(() => {
      const L = window.__lysark
      L.engine.goTo(2, 'forward')
      setTimeout(() => L.engine.goTo(3, 'forward'), 50)
    })
    await fresh.page.waitForFunction(
      () =>
        window.__lysark.engine.current.id === 'plain' &&
        !window.__lysark.engine.entering &&
        !window.__lysark.sceneManager.busy &&
        !!document.querySelector('.slide-content.shown'),
      null,
      { timeout: 30_000 },
    )
    await fresh.page.waitForTimeout(600)
    const past = await state(fresh.page)
    expect(
      past.heading === 'Without a scene' && past.note === null && past.failure === null && past.pictures === 0 && past.canvas === 'hidden',
      `a key past the broken slide shows the slide it goes to as usual, with no picture of the arm left (${JSON.stringify(past)})`,
    )
    expect(fresh.errors.length === 1 && fresh.errors[0] === WHY, `the failure is still told (${JSON.stringify(fresh.errors)})`)
    await fresh.page.close()
  } finally {
    await browser.close()
  }

  const report = await checkOffline(file)
  expect(
    !report.ok && report.lines.some((line) => line.includes(`pageerror: ${WHY}`)),
    `lysark check fails the file, naming the scene (${report.lines.filter((l) => l.includes('pageerror')).join('; ')})`,
  )
  const pdf = await exportPdf(file, join(course, 'failed-scene.pdf')).then(
    () => 'made',
    (error) => error.message,
  )
  expect(pdf === `slide 3: ${WHY}`, `the PDF export stops on the slide, naming the scene (${pdf})`)
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with a scene that fails`)
  process.exit(1)
}
console.log("\nA slide whose scene can't be put in place is shown without it, and says why.")
