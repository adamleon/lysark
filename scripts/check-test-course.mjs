// usage: node scripts/check-test-course.mjs <course-files.html> <editor-dir>
//
// Engine CI's check that a course's own files (lysark/, docs/course-files.md)
// reach what the course builds: the lecture of the engine's test course
// (test/course) and the editor runtime built in that course. Run after
// `lysark build course-files` and `lysark editor-build` in a copy of the test
// course. Fails with a list of what is wrong.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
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
  expect(errors.length === 0, `the lecture runs without errors${errors.length ? `: ${errors.join('; ')}` : ''}`)
} finally {
  await browser.close()
}

// the editor runtime built in the course: the panel shows the course's settings too
const index = join(editorDir, 'index.html')
expect(existsSync(index) && /<html lang="nb"/.test(readFileSync(index, 'utf8')), "the editor runtime's page has the course's language")
const scripts = readdirSync(join(editorDir, 'assets')).filter((f) => f.endsWith('.js'))
expect(
  // the settings module, minified: {language:"nb"}
  scripts.some((f) => /language:\s*"nb"|"language":\s*"nb"/.test(readFileSync(join(editorDir, 'assets', f), 'utf8'))),
  "the editor runtime has the course's settings",
)

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with the test course`)
  process.exit(1)
}
console.log('\nThe test course has its own files in the lecture and the editor runtime.')
