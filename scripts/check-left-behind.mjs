// usage: node scripts/check-left-behind.mjs
//
// Engine CI's check that lysark check sees what a scene or a widget leaves
// behind when the deck leaves it (docs/course-scenes.md, "What else a scene
// leaves"; docs/course-widgets.md, "What a widget leaves"). It copies the
// fixture course test/failing-course and builds five of its lectures with this
// checkout, one at a time, each with one scene:
//   left-running    `spinner` keeps a frame loop, an interval and a timeout running
//   left-on-page    `litter` leaves listeners, elements and an object in the 3D world
//   left-text       `signboard` draws text into a texture
//   left-by-widget  the widget `ticker` keeps intervals, frame loops and timeouts
//                   running and leaves listeners and elements; its scene `fan` doesn't
//   left-nothing    `fan` stops what it starts in serialize() and starts it in restore()
// The widget `clock`, which stops what it starts in its dispose(), is on the slides
// of left-on-page and left-nothing; left-running has none. lysark check must fail each of
// the first four on its own verdict alone, naming what was left, as the scenes'
// or the widget's, and pass the fifth; on every one, what the sweep frees on the
// GPU is still all freed and nothing else fails, so its verdict is the one problem
// the check gives, the line lysark site leads with. First, in a page of its own
// with a stand-in for the deck, the rules of whose code runs that no lecture shows,
// and the lines' wording in the cases the lectures don't each have.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline, recordGpuAtStart, watchPage, whatWasLeft } from './check-offline.mjs'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-left-behind', what)
  }
}

// Whose code runs (watchPage), where no lecture shows it. The engine's frame loop, which a
// widget's wake() starts, counts as the widget's in its first frame but runs as no one's, so what
// the engine's frames do, a scene's code in them, isn't the widget's: in a lecture the engine's loop
// is already running whenever a widget's code runs on its slide. A widget's onFrame and its
// dispose() run as its, read from its handle as the overlay reads them, so one may give its
// dispose() or take its onFrame away after it is built: none of the test courses' widgets does. A
// scene's handler that a widget's dispose() puts back stays no one's, and an object a widget puts
// in the 3D world is its: no widget of theirs does either
{
  console.log('\nwhose code runs, in a page of its own:')
  const browser = await launchChromium()
  try {
    const page = await browser.newPage()
    await page.addInitScript(watchPage)
    await page.addInitScript(recordGpuAtStart)
    await page.goto('data:text/html,<!doctype html><title>whose code runs</title>')
    const seen = await page.evaluate(async () => {
      // the engine's frame loop, three frames long, each setting a timeout as a scene's code might
      let ticking = false
      let frames = 0
      const tick = () => {
        frames++
        setTimeout(() => undefined, 60_000)
        if (frames < 3) requestAnimationFrame(tick)
        else ticking = false
      }
      const wake = () => {
        if (ticking) return
        ticking = true
        requestAnimationFrame(tick)
      }
      // the overlay, which builds its slide's widget through the context it is given, runs its
      // onFrame in two frames and puts it away, reading its handle each time
      let thrown = null
      const overlay = {
        show(_slide, _chunks, ctx) {
          try {
            const handle = ctx.createWidget({ type: 'waker' })
            handle.onFrame?.(0)
            handle.onFrame?.(1)
            handle.dispose?.()
          } catch (error) {
            thrown = String(error)
          }
        },
      }
      // the 3D world, and a scene's handler for the page being hidden: no one's
      const world = { children: [] }
      window.__lysark = { isTicking: () => ticking, overlay, sceneLayer: { scene: world } }
      const scenes = () => undefined
      document.onvisibilitychange = scenes
      overlay.show(null, 1, {
        createWidget: () => {
          wake()
          setInterval(() => undefined, 60_000)
          requestAnimationFrame(() => setTimeout(() => undefined, 60_000))
          setTimeout(() => setTimeout(() => undefined, 60_000), 0)
          document.body.appendChild(document.createElement('div')).className = 'waker-tip'
          window.onresize = () => undefined
          world.children.push({ type: 'Object3D', name: 'gizmo' })
          // its own handler in the scene's place, until it is put away
          const before = document.onvisibilitychange
          document.onvisibilitychange = () => undefined
          const handle = {
            el: document.createElement('div'),
            // in its first frame, a timeout, and an interval it stops in a dispose() it gives only
            // now; then it needs no more frames
            onFrame() {
              setTimeout(() => undefined, 60_000)
              const counting = setInterval(() => undefined, 60_000)
              handle.dispose = () => {
                clearInterval(counting)
                document.onvisibilitychange = before
              }
              delete handle.onFrame
            },
          }
          return handle
        },
      })
      // no one's
      document.body.appendChild(document.createElement('div')).className = 'nobodys'
      await new Promise((done) => setTimeout(done, 500))
      const now = window.__lysarkPage()
      return {
        thrown,
        engineFrames: frames,
        built: now.built,
        frames: now.ranBy.waker?.frames ?? 0,
        intervals: now.intervals.map((i) => i.by),
        timeouts: now.timeouts.map((t) => t.by).sort(),
        elements: now.elements.filter((e) => e.said.endsWith(' in body')).map((e) => `${e.said} ${e.by}`),
        handlers: now.handlers.map((h) => `${h.said} ${h.by}`),
        world: now.world.map((w) => `${w.said} ${w.by}`),
      }
    })
    console.log(`   ${JSON.stringify(seen)}`)
    expect(
      seen.thrown === null && seen.engineFrames === 3 && seen.built.join() === 'waker',
      "the stand-in ran: the widget built, its onFrame run till it took it away, the engine's loop three frames long",
    )
    expect(seen.frames === 2, "the widget's frames: its own, and the engine's first, which its wake() asked for")
    expect(seen.intervals.join() === 'waker', "its builder's interval is its, and the dispose() it gave in its first frame stopped the other")
    expect(
      JSON.stringify(seen.timeouts) === JSON.stringify(['waker', 'waker', 'waker', null, null, null].sort()),
      "the timeouts its frame callback, its timeout and its onFrame set are its, the three the engine's frames set no one's",
    )
    expect(
      JSON.stringify(seen.elements) === JSON.stringify(['div.waker-tip in body waker', 'div.nobodys in body null']),
      "the element its builder put in the body is its, the other no one's",
    )
    expect(
      JSON.stringify(seen.handlers) === JSON.stringify(['window onresize waker', 'document onvisibilitychange null']),
      "the handler its builder set is its, and the scene's its dispose() put back no one's",
    )
    expect(seen.world.join() === "Object3D 'gizmo' waker", 'the object its builder put in the 3D world is its')
  } finally {
    await browser.close()
  }
}

const RUNNING = 'Still running on slide 3 (no scene), after every scene: '
const LEFT = 'Left on the page by the scenes: '
const TEXT = 'Text drawn into a WebGL texture: '
const WIDGET = "Left behind by the widget '"
/** what the scenes' lines add when the lecture has widgets: one may have left it where the check can't follow */
const OR_WIDGET = '; if no scene did, a widget did, from code the check couldn\'t tie to it (docs/course-widgets.md, "What a widget leaves")'
/** a line's start as it is, in a pattern */
const literally = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PASSING = { running: `${RUNNING}nothing`, left: `${LEFT}nothing`, text: `${TEXT}none` }

// The lines as they are said (whatWasLeft), in the cases the lectures below don't each have: each
// of the scenes' two lines failing in a lecture with a widget and in one without, which ends saying
// a widget may have left it only in the first; and a widget's own line beside the scenes' passing
// ones, its frames those of the second the check watches
{
  console.log('\nthe lines, as said:')
  const quiet = { frames: 0, timers: 0, ranBy: {} }
  const page = (built, over) => ({
    recorded: true,
    frames: 0,
    timers: 0,
    ranBy: {},
    built,
    ticking: false,
    intervals: [],
    waiting: [],
    listeners: [],
    elements: [],
    world: [],
    ...over,
  })
  const scenes = { intervals: [null], listeners: [{ said: 'window keydown', by: null }] }
  for (const built of [[], ['clock']]) {
    const { lines, problems } = whatWasLeft(2, quiet, page(built, scenes))
    const has = built.length > 0
    const running = lines.find((l) => l.startsWith(RUNNING)) ?? ''
    const left = lines.find((l) => l.startsWith(LEFT)) ?? ''
    expect(
      running.startsWith(`${RUNNING}1 interval (setInterval) — `) && running.endsWith(OR_WIDGET) === has,
      `the scenes' running line, ${has ? 'with' : 'without'} a widget on the lecture, ${has ? 'ends' : "doesn't end"} saying a widget may have left it`,
    )
    expect(
      left.startsWith(`${LEFT}1 listener: window keydown — `) && left.endsWith(OR_WIDGET) === has,
      `the scenes' line of what is left on the page, ${has ? 'with a widget, ends so too' : "without one, doesn't either"}`,
    )
    expect(
      JSON.stringify(problems) === JSON.stringify([running, left]) && !lines.some((l) => l.startsWith(WIDGET)),
      'the two are the problems, and there is no widget line',
    )
  }
  const { lines, problems } = whatWasLeft(
    2,
    { frames: 15, timers: 2, ranBy: { ticker: { frames: 10, timers: 2 }, clock: { frames: 40, timers: 3 } } },
    page(['ticker', 'clock'], {
      frames: 75,
      timers: 7,
      ranBy: { ticker: { frames: 70, timers: 7 }, clock: { frames: 40, timers: 3 } },
      intervals: ['ticker'],
      listeners: [{ said: 'window keydown', by: 'ticker' }],
      elements: [{ said: 'div.tip in body', by: 'ticker' }],
    }),
  )
  expect(lines.includes(`${RUNNING}nothing`) && lines.includes(`${LEFT}nothing`), "what a widget left isn't the scenes'")
  expect(
    problems.length === 1 &&
      problems[0].split(' — ')[0] ===
        `${WIDGET}ticker': 1 interval (setInterval), 60 frame callbacks in 1 s, 5 timer callbacks in 1 s; 1 listener: window keydown; 1 element: div.tip in body`,
    `its own line names it, with what ran in the second (${JSON.stringify(problems)})`,
  )
  expect(!lines.some((l) => l.startsWith(`${WIDGET}clock'`)), 'a widget that ran before the second, and left nothing, has no line')
}

/**
 * each lecture, its scene, whether it has a widget, and what its own verdict's line must be up to
 * its explanation (a widget's verdict is its own line, which the others don't have)
 */
const LECTURES = [
  {
    lecture: 'left-running',
    scene: 'spinner',
    widgets: false,
    fails: 'running',
    said: (line) =>
      new RegExp(
        `^${literally(RUNNING)}1 interval \\(setInterval\\), 1 timeout waiting to run \\(setTimeout\\), ` +
          `\\d+ frame callbacks in 1 s \\(a frame loop of a scene's own: the engine's has stopped\\), \\d+ timer callbacks in 1 s$`,
      ).test(line),
    what: 'its frame loop, its interval and its timeout that sets itself again, as still running',
  },
  {
    lecture: 'left-on-page',
    scene: 'litter',
    widgets: true,
    fails: 'left',
    said: (line) =>
      line ===
      `${LEFT}2 listeners: window keydown, document onvisibilitychange; 2 elements: style in head, div.litter-hud in body; ` +
        "1 object in the 3D world outside every scene: Object3D 'marker'",
    what: "its listener, its handler property, its style and element, and its object in the world, as left on the page, and not as its widget's",
  },
  {
    lecture: 'left-text',
    scene: 'signboard',
    widgets: false,
    fails: 'text',
    said: (line) => line === `${TEXT}1 canvas (256 x 64)`,
    what: 'its canvas with text in it that became a texture',
  },
  {
    lecture: 'left-by-widget',
    scene: 'fan',
    widgets: true,
    fails: 'widget',
    // built twice, as the check steps forward and back, and each time left behind: two of each
    // but the handler, which the second build set in the first's place; the document's listener
    // its onFrame added after each build
    said: (line) =>
      new RegExp(
        `^${literally(WIDGET)}ticker': 2 intervals \\(setInterval\\), 2 timeouts waiting to run \\(setTimeout\\), ` +
          `\\d+ frame callbacks in 1 s, \\d+ timer callbacks in 1 s; ` +
          `5 listeners: window keydown, document visibilitychange, window keydown, document visibilitychange, window onresize; ` +
          `2 elements: div\\.ticker-tip in body, div\\.ticker-tip in body$`,
      ).test(line),
    what: "its intervals, frame loops and timeouts that set themselves again, its listeners, its onFrame's too, its handler property and its elements, as the widget's",
  },
  { lecture: 'left-nothing', scene: 'fan', widgets: true, fails: undefined, said: () => true, what: '' },
]

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-left-behind-'))
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  for (const { lecture, scene, widgets, fails, said, what } of LECTURES) {
    console.log(`\n${lecture} (${scene}):`)
    const file = join(course, 'dist', `${lecture}.html`)
    await buildLecture(resolveLecture(lecture, course), file, { quiet: true })
    const report = await checkOffline(file)
    for (const line of report.lines) console.log(`   ${line}`)
    const find = (start) => report.lines.find((l) => l.startsWith(start)) ?? `(no line "${start.trim()}")`
    const widgetLines = report.lines.filter((l) => l.startsWith(WIDGET))
    const lines = {
      running: find(RUNNING),
      left: find(LEFT),
      text: find(TEXT),
      ...(fails === 'widget' ? { widget: widgetLines.length === 1 ? widgetLines[0] : `(${widgetLines.length} lines "${WIDGET}…")` } : {}),
    }

    expect(report.ok === !fails, `lysark check ${fails ? 'fails' : 'passes'} ${lecture}`)
    // the line lysark site leads with, so the run's annotation names what was left
    const problems = fails ? [lines[fails]] : []
    expect(
      JSON.stringify(report.problems) === JSON.stringify(problems),
      `its problems are ${fails ? 'its own verdict' : 'none'} (${JSON.stringify(report.problems)})`,
    )
    for (const [verdict, line] of Object.entries(lines)) {
      if (verdict === fails) {
        const [head, ...rest] = line.split(' — ')
        expect(said(head) && rest.length === 1 && rest[0].length > 0, `it names ${what}, and says why (${line})`)
        // a scene's verdict says a widget may have left it, in a lecture with one
        if (verdict !== 'widget') {
          expect(rest[0]?.endsWith(OR_WIDGET) === widgets, `${widgets ? 'and' : 'but not'} that a widget may have, as the lecture has ${widgets ? 'one' : 'none'}`)
        }
      } else expect(line === PASSING[verdict], `and only that: ${PASSING[verdict]} (${line})`)
    }
    if (fails !== 'widget') expect(widgetLines.length === 0, `and nothing as a widget's (${JSON.stringify(widgetLines)})`)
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
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with what a scene or a widget leaves behind`)
  process.exit(1)
}
console.log('\nlysark check names what a scene or a widget leaves behind, and passes a scene and a widget that put away what they start.')
