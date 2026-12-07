// Static PDF exporter (lysark-design.md §9c): drive a student file through every
// slide with Playwright, wait for each to settle (§5) with a generous fixed
// fallback, screenshot canvas + overlay at full resolution, and composite one
// page per slide. Loads the file over file:// — no server needed. The deck runs
// in the light print theme (lysark-v2.md step 2), so the PDF prints on white, and
// on the PDF's own clock (docs/pdf-clock.md), so every export makes the same pages.
import { PDFDocument } from 'pdf-lib'
import { pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { launchChromium } from './browser.mjs'

// full-resolution capture: CSS viewport × deviceScaleFactor = screenshot pixels
const VIEWPORT = { width: 1600, height: 900 }
const SCALE = 2
const MAX_SETTLE_MS = 4000 // §9c fallback, for a file built before the deck had its own clock (below): a slide whose motion never settles
// a slide's motion rests within 4 s of the deck's own time (PRINT_MAX_MS, src/engine/print-clock.ts),
// which runs as fast as the browser asks for frames: this long in real time, it has stopped
const MAX_REST_MS = 60000
const REVEAL_MS = 550 // let the overlay fade-in + anchor reveal finish after settle

export async function exportPdf(file, outFile, log = () => {}) {
  const htmlPath = resolve(file)
  if (!existsSync(htmlPath)) throw new Error(`${htmlPath} not found`)
  const fileUrl = pathToFileURL(htmlPath).href

  // The page's own pixels (its text, the CSS floor grid behind a slide without a scene) drawn by
  // the CPU, not the GPU: drawn by the GPU, which here is SwiftShader's, the floor grid's gradients
  // came out a colour level apart now and then, with what was drawn before, so two exports of
  // one deck could differ (docs/pdf-clock.md, "The page's own pixels"). The 3D scene is drawn by
  // WebGL as before
  const browser = await launchChromium({ args: ['--disable-gpu-rasterization'] })
  const shots = []
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: SCALE })
    // the light print theme (src/theme.ts): set before any of the deck's scripts run
    await page.addInitScript(() => {
      window.__LYSARK_THEME__ = 'print'
    })
    const pageErrors = []
    page.on('pageerror', (e) => pageErrors.push(e.message))
    try {
      await page.goto(fileUrl, { waitUntil: 'load' })
      await page.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })
    } catch (err) {
      throw new Error(`deck did not start: ${pageErrors[0] ?? String(err.message).split('\n')[0]}`)
    }

    const slideCount = await page.evaluate(() => window.__lysark.engine.slideCount)

    /** wait for the transition/fade to finish, then for settle (or the fallback). */
    const waitSlideReady = async () => {
      // the slide entered first: goTo returns before its targets are set, and
      // until then the motion still answers for the slide before, settled or not.
      // A slide that can't be entered (a feature throws) stops the export with
      // its number and why, not the slide before's picture. The wait is longer
      // than a build that waits may take (BUILD_TIMEOUT_MS, src/engine/scene-manager.ts);
      // a scene that takes longer, working or waiting, fails the export
      await page
        .waitForFunction(() => !window.__lysark.engine.entering && !window.__lysark.sceneManager.busy, null, {
          timeout: 30000,
        })
        .catch(async (err) => {
          const at = await page.evaluate(() => window.__lysark.engine.currentIndex + 1).catch(() => '?')
          const why = pageErrors.at(-1) ?? String(err.message).split('\n')[0]
          throw new Error(`slide ${at} was not entered within 30 s: ${why}`)
        })
      // a slide entered without a scene because one couldn't be put in place or
      // away (docs/course-scenes.md): its page would show the slide without it. The
      // error names the scene, which needn't be the slide's own
      const failed = await page.evaluate(() => {
        const L = window.__lysark
        return L.engine.failure ? { at: L.engine.currentIndex + 1, why: L.engine.failure.message } : null
      })
      if (failed) throw new Error(`slide ${failed.at}: ${failed.why}`)
      // the slide's motion at rest: the deck holds it once it has settled, or after 4 s of its
      // own time, the same in every export (docs/pdf-clock.md). A file built before the deck had
      // its own clock has no printClock, and is waited for as it was, on the wall clock
      if (await page.evaluate(() => !!window.__lysark.printClock)) {
        await page.waitForFunction(() => window.__lysark.printClock.held, null, { timeout: MAX_REST_MS }).catch(async () => {
          const at = await page.evaluate(() => window.__lysark.engine.currentIndex + 1).catch(() => '?')
          throw new Error(`slide ${at} didn't come to rest within ${MAX_REST_MS / 1000} s: the deck stopped drawing frames`)
        })
      } else {
        await page.evaluate(
          (maxMs) =>
            new Promise((res) => {
              const L = window.__lysark
              const t0 = Date.now()
              const check = () => (L.motion.settled() || Date.now() - t0 > maxMs ? res() : setTimeout(check, 32))
              check()
            }),
          MAX_SETTLE_MS,
        )
      }
      // a video's frame, or audio's note (docs/media.md), before the picture is
      // taken: once the slide is in place with as many as it has (a scene's
      // crossfade can hold it back), each loaded
      await page
        .waitForFunction(
          () => {
            const L = window.__lysark
            const want = (L.engine.current.fragments.join('').match(/data-lysark-media="/g) ?? []).length
            const placed = document.querySelectorAll('.slide-content.shown video, .slide-content.shown audio').length
            return document.querySelectorAll('.slide-content').length === 1 && placed === want && L.media?.settled() !== false
          },
          null,
          { timeout: 30000 },
        )
        .catch(() => log('a video or audio did not load within 30 s; the page shows it as it is'))
      await page.waitForTimeout(REVEAL_MS)
    }

    /**
     * Stops on a widget that failed (docs/course-widgets.md, "A widget that fails"), or a
     * course's script (docs/course-scripts.md, "A script that fails"): its page would be made
     * without it, or with it stopped, and one that failed as it was put away may leave what it
     * didn't stop running on the pages after. Asked after each slide's picture, so for every
     * slide, the last one too, an error up to its picture is found: the deck keeps the first
     * widget's and the first script's, each with its slide, which is the slide before when it
     * failed as it was put away; both are named when both failed, in the slides' order. A file
     * built before the engine kept the error has no overlay.failure (or scripts), and isn't stopped
     */
    const stopOnWidget = async () => {
      const failed = await page.evaluate(() => {
        const L = window.__lysark
        return [L.overlay.failure, L.scripts?.failure]
          .filter((failure) => !!failure)
          .map((failure) => {
            const at = L.engine.indexOf(failure.slide)
            return { at: (at >= 0 ? at : L.engine.currentIndex) + 1, why: failure.message }
          })
      })
      if (failed.length > 0) {
        throw new Error(failed.sort((a, b) => a.at - b.at).map(({ at, why }) => `slide ${at}: ${why}`).join('\n'))
      }
    }

    for (let i = 0; i < slideCount; i++) {
      // sequential nav so scene boundaries crossfade naturally; showAllFragments
      // gives each slide's complete end state, not its first reveal step
      await page.evaluate((n) => {
        if (n !== window.__lysark.engine.currentIndex) window.__lysark.engine.goTo(n, 'forward')
        window.__lysark.engine.showAllFragments()
      }, i)
      await waitSlideReady()
      shots.push(await page.screenshot({ type: 'png' }))
      await stopOnWidget()
      log(`slide ${i + 1}/${slideCount}`)
    }
  } finally {
    await browser.close()
  }

  // one page per slide, sized to the screenshot pixels (full-bleed); without the dates pdf-lib
  // would stamp it with, so the same pages make the same file
  const pdf = await PDFDocument.create({ updateMetadata: false })
  for (const png of shots) {
    const img = await pdf.embedPng(png)
    const pageDoc = pdf.addPage([img.width, img.height])
    pageDoc.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height })
  }
  mkdirSync(dirname(resolve(outFile)), { recursive: true })
  writeFileSync(outFile, await pdf.save())
  return shots.length
}
