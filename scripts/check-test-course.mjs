// usage: node scripts/check-test-course.mjs <course-files.html> <editor-dir>
//
// Engine CI's check that a course's own files (lysark/: course.yaml,
// theme.yaml, custom.css; docs/course-files.md) reach what the course builds:
// the lecture of the engine's test course (test/course), on screen and in the
// PDF's colours, and the editor runtime built in that course. Run after
// `lysark build course-files` and `lysark editor-build` in a copy of the test
// course. Fails with a list of what is wrong.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'

const [lectureFile, editorDir] = process.argv.slice(2)
if (!lectureFile || !editorDir) {
  console.error('usage: node scripts/check-test-course.mjs <course-files.html> <editor-dir>')
  process.exit(2)
}

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) problems.push(what)
}

// the lecture, opened from disk as a student opens it
const browser = await launchChromium()
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL(resolve(lectureFile)).href)
  await page.waitForFunction(() => !!window.__lysark, null, { timeout: 30_000 })
  const lang = await page.evaluate(() => document.documentElement.lang)
  expect(lang === 'nb', `the lecture's <html lang> is the course's language, nb (got '${lang}')`)

  // the theme (lysark/theme.yaml) and custom.css, on the title slide
  const look = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const h1 = document.querySelector('.slide-content h1')
    const style = h1 ? getComputedStyle(h1) : null
    return {
      accent: root.getPropertyValue('--accent').trim(),
      accentRgb: root.getPropertyValue('--accent-rgb').trim(),
      plot1: root.getPropertyValue('--plot-1').trim(),
      headings: style?.fontFamily ?? '',
      letterSpacing: style?.letterSpacing ?? '',
      mark: h1 ? getComputedStyle(h1, '::after').backgroundImage : '',
    }
  })
  expect(look.accent === '#0b6bcb' && look.accentRgb === '11, 107, 203', `the theme's accent is the deck's (got ${look.accent}, ${look.accentRgb})`)
  expect(look.plot1 === '#654321', `custom.css's plot-1 wins over the theme's (got ${look.plot1})`)
  expect(/^Georgia/.test(look.headings), `headings are in the theme's font (got ${look.headings})`)
  expect(look.letterSpacing !== 'normal' && look.letterSpacing !== '0px', `custom.css's rule is used (letter-spacing ${look.letterSpacing})`)
  expect(look.mark.startsWith('url("data:image/svg+xml'), `custom.css's image is built into the file (got ${look.mark.slice(0, 40)}…)`)

  // the course logo (lysark/logo.svg): built in, in the lower right corner, the counter to its left
  await page.waitForFunction(() => document.querySelector('.course-logo')?.complete, null, { timeout: 10_000 }).catch(() => {})
  const corner = await page.evaluate(() => {
    const logo = document.querySelector('.course-logo')
    const counter = document.querySelector('.deck-counter')
    if (!logo || !counter) return null
    const l = logo.getBoundingClientRect()
    const c = counter.getBoundingClientRect()
    return { src: logo.getAttribute('src') ?? '', logo: [l.left, l.right, l.top, l.bottom], counter: [c.left, c.right, c.top, c.bottom], w: innerWidth, h: innerHeight }
  })
  expect(corner?.src.startsWith('data:image/svg+xml') === true, `the course logo is built into the file (got ${corner ? corner.src.slice(0, 30) : 'no logo'}…)`)
  expect(
    !!corner && corner.w - corner.logo[1] <= 20 && corner.h - corner.logo[3] <= 20 && corner.logo[1] - corner.logo[0] > 40,
    `the course logo is in the lower right corner (got ${JSON.stringify(corner?.logo)} in ${corner?.w}x${corner?.h})`,
  )
  expect(
    !!corner && corner.counter[1] <= corner.logo[0] - 4,
    `the slide counter is left of the logo (counter ${JSON.stringify(corner?.counter)}, logo ${JSON.stringify(corner?.logo)})`,
  )
  // a phone's stage has no room for it: no logo, the counter in the corner;
  // grown again, the logo is back with the counter to its left
  const cornerAt = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    return page.evaluate(() => {
      const l = document.querySelector('.course-logo').getBoundingClientRect()
      const c = document.querySelector('.deck-counter').getBoundingClientRect()
      return { logoShown: l.width > 0, counterRight: innerWidth - c.right, gap: l.left - c.right }
    })
  }
  const phone = await cornerAt(390, 844)
  expect(!phone.logoShown && Math.round(phone.counterRight) === 16, `on a phone the logo hides and the counter is in the corner (${JSON.stringify(phone)})`)
  const grown = await cornerAt(1600, 900)
  expect(grown.logoShown && grown.gap >= 4, `grown again, the logo is back with the counter to its left (${JSON.stringify(grown)})`)

  await page.evaluate(() => {
    location.hash = '#2'
  })
  await page.waitForFunction(() => window.__lysark.engine.current.id === 'curve' && !window.__lysark.sceneManager.busy, null, {
    timeout: 30_000,
  })
  const title = await page
    .waitForSelector('.u-title', { timeout: 10_000 })
    .then((el) => el.textContent())
    .catch(() => null)
  expect(title === 'Tidsskalering – cubic', `a curve without a title has the course's words, 'Tidsskalering – cubic' (got '${title}')`)
  const stripe = await page.evaluate(() => {
    const h2 = document.querySelector('.slide-content.shown h2')
    return h2 ? getComputedStyle(h2, '::after').backgroundImage : ''
  })
  expect(stripe.startsWith('url("data:image/svg+xml'), `custom.css's image from assets/ is built into the file (got ${stripe.slice(0, 40)}…)`)
  expect(errors.length === 0, `the lecture runs without errors${errors.length ? `: ${errors.join('; ')}` : ''}`)

  // the PDF's look: the print colours from theme.yaml, on the engine's light palette
  const print = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await print.goto(`${pathToFileURL(resolve(lectureFile)).href}?theme=print`)
  await print.waitForFunction(() => !!window.__lysark, null, { timeout: 30_000 })
  const printed = await print.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return { accent: root.getPropertyValue('--accent').trim(), background: root.getPropertyValue('--background').trim() }
  })
  expect(
    printed.accent === '#0a4f96' && printed.background === '#ffffff',
    `the PDF has the theme's print accent on the light palette (got ${printed.accent} on ${printed.background})`,
  )
} finally {
  await browser.close()
}

// the editor runtime built in the course: the panel shows the course's settings
// too (the panel's page is the extension's own, so the runtime sets its lang)
const scripts = readdirSync(join(editorDir, 'assets')).filter((f) => f.endsWith('.js'))
expect(
  // the settings module, minified: {language:"nb"}
  scripts.some((f) => /language:\s*"nb"|"language":\s*"nb"/.test(readFileSync(join(editorDir, 'assets', f), 'utf8'))),
  "the editor runtime has the course's settings",
)
const styles = readdirSync(join(editorDir, 'assets'))
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(editorDir, 'assets', f), 'utf8'))
  .join('\n')
expect(/--accent:\s*#0b6bcb/.test(styles), "the editor runtime has the course's theme")
expect(/letter-spacing:\s*\.12em/.test(styles), "the editor runtime has the course's custom.css")
// the panel's page takes images only as data: (src/editor/panel-page.js)
expect(
  (styles.match(/data:image\/svg\+xml/g) ?? []).length >= 2 &&
    !readdirSync(join(editorDir, 'assets')).some((f) => f.startsWith('mark') || f.startsWith('stripe')),
  "custom.css's images, from lysark/ and from assets/, are built into the editor runtime's CSS, not files of their own",
)

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with the test course`)
  process.exit(1)
}
console.log('\nThe test course has its own files in the lecture and the editor runtime.')
