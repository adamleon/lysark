// usage: node scripts/check-left-behind.mjs
//
// Engine CI's check that lysark check sees what a scene leaves behind when the
// deck leaves it (docs/course-scenes.md, "Freed and counted"). It copies the
// fixture course test/failing-course, whose scene `leaky` starts a frame loop
// and an interval of its own, adds a listener to the window, an element to the
// page and an object to the 3D world outside its root, and draws text into a
// texture; builds its lecture left-behind with this checkout; and requires
// lysark check to fail it, naming each of them, while what the sweep frees on
// the GPU (the sign's texture with the rest) is still all freed.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline } from './check-offline.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-left-behind', what)
  }
}

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-left-behind-'))
const file = join(course, 'dist', 'left-behind.html')
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  await buildLecture(resolveLecture('left-behind', course), file, { quiet: true })
  const report = await checkOffline(file)
  for (const line of report.lines) console.log(`   ${line}`)
  /** the line that starts so, up to its explanation */
  const line = (start) => report.lines.find((l) => l.startsWith(start))?.split(' — ')[0]

  expect(!report.ok, 'lysark check fails the file')
  const running = line('Still running on slide 3 (no scene), after every scene: ') ?? ''
  expect(
    /: \d+ frame callbacks in 1 s \(a frame loop of a scene's own: the engine's has stopped\)/.test(running) &&
      /, \d+ timer callbacks in 1 s$/.test(running),
    `it names the scene's frame loop and its interval as still running (${running})`,
  )
  const left = line('Left on the page by the scenes: ')
  expect(
    left ===
      "Left on the page by the scenes: 1 interval (setInterval); 1 listener: window keydown; 1 element: div.leaky-hud in body; 1 object in the 3D world outside every scene: Object3D 'marker'",
    `it names the interval, the listener, the element and the object the scene left (${left})`,
  )
  const text = line('Text drawn into a WebGL texture: ')
  expect(text === 'Text drawn into a WebGL texture: 1 canvas (256 x 64)', `it names the canvas with text that became a texture (${text})`)
  const gl = line('WebGL objects left behind by the scenes, of every kind: ')
  expect(gl === 'WebGL objects left behind by the scenes, of every kind: none', `and the sweep still frees all on the GPU (${gl})`)
  const others = report.lines.filter((l) => /^ {2}(pageerror|console\.error|request):/.test(l))
  expect(others.length === 0, `nothing else fails (${others.join('; ')})`)
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with what a scene leaves behind`)
  process.exit(1)
}
console.log('\nlysark check names what a scene leaves behind.')
