// usage: node scripts/check-left-behind.mjs
//
// Engine CI's check that lysark check sees what a scene, a widget or a course's
// script leaves behind when the deck leaves it (docs/course-scenes.md, "What else
// a scene leaves"; docs/course-widgets.md, "What a widget leaves";
// docs/course-scripts.md, "What a script leaves"). It copies the fixture course
// test/failing-course and builds six of its lectures with this checkout, one at a
// time, each with one scene:
//   left-running    `spinner` keeps a frame loop, an interval and a timeout running
//   left-on-page    `litter` leaves listeners, elements and an object in the 3D world
//   left-text       `signboard` draws text into a texture
//   left-by-widget  the widget `ticker` keeps intervals, frame loops and timeouts
//                   running and leaves listeners and elements; its scene `fan` doesn't
//   left-by-script  the script `beacon` does the same; its scene `fan` doesn't
//   left-nothing    `fan` stops what it starts in serialize() and starts it in restore()
// The widget `clock`, which stops what it starts in its dispose(), and the script
// `metronome`, which stops what it starts in its stop(), are on the slides of
// left-on-page and left-nothing; left-running has neither. lysark check must fail each
// of the first five on its own verdict alone, naming what was left, as the scenes',
// the widget's or the script's, and pass the sixth; on every one, what the sweep frees
// on the GPU is still all freed and nothing else fails, so its verdict is the one
// problem the check gives, the line lysark site leads with. First, in a page of its
// own with a stand-in for the deck, the rules of whose code runs that no lecture
// shows, and the lines' wording in the cases the lectures don't each have.
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'
import { buildLecture, resolveLecture } from './lectures.mjs'
import { checkOffline, recordGpuAtStart, watchPage, whatGpuHolds, whatWasLeft } from './check-offline.mjs'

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

// Whose code runs, for a course's script (docs/course-scripts.md, "What a script leaves"), where no
// lecture shows it. The deck's runner of scripts, on its handle: the start of its feature runs as
// the script of the slide entered, before the runner has it running, and only on a slide that has
// one and its scene in place (the runner starts none on a slide whose scene couldn't be shown); its
// frame and stop, and the runner's reveal, as the one running, read before the call, since stop()
// ends it, and as no one's while none is, before a script ran and after (as after one failed). A
// widget and a script of one name are two
{
  console.log('\nwhose code runs, for a script, in a page of its own:')
  const browser = await launchChromium()
  try {
    const page = await browser.newPage()
    await page.addInitScript(watchPage)
    await page.addInitScript(recordGpuAtStart)
    await page.goto('data:text/html,<!doctype html><title>whose code runs</title>')
    const seen = await page.evaluate(async () => {
      // the script's hooks, each starting something of its own
      const script = {
        start() {
          setInterval(() => undefined, 60_000)
          document.body.appendChild(document.createElement('div')).className = 'sway-start'
        },
        reveal() {
          window.onkeydown = () => undefined
        },
        frame() {
          requestAnimationFrame(() => setTimeout(() => undefined, 60_000))
        },
        stop() {
          setTimeout(() => setTimeout(() => undefined, 60_000), 0)
        },
      }
      // the runner, as src/features/scripts.ts calls them; its own work with no script running
      // (the engine's, as every slide is entered and left, and in every frame) is no one's
      let running = null
      const runner = {
        feature: {
          name: 'scripts',
          start(entry) {
            if (!entry.slide.script || !entry.scene) return
            running = entry.slide.script.name
            script.start()
          },
          stop() {
            if (running) script.stop()
            else document.body.appendChild(document.createElement('div')).className = 'runner-stop'
            running = null
          },
          frame() {
            if (running) script.frame()
            else setTimeout(() => undefined, 60_000)
          },
        },
        reveal() {
          if (running) script.reveal()
          else document.onkeyup = () => undefined
        },
        get running() {
          return running
        },
      }
      // a widget of the same name, whose builder sets an interval
      const overlay = {
        show(_slide, _chunks, ctx) {
          ctx.createWidget({ type: 'sway' })
        },
      }
      window.__lysark = { isTicking: () => true, overlay, scripts: runner, sceneLayer: { scene: { children: [] } } }
      const L = window.__lysark
      L.overlay.show(null, 1, {
        createWidget: () => {
          setInterval(() => undefined, 60_000)
          return { el: document.createElement('div') }
        },
      })
      const scene = {}
      // a slide without a script, and one whose scene couldn't be shown: neither starts one
      L.scripts.feature.start({ slide: {}, scene })
      L.scripts.feature.frame(0, 0)
      L.scripts.feature.stop()
      L.scripts.feature.start({ slide: { script: { name: 'unshown' } }, scene: null })
      L.scripts.reveal(1, 0)
      L.scripts.feature.stop()
      // the script's slide: started, given a reveal step and a frame, and stopped
      L.scripts.feature.start({ slide: { script: { name: 'sway' } }, scene })
      L.scripts.reveal(1, 0)
      L.scripts.feature.frame(0, 0)
      L.scripts.feature.stop()
      // and after it, with none running again: the runner's own work is no one's once more
      L.scripts.feature.frame(0, 0)
      L.scripts.reveal(1, 0)
      L.scripts.feature.stop()
      await new Promise((done) => setTimeout(done, 300))
      const now = window.__lysarkPage()
      return {
        built: now.built,
        started: now.started,
        frames: now.ranBy['script sway']?.frames ?? 0,
        timers: now.ranBy['script sway']?.timers ?? 0,
        intervals: now.intervals.map((i) => i.by).sort(),
        timeouts: now.timeouts.map((t) => t.by).sort(),
        handlers: now.handlers.map((h) => `${h.said} ${h.by}`),
        elements: now.elements.filter((e) => e.said.endsWith(' in body')).map((e) => `${e.said} ${e.by}`),
      }
    })
    console.log(`   ${JSON.stringify(seen)}`)
    expect(
      seen.built.join() === 'sway' && seen.started.join() === 'sway',
      "the widget built, and the script started, but not the one whose scene couldn't be shown",
    )
    expect(
      JSON.stringify(seen.intervals) === JSON.stringify(['script sway', 'sway']),
      "the interval its start() set is the script's, apart from the widget's of the same name",
    )
    expect(
      JSON.stringify(seen.handlers) === JSON.stringify(['window onkeydown script sway', 'document onkeyup null']),
      "the handler its reveal() set is its, the runner's own at a reveal step with no script running, before it ran and after, no one's",
    )
    expect(
      JSON.stringify(seen.elements) ===
        JSON.stringify(['div.runner-stop in body null', 'div.runner-stop in body null', 'div.sway-start in body script sway', 'div.runner-stop in body null']),
      "the element its start() put in the body is its, the runner's own as the slides without one were left, before it and after, no one's",
    )
    expect(
      JSON.stringify(seen.timeouts) === JSON.stringify(['script sway', 'script sway', null, null].sort()),
      "the timeouts its frame()'s frame callback and its stop()'s timeout set are its, the runner's own in a frame with none running, before it and after, no one's",
    )
    expect(seen.frames === 1 && seen.timers === 1, `its frame callback and its timeout ran as its (${seen.frames} frames, ${seen.timers} timers)`)
  } finally {
    await browser.close()
  }
}

const RUNNING = 'Still running on slide 3 (no scene), after every scene: '
const LEFT = 'Left on the page by the scenes: '
const TEXT = 'Text drawn into a WebGL texture: '
const WIDGET = "Left behind by the widget '"
const SCRIPT = "Left behind by the script '"
/**
 * what a failing line about the scenes adds, by the lecture's widgets and scripts: one may have left
 * it where the check can't follow, each said as it is, so a tail said wrong fails here
 */
const TAILS = {
  none: '',
  widget: '; if no scene did, a widget did, from code the check couldn\'t tie to it (docs/course-widgets.md, "What a widget leaves")',
  script: '; if no scene did, a script did, from code the check couldn\'t tie to it (docs/course-scripts.md, "What a script leaves")',
  both:
    '; if no scene did, a widget or a script did, from code the check couldn\'t tie to it ' +
    '(docs/course-widgets.md, "What a widget leaves"; docs/course-scripts.md, "What a script leaves")',
}
/** a script's line after its head: why, and where it is said */
const SCRIPT_WHY =
  'a script stops what it starts, and takes away what it puts on the page, in its stop(), which the engine calls each time its slide ' +
  'is left (docs/course-scripts.md, "What a script leaves")'
/** a line's start as it is, in a pattern */
const literally = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PASSING = { running: `${RUNNING}nothing`, left: `${LEFT}nothing`, text: `${TEXT}none` }

// The lines as they are said (whatWasLeft, whatGpuHolds), in the cases the lectures below don't each
// have: each of the scenes' two lines failing in a lecture without a widget or a script, with a
// widget, with a script and with both, ending saying which may have left it; a widget's and a
// script's own lines beside the scenes' passing ones, its frames those of the second the check
// watches, the widgets' first; and the GPU's lines, failing and not, with a tail and without
{
  console.log('\nthe lines, as said:')
  const quiet = { frames: 0, timers: 0, ranBy: {} }
  const page = (built, started, over) => ({
    recorded: true,
    frames: 0,
    timers: 0,
    ranBy: {},
    built,
    started,
    ticking: false,
    intervals: [],
    waiting: [],
    listeners: [],
    elements: [],
    world: [],
    ...over,
  })
  const scenes = { intervals: [null], listeners: [{ said: 'window keydown', by: null }] }
  for (const [ran, built, started] of [
    ['none', [], []],
    ['widget', ['clock'], []],
    ['script', [], ['metronome']],
    ['both', ['clock'], ['metronome']],
  ]) {
    const { lines, problems } = whatWasLeft(2, quiet, page(built, started, scenes))
    const running = lines.find((l) => l.startsWith(RUNNING)) ?? ''
    const left = lines.find((l) => l.startsWith(LEFT)) ?? ''
    const why = (line) => line.split(' — ')[1] ?? ''
    // the tail closes the explanation, which ends with the scenes' own doc before it
    const ends = (line) => why(line).endsWith(`(docs/course-scenes.md, "What else a scene leaves")${TAILS[ran]}`)
    expect(
      running.startsWith(`${RUNNING}1 interval (setInterval) — `) && ends(running),
      `the scenes' running line, with ${ran === 'none' ? 'neither a widget nor a script' : ran === 'both' ? 'a widget and a script' : `a ${ran}`} on the lecture, ends ${ran === 'none' ? 'with its own explanation' : 'saying which may have left it'}`,
    )
    expect(left.startsWith(`${LEFT}1 listener: window keydown — `) && ends(left), "the scenes' line of what is left on the page ends so too")
    expect(
      JSON.stringify(problems) === JSON.stringify([running, left]) && !lines.some((l) => l.startsWith(WIDGET) || l.startsWith(SCRIPT)),
      'the two are the problems, and there is no widget or script line',
    )
  }
  const { lines, problems } = whatWasLeft(
    2,
    { frames: 15, timers: 2, ranBy: { ticker: { frames: 10, timers: 2 }, clock: { frames: 40, timers: 3 }, 'script beacon': { frames: 5, timers: 0 } } },
    page(['ticker', 'clock'], ['beacon'], {
      frames: 95,
      timers: 7,
      ranBy: { ticker: { frames: 70, timers: 7 }, clock: { frames: 40, timers: 3 }, 'script beacon': { frames: 25, timers: 0 } },
      // the script's first, as a deck sets them: its features, the script's runner among them,
      // start before the overlay builds the slide's widgets (src/engine/slide-engine.ts)
      intervals: ['script beacon', 'ticker'],
      waiting: ['script beacon'],
      listeners: [{ said: 'window keydown', by: 'ticker' }],
      elements: [
        { said: 'div.beacon-note in body', by: 'script beacon' },
        { said: 'div.tip in body', by: 'ticker' },
      ],
    }),
  )
  expect(lines.includes(`${RUNNING}nothing`) && lines.includes(`${LEFT}nothing`), "what a widget or a script left isn't the scenes'")
  expect(
    problems.length === 2 &&
      problems[0].split(' — ')[0] ===
        `${WIDGET}ticker': 1 interval (setInterval), 60 frame callbacks in 1 s, 5 timer callbacks in 1 s; 1 listener: window keydown; 1 element: div.tip in body`,
    `the widget's own line names it, with what ran in the second, and comes first (${JSON.stringify(problems)})`,
  )
  expect(
    problems[1] ===
      `${SCRIPT}beacon': 1 interval (setInterval), 1 timeout waiting to run (setTimeout), 20 frame callbacks in 1 s; 1 element: div.beacon-note in body — ${SCRIPT_WHY}`,
    `the script's own line names it, by its name, with what ran in the second, after the widgets' (${JSON.stringify(problems[1])})`,
  )
  expect(!lines.some((l) => l.startsWith(`${WIDGET}clock'`)), 'a widget that ran before the second, and left nothing, has no line')
  expect(!lines.some((l) => l.startsWith(`${WIDGET}script beacon'`)), "a script's isn't said as a widget's")

  // the GPU's lines: what the check can't tie to anyone's code ends saying a widget or a script may
  // have left it, by what the lecture ran (its widgets built, its scripts started)
  const RAN = { none: { built: [], started: [] }, script: { built: [], started: ['metronome'] } }
  const start = { geometries: 3, textures: 2, programs: ['MeshStandardMaterial'], gl: { buffers: 4, textures: 2 } }
  const same = whatGpuHolds(2, start, { ...start, programs: [...start.programs] }, 0, RAN.script)
  expect(
    same.problems.length === 0 && same.lines.every((l) => !l.includes(' — ') && !l.includes(TAILS.script)),
    `the GPU's lines that pass say no tail (${JSON.stringify(same.lines)})`,
  )
  const more = { geometries: 4, textures: 2, programs: ['MeshStandardMaterial', 'MeshBasicMaterial'], gl: { buffers: 6, textures: 2 } }
  for (const ran of ['none', 'script']) {
    const gpu = whatGpuHolds(2, start, more, 0, RAN[ran])
    const [memory, objects] = gpu.lines
    expect(
      memory.endsWith(` — a scene left GPU memory behind — scenes left shader programs behind: MeshBasicMaterial${TAILS[ran]}`) &&
        objects ===
          `WebGL objects left behind by the scenes, of every kind: 2 buffers — something a scene made is still on the GPU, which the sweep ` +
            `(src/scene/dispose.ts) did not free (docs/course-scenes.md, "Freed and counted")${TAILS[ran]}` &&
        JSON.stringify(gpu.problems) === JSON.stringify([memory, objects]),
      `the GPU's two lines that fail end ${ran === 'none' ? 'with their own explanation, in a lecture without a widget or a script' : 'saying a script may have left it, in a lecture with one'}`,
    )
  }
  // and each of the memory line's two failures alone ends so
  const programsOnly = whatGpuHolds(2, start, { ...start, programs: [...start.programs, 'MeshBasicMaterial'] }, 0, RAN.script)
  expect(
    programsOnly.lines[0].endsWith(
      `(before the first scene: 3 geometries, 2 textures, 1 shader programs) — scenes left shader programs behind: MeshBasicMaterial${TAILS.script}`,
    ) && JSON.stringify(programsOnly.problems) === JSON.stringify([programsOnly.lines[0]]),
    'a shader program left, with GPU memory as before, ends saying a script may have left it, and is the one problem',
  )
  const memoryOnly = whatGpuHolds(2, start, { ...start, geometries: 4, programs: [...start.programs] }, 0, RAN.script)
  expect(
    memoryOnly.lines[0].endsWith(` — a scene left GPU memory behind${TAILS.script}`) &&
      JSON.stringify(memoryOnly.problems) === JSON.stringify([memoryOnly.lines[0]]),
    'GPU memory left, with the shader programs as before, ends so too',
  )
  // and the WebGL objects' line failing alone, its tail its own
  const objectsOnly = whatGpuHolds(2, start, { ...start, programs: [...start.programs], gl: { buffers: 6, textures: 2 } }, 0, RAN.script)
  expect(
    objectsOnly.lines[1].endsWith(`(docs/course-scenes.md, "Freed and counted")${TAILS.script}`) &&
      !objectsOnly.lines[0].includes(' — ') &&
      JSON.stringify(objectsOnly.problems) === JSON.stringify([objectsOnly.lines[1]]),
    'WebGL objects left, with GPU memory and the shader programs as before, end so too, and are the one problem',
  )
}

/**
 * each lecture, its scene, which tail a scene's failing line must end with (by the widgets and
 * scripts it ran, TAILS), and what its own verdict's line must be up to its explanation (a
 * widget's or a script's verdict is its own line, which the others don't have)
 */
const LECTURES = [
  {
    lecture: 'left-running',
    scene: 'spinner',
    ran: 'none',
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
    ran: 'both',
    fails: 'left',
    said: (line) =>
      line ===
      `${LEFT}2 listeners: window keydown, document onvisibilitychange; 2 elements: style in head, div.litter-hud in body; ` +
        "1 object in the 3D world outside every scene: Object3D 'marker'",
    what: "its listener, its handler property, its style and element, and its object in the world, as left on the page, and not as its widget's or its script's",
  },
  {
    lecture: 'left-text',
    scene: 'signboard',
    ran: 'none',
    fails: 'text',
    said: (line) => line === `${TEXT}1 canvas (256 x 64)`,
    what: 'its canvas with text in it that became a texture',
  },
  {
    lecture: 'left-by-widget',
    scene: 'fan',
    ran: 'widget',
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
  {
    lecture: 'left-by-script',
    scene: 'fan',
    ran: 'script',
    fails: 'script',
    // started twice, as the check enters its slide forward and backward, and each time stopped
    // and left behind: two of each but the handler, which the second start set in the first's
    // place; the document's listener its reveal() added at the first reveal step after each
    // start, stepping forward and then, entered backward at its last step, back
    said: (line) =>
      new RegExp(
        `^${literally(SCRIPT)}beacon': 2 intervals \\(setInterval\\), 2 timeouts waiting to run \\(setTimeout\\), ` +
          `\\d+ frame callbacks in 1 s, \\d+ timer callbacks in 1 s; ` +
          `5 listeners: window keydown, document visibilitychange, window keydown, document visibilitychange, window onresize; ` +
          `2 elements: div\\.beacon-note in body, div\\.beacon-note in body$`,
      ).test(line),
    what: "its intervals, frame loops and timeouts that set themselves again, its listeners, its reveal()'s too in both directions, its handler property and its elements, as the script's",
  },
  { lecture: 'left-nothing', scene: 'fan', ran: 'both', fails: undefined, said: () => true, what: '' },
]

// a copy outside the engine, as a course is: the build writes its cache into the course
const course = mkdtempSync(join(tmpdir(), 'lysark-left-behind-'))
try {
  cpSync(join(ENGINE, 'test', 'failing-course'), course, { recursive: true })
  for (const { lecture, scene, ran, fails, said, what } of LECTURES) {
    console.log(`\n${lecture} (${scene}):`)
    const file = join(course, 'dist', `${lecture}.html`)
    await buildLecture(resolveLecture(lecture, course), file, { quiet: true })
    const report = await checkOffline(file)
    for (const line of report.lines) console.log(`   ${line}`)
    const find = (start) => report.lines.find((l) => l.startsWith(start)) ?? `(no line "${start.trim()}")`
    const ownLines = { widget: report.lines.filter((l) => l.startsWith(WIDGET)), script: report.lines.filter((l) => l.startsWith(SCRIPT)) }
    const one = (kind) => (ownLines[kind].length === 1 ? ownLines[kind][0] : `(${ownLines[kind].length} lines "${kind === 'widget' ? WIDGET : SCRIPT}…")`)
    const lines = {
      running: find(RUNNING),
      left: find(LEFT),
      text: find(TEXT),
      ...(fails === 'widget' || fails === 'script' ? { [fails]: one(fails) } : {}),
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
        if (verdict === 'script') expect(rest[0] === SCRIPT_WHY, `the script's explanation as said (${rest[0]})`)
        // a scene's verdict says a widget or a script may have left it, in a lecture with one
        else if (verdict !== 'widget' && verdict !== 'text') {
          expect(rest[0]?.endsWith(`"What else a scene leaves")${TAILS[ran]}`), `and ends ${ran === 'none' ? 'there, as the lecture has neither a widget nor a script' : `saying ${ran === 'both' ? 'a widget or a script' : `a ${ran}`} may have left it`}`)
        }
      } else expect(line === PASSING[verdict], `and only that: ${PASSING[verdict]} (${line})`)
    }
    for (const kind of ['widget', 'script']) {
      if (fails !== kind) expect(ownLines[kind].length === 0, `and nothing as a ${kind}'s (${JSON.stringify(ownLines[kind])})`)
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
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with what a scene, a widget or a script leaves behind`)
  process.exit(1)
}
console.log(
  '\nlysark check names what a scene, a widget or a script leaves behind, and passes a scene, a widget and a script that put away what they start.',
)
