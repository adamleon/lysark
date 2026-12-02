// usage: node scripts/check-dev.mjs <lecture folder>
//
// `lysark dev` for one lecture, opened in Chromium: the deck must load with no
// error, and the start-up screen must be laid out before the scripts run (in
// dev the stylesheet arrives with them, so its own styles are in index.html;
// docs/logo.md). Engine CI runs it for the demo, whose course has no lysark/
// folder, and for the test course, which has every file in it
// (docs/course-files.md): a missing course file once stopped the deck loading
// in dev only, which no build check could see.
import { resolveLecture, devServer } from './lectures.mjs'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'

const arg = process.argv[2]
if (!arg) {
  console.error('usage: node scripts/check-dev.mjs <lecture folder>')
  process.exit(2)
}
const lecture = resolveLecture(arg, process.cwd())
// a port of its own, so a dev server the author has open is left alone
process.env.PORT ??= '5199'
const server = await devServer({ lecturesRoot: lecture.lecturesRoot, courseRoot: lecture.courseRoot, lecture })
const url = server.resolvedUrls?.local[0] ?? `http://localhost:${process.env.PORT}/`
const problems = []
const browser = await launchChromium()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  // the start-up screen's layout once the page is parsed, before any module script runs
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return
      const splash = document.getElementById('lysark-splash')
      window.__splashAtParse = splash ? getComputedStyle(splash).position : 'missing'
    })
  })
  await page.goto(url)
  const loaded = await page
    .waitForFunction(() => !!window.__lysark, null, { timeout: 120_000 })
    .then(() => true)
    .catch(() => false)
  if (!loaded) problems.push('the deck did not start')
  const splash = await page.evaluate(() => window.__splashAtParse)
  if (splash !== 'fixed') problems.push(`the start-up screen isn't laid out before the scripts run (position '${splash}')`)
  if (errors.length > 0) problems.push(`errors: ${errors.join('; ')}`)
} finally {
  await browser.close()
  await server.close()
}
console.log(`${problems.length ? '✗' : '✓'} lysark dev ${arg}`)
for (const p of problems) console.log(`   ${p}`)
if (problems.length) ciError(`lysark dev ${arg}`, problems.join('\n'))
process.exit(problems.length ? 1 : 0)
