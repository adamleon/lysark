// usage: node scripts/check-left-behind.mjs
//
// Engine CI's check that lysark check sees what a scene leaves behind when the
// deck leaves it (docs/course-scenes.md, "What else a scene leaves"). It copies
// the fixture course test/failing-course and builds four of its lectures with
// this checkout, one at a time, each with one scene:
//   left-running  `spinner` keeps a frame loop, an interval and a timeout running
//   left-on-page  `litter` leaves listeners, elements and an object in the 3D world
//   left-text     `signboard` draws text into a texture
//   left-nothing  `fan` stops what it starts in serialize() and starts it in restore()
// lysark check must fail each of the first three on its own verdict alone, naming
// what the scene left, and pass the fourth; on every one, what the sweep frees on
// the GPU is still all freed and nothing else fails, so its verdict is the one
// problem the check gives, the line lysark site leads with.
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

const RUNNING = 'Still running on slide 3 (no scene), after every scene: '
const LEFT = 'Left on the page by the scenes: '
const TEXT = 'Text drawn into a WebGL texture: '
/** a line's start as it is, in a pattern */
const literally = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PASSING = { running: `${RUNNING}nothing`, left: `${LEFT}nothing`, text: `${TEXT}none` }

/** each lecture, its scene, and what its own verdict's line must be up to its explanation */
const LECTURES = [
  {
    lecture: 'left-running',
    scene: 'spinner',
    fails: 'running',
    said: (line) =>
      new RegExp(
        `^${literally(RUNNING)}1 interval \\(setInterval\\), 1 timeout waiting to run \\(setTimeout\\), ` +
          `\\d+ frame callbacks in 1 s \\(a frame loop of a scene's own: the engine's has stopped\\), \\d+ timer callbacks in 1 s$`,
      ).test(line),
    what: "its frame loop, its interval and its timeout that sets itself again, as still running",
  },
  {
    lecture: 'left-on-page',
    scene: 'litter',
    fails: 'left',
    said: (line) =>
      line ===
      `${LEFT}2 listeners: window keydown, document onvisibilitychange; 2 elements: style in head, div.litter-hud in body; ` +
        "1 object in the 3D world outside every scene: Object3D 'marker'",
    what: 'its listener, its handler property, its style and element, and its object in the world, as left on the page',
  },
  {
    lecture: 'left-text',
    scene: 'signboard',
    fails: 'text',
    said: (line) => line === `${TEXT}1 canvas (256 x 64)`,
    what: 'its canvas with text in it that became a texture',
  },
  { lecture: 'left-nothing', scene: 'fan', fails: undefined, said: () => true, what: '' },
]

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-left-behind-'))
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  for (const { lecture, scene, fails, said, what } of LECTURES) {
    console.log(`\n${lecture} (${scene}):`)
    const file = join(course, 'dist', `${lecture}.html`)
    await buildLecture(resolveLecture(lecture, course), file, { quiet: true })
    const report = await checkOffline(file)
    for (const line of report.lines) console.log(`   ${line}`)
    const find = (start) => report.lines.find((l) => l.startsWith(start)) ?? `(no line "${start.trim()}")`
    const lines = { running: find(RUNNING), left: find(LEFT), text: find(TEXT) }

    expect(report.ok === !fails, `lysark check ${fails ? 'fails' : 'passes'} ${lecture}`)
    // the line lysark site leads with, so the run's annotation names what the scene left
    const problems = fails ? [lines[fails]] : []
    expect(
      JSON.stringify(report.problems) === JSON.stringify(problems),
      `its problems are ${fails ? 'its own verdict' : 'none'} (${JSON.stringify(report.problems)})`,
    )
    for (const [verdict, line] of Object.entries(lines)) {
      if (verdict === fails) {
        const [head, ...rest] = line.split(' — ')
        expect(said(head) && rest.length === 1 && rest[0].length > 0, `it names ${what}, and says why (${line})`)
      } else expect(line === PASSING[verdict], `and only that: ${PASSING[verdict]} (${line})`)
    }
    // nothing else fails, so its own verdict alone failed the file
    const rest = [
      ['console errors: 0', report.lines.includes('console errors: 0')],
      ['uncaught exceptions: 0', report.lines.includes('uncaught exceptions: 0')],
      ['external/network requests: 0', report.lines.includes('external/network requests: 0')],
      [`scenes as described: ${scene} yes`, report.lines.includes(`scenes as described: ${scene} yes`)],
      ['no line under another (a scene unlike its description, console.error, console.warn, pageerror, request)', !report.lines.some((l) => l.startsWith('  '))],
      ['one three.js', !report.lines.some((l) => l.startsWith('three.js: two copies'))],
      [
        'KaTeX @font-face rules as many as expected',
        report.lines.some((l) => {
          const faces = /^KaTeX @font-face rules: (\d+) \(expect ≥ (\d+)\)$/.exec(l)
          return faces !== null && Number(faces[1]) >= Number(faces[2])
        }),
      ],
      ['GPU memory as before the first scene', report.lines.some((l) => l.startsWith('GPU memory on slide 3') && !l.includes(' — '))],
      ['WebGL objects left behind by the scenes, of every kind: none', report.lines.includes('WebGL objects left behind by the scenes, of every kind: none')],
    ]
    for (const [line, ok] of rest) expect(ok, `nothing else fails: ${line}`)
  }
} finally {
  rmSync(course, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
}

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with what a scene leaves behind`)
  process.exit(1)
}
console.log('\nlysark check names what a scene leaves behind, and passes a scene that puts away what it starts.')
