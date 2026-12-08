// Single-file offline acceptance test (lysark-design.md §9b): load a student
// file over a real file:// URL — no server — step every slide, and assert ZERO
// console errors, uncaught exceptions, or (attempted) network requests, and one
// three.js in the file; and that the scenes leave nothing behind on the GPU or
// in the page, nor draw text into a texture (docs/course-scenes.md). This is
// the automated form of "double-click on a clean machine": if any stray fetch /
// dynamic import / external asset slipped in, file:// makes it fail loudly and
// this catches it.
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { launchChromium } from './browser.mjs'
import { ciWarning } from './ci-note.mjs'

// KaTeX ships ~20 faces across ~10 families
const MIN_KATEX_FACES = 16

/**
 * what three.js says when a second copy of it runs in the page: a course scene
 * that got a three.js of its own (docs/course-scenes.md), whose objects the
 * engine's renderer doesn't know. It warns rather than throws
 */
const SECOND_THREE = /Multiple instances of Three\.js being imported/
/**
 * Runs in the page before its own scripts: counts the WebGL objects alive in
 * the page, of each kind, by wrapping the context's create and delete calls.
 * three.js's own counts (renderer.info) know only the geometries and textures
 * it made for materials; this sees every buffer, texture, framebuffer,
 * renderbuffer, program, shader, vertex array, query, sampler, transform
 * feedback and sync object, whoever made it (a course scene's render target,
 * say, or three.js for an object the sweep doesn't know).
 *
 * And it notes each time a canvas's WebGL context is lost and given back: its
 * listeners are added as the canvas first gives a WebGL context, so none is
 * missed, the page's start-up's either. three.js gives a lost context back by
 * itself and makes its own objects anew (WebGLRenderer's initGLContext: 3
 * framebuffers, and 4 textures of WebGLState's), and its counts start again,
 * so a run that lost the engine's context can't compare the GPU with its
 * start. `__lysarkContextLosses()` gives the engine's canvas's alone: other
 * code may end a context of its own on purpose (docs/course-scenes.md,
 * "Freed and counted"). Before the deck has started, every canvas's: which is
 * the engine's can't be told yet (a course's modules run first, and may make
 * one of their own), and a loss as three.js makes the engine's renderer keeps
 * the deck from starting (three reads the shaders' precision from the
 * context, null once it is lost). Exported for scripts/check-lost-context.mjs.
 */
export function countGlObjects() {
  const kinds = [
    ['Buffer', 'buffers'],
    ['Texture', 'textures'],
    ['Framebuffer', 'framebuffers'],
    ['Renderbuffer', 'renderbuffers'],
    ['Program', 'programs'],
    ['Shader', 'shaders'],
    ['VertexArray', 'vertex arrays'],
    ['Query', 'queries'],
    ['Sampler', 'samplers'],
    ['TransformFeedback', 'transform feedbacks'],
  ]
  const live = new Map(kinds.map(([, name]) => [name, new Set()]))
  live.set('sync objects', new Set())
  const wrap = (proto, create, remove, set) => {
    const make = proto[create]
    const free = proto[remove]
    if (typeof make !== 'function' || typeof free !== 'function') return
    proto[create] = function (...args) {
      const object = make.apply(this, args)
      if (object) set.add(object)
      return object
    }
    proto[remove] = function (object, ...rest) {
      set.delete(object)
      return free.call(this, object, ...rest)
    }
  }
  for (const context of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!context) continue
    for (const [kind, name] of kinds) wrap(context.prototype, `create${kind}`, `delete${kind}`, live.get(name))
    wrap(context.prototype, 'fenceSync', 'deleteSync', live.get('sync objects'))
  }
  window.__lysarkGlObjects = () => Object.fromEntries([...live].map(([name, set]) => [name, set.size]))

  // each canvas's losses and givings back, in order: the slide shown (null as the page loads) and
  // whether three.js had drawn yet. Its frame count is read as each loss comes, before the restore
  // makes three's counts anew (three's own listeners, added first, run first), and kept once it
  // was more than 0, as three counts no frame while the context is lost
  const losses = new WeakMap()
  const everyCanvas = []
  const getContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = getContext.call(this, type, ...rest)
    if (context && /^(webgl2?|experimental-webgl)$/.test(type) && !losses.has(this)) {
      const seen = []
      let drew = false
      losses.set(this, seen)
      everyCanvas.push(seen)
      const note = (event) => {
        const lysark = window.__lysark
        const slide = lysark?.engine?.currentIndex
        const lost = event.type === 'webglcontextlost'
        if (lost) drew ||= (lysark?.sceneLayer?.renderer?.info?.render?.frame ?? 0) > 0
        seen.push({ lost, slide: typeof slide === 'number' ? slide : null, drawn: drew })
      }
      this.addEventListener('webglcontextlost', note)
      this.addEventListener('webglcontextrestored', note)
    }
    return context
  }
  window.__lysarkContextLosses = () => {
    if (!window.__lysark) return everyCanvas.flat()
    const canvas = window.__lysark.sceneLayer?.renderer?.domElement
    return canvas ? [...(losses.get(canvas) ?? [])] : []
  }
}

/**
 * When a run lost the engine's WebGL context, from what countGlObjects noted (`seen`, its losses
 * and givings back in order): "on slide 2, given back", each loss's, joined. A loss before three.js
 * drew anything is the browser's start-up most likely, as engine CI's was (docs/context-loss-proposal.md)
 */
export function whenLost(seen) {
  const said = []
  seen.forEach((event, at) => {
    if (!event.lost) return
    // given back if the next thing noted is its giving back, not another loss or nothing
    const back = seen[at + 1]?.lost === false
    const where =
      event.slide === null ? 'as the page loaded' : `on slide ${event.slide + 1}${event.drawn ? '' : ', before the deck drew anything in 3D'}`
    said.push(`${where}, ${back ? 'given back' : 'not given back'}`)
  })
  return said.join('; ')
}

/** a count of WebGL objects, as a line says it: "1 texture, 2 framebuffers" (the kinds are countGlObjects') */
function glObjects(counts) {
  const one = { queries: 'query' }
  const said = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${n === 1 ? (one[kind] ?? kind.replace(/s$/, '').replace(/s objects$/, ' object')) : kind}`)
  return said.length > 0 ? said.join(', ') : 'none'
}

/** a count as said: "1 interval", "2 intervals" */
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Whose code the check follows (watchPage): a widget's, by its type, and a course's script's, by
 * "script <name>". A widget's type and a script's name are lower-case letters, digits and dashes
 * (src/compiler/widget-descriptions.ts, src/compiler/script-descriptions.ts), so a script's key is
 * never a widget's, and a widget and a script of one name are two
 */
const SCRIPT = 'script '
const isScript = (owner) => owner.startsWith(SCRIPT)

/**
 * What a failing line about the scenes adds when the lecture ran a widget's code or a script's
 * (`built`, the widgets' types built; `started`, the scripts' names started): one may have left
 * it, from code the check couldn't tie to it, or in GPU memory, which the check can't tie to
 * anyone's (docs/course-widgets.md, "What a widget leaves"; docs/course-scripts.md, "What a script
 * leaves")
 */
export function orOwnerTail(built = [], started = []) {
  const widgets = built.length > 0
  const scripts = started.length > 0
  if (!widgets && !scripts) return ''
  const who = widgets && scripts ? 'a widget or a script' : widgets ? 'a widget' : 'a script'
  const docs = [...(widgets ? ['docs/course-widgets.md, "What a widget leaves"'] : []), ...(scripts ? ['docs/course-scripts.md, "What a script leaves"'] : [])]
  return `; if no scene did, ${who} did, from code the check couldn't tie to it (${docs.join('; ')})`
}

/**
 * What three.js and WebGL hold on the lecture's last slide without a scene (`slide`, from 0), once
 * every scene has been shown and put away, against before the first scene (`start`, as
 * recordGpuAtStart noted it; `now`; `lut`, 1 if three.js's own lighting table is on the GPU since),
 * as lysark check says it (docs/course-scenes.md, "Freed and counted"). `ran` is what of a widget's
 * and a script's code the lecture ran: the widgets' types built and the scripts' names started
 * (watchPage). A failing line ends saying one may have left it (orOwnerTail): GPU memory isn't tied
 * to anyone's code, and a widget or a script may have left it, an object it put in the 3D world, or
 * one it made and never freed. `lost`: the times the run lost the engine's WebGL context so far,
 * after which three.js's counts start again and the objects it makes as it gives the context back
 * count as new, so neither line is checked, and neither fails (countGlObjects). Exported for
 * scripts/check-left-behind.mjs, which tests the lines' wording, and scripts/check-offline.test.mjs,
 * which tests them after a loss.
 */
export function whatGpuHolds(slide, start, now, lut, ran = {}, lost = 0) {
  if (lost > 0) {
    const why = 'not checked, as the WebGL context was lost in this run (the first line says when)'
    return { lines: [`GPU memory on slide ${slide + 1} (no scene): ${why}`, `WebGL objects left behind by the scenes: ${why}`], problems: [] }
  }
  const tail = orOwnerTail(ran.built, ran.started)
  // the shader programs a scene left: those now that weren't there before the first scene. The
  // shadow map's own materials are freed before each sweep too (src/scene/shadow-depths.ts), and
  // their programs with them
  const programsLeft = [...now.programs]
  for (const type of start?.programs ?? []) {
    const at = programsLeft.indexOf(type)
    if (at >= 0) programsLeft.splice(at, 1)
  }
  const memorySame = start !== undefined && now.geometries === start.geometries && now.textures === start.textures + lut
  const was = start ? `${start.geometries} geometries, ${start.textures} textures, ${start.programs.length} shader programs` : 'not recorded'
  // the WebGL objects alive now that weren't before the first scene, of each kind, but for
  // three.js's own lighting table, which the line above names
  const allowed = { textures: lut }
  const glLeft = Object.fromEntries(
    Object.entries(now.gl ?? {}).map(([kind, n]) => [kind, Math.max(0, n - (start?.gl?.[kind] ?? 0) - (allowed[kind] ?? 0))]),
  )
  const glSame = start?.gl !== undefined && now.gl !== undefined && Object.values(glLeft).every((n) => n === 0)
  const memoryLeft = !memorySame || programsLeft.length > 0
  const memory =
    `GPU memory on slide ${slide + 1} (no scene), after every scene: ${now.geometries} geometries, ${now.textures} textures, ` +
    `${now.programs.length} shader programs (before the first scene: ${was}` +
    `${lut ? "; three.js's own lighting table since: 1 texture" : ''})` +
    `${memorySame ? '' : ' — a scene left GPU memory behind'}` +
    `${programsLeft.length ? ` — scenes left shader programs behind: ${programsLeft.join(', ')}` : ''}` +
    `${memoryLeft ? tail : ''}`
  const objects =
    now.gl === undefined
      ? 'WebGL objects: not counted (the page made no WebGL context the check could see)'
      : `WebGL objects left behind by the scenes, of every kind: ${glObjects(glLeft)}` +
        `${glSame ? '' : ` — something a scene made is still on the GPU, which the sweep (src/scene/dispose.ts) did not free (docs/course-scenes.md, "Freed and counted")${tail}`}`
  return {
    lines: [memory, objects],
    problems: [...(memoryLeft ? [memory] : []), ...(glSame ? [] : [objects])],
  }
}

/**
 * What was left on the lecture's last slide without a scene (`slide`, from 0), as lysark check
 * says it: the scenes' two lines, then a line for each widget, and then each script, whose code
 * was seen to leave something (docs/course-widgets.md, "What a widget leaves"; docs/course-scripts.md,
 * "What a script leaves"). `now` is what checkOffline reads of the page (watchPage), each thing
 * with the widget or script whose it is (its key, above), or null; `before` is the page a second
 * earlier, for what ran in that second. Exported for scripts/check-left-behind.mjs, which tests
 * the lines' wording in cases its lectures don't have.
 */
export function whatWasLeft(slide, before, now) {
  const left = { lines: [], problems: [] }
  // what ran in the second of each widget's and script's, and of no one's: the scenes'
  const ranIn = (owner, what) => (now.ranBy[owner]?.[what] ?? 0) - (before.ranBy[owner]?.[what] ?? 0)
  const ranOfOwners = (what) => Object.keys(now.ranBy).reduce((n, owner) => n + ranIn(owner, what), 0)
  /** what the code of a widget or a script (its key) left, or no one's (null) */
  const of = (owner) => {
    const said = (list) => list.filter((x) => x.by === owner).map((x) => x.said)
    return {
      intervals: now.intervals.filter((by) => by === owner).length,
      waiting: now.waiting.filter((by) => by === owner).length,
      frames: owner === null ? now.frames - before.frames - ranOfOwners('frames') : ranIn(owner, 'frames'),
      timers: owner === null ? now.timers - before.timers - ranOfOwners('timers') : ranIn(owner, 'timers'),
      listeners: said(now.listeners),
      elements: said(now.elements),
      world: said(now.world),
    }
  }
  const runningOf = (left, frames) => [
    ...(left.intervals > 0 ? [`${plural(left.intervals, 'interval')} (setInterval)`] : []),
    ...(left.waiting > 0 ? [`${plural(left.waiting, 'timeout')} waiting to run (setTimeout)`] : []),
    ...(left.frames > 0 ? [`${plural(left.frames, 'frame callback')} in 1 s${frames}`] : []),
    ...(left.timers > 0 ? [`${plural(left.timers, 'timer callback')} in 1 s`] : []),
  ]
  const onPageOf = (left) => [
    ...(left.listeners.length > 0 ? [`${plural(left.listeners.length, 'listener')}: ${left.listeners.join(', ')}`] : []),
    ...(left.elements.length > 0 ? [`${plural(left.elements.length, 'element')}: ${left.elements.join(', ')}`] : []),
    ...(left.world.length > 0 ? [`${plural(left.world.length, 'object')} in the 3D world outside every scene: ${left.world.join(', ')}`] : []),
  ]
  const scenes = of(null)
  const running = runningOf(
    scenes,
    now.ticking ? " (the engine's frame loop hasn't stopped)" : " (a frame loop of a scene's own: the engine's has stopped)",
  )
  const leftOn = onPageOf(scenes)
  // what no widget's or script's code was seen to start or add, one's may have all the same, where
  // the check doesn't follow it (docs/course-widgets.md, "What a widget leaves"; docs/course-scripts.md,
  // "What a script leaves")
  const orWidget = orOwnerTail(now.built, now.started)
  const stillRunning =
    `Still running on slide ${slide + 1} (no scene), after every scene: ${running.join(', ') || 'nothing'}` +
    (running.length > 0
      ? ` — something keeps running after its scene is put away: a scene starts what its own code runs in build(), not as its file loads, stops it in serialize(), which the engine calls as the deck leaves it, and starts it again in restore() (docs/course-scenes.md, "What else a scene leaves")${orWidget}`
      : '')
  const leftOnPage = now.recorded
    ? `Left on the page by the scenes: ${leftOn.join('; ') || 'nothing'}` +
      (leftOn.length > 0
        ? ` — a scene is put away by taking its root out of the 3D world and freeing what it holds; what its own code puts anywhere else, it takes away in serialize() and puts back in restore() (docs/course-scenes.md, "What else a scene leaves")${orWidget}`
        : '')
    : "Left on the page by the scenes: not checked, as the page as the first slide started wasn't recorded"
  left.lines.push(stillRunning, leftOnPage)
  if (running.length > 0) left.problems.push(stillRunning)
  if (!now.recorded || leftOn.length > 0) left.problems.push(leftOnPage)
  // and a line for each widget, then each script, whose code was seen to leave something, after the scenes'
  const owners = new Set([
    ...now.intervals,
    ...now.waiting,
    ...Object.keys(now.ranBy).filter((owner) => ranIn(owner, 'frames') + ranIn(owner, 'timers') > 0),
    ...[...now.listeners, ...now.elements, ...now.world].map((x) => x.by),
  ])
  owners.delete(null)
  const sorted = [...owners].sort((a, b) => Number(isScript(a)) - Number(isScript(b)) || (a < b ? -1 : a > b ? 1 : 0))
  for (const owner of sorted) {
    const what = of(owner)
    const said = [runningOf(what, '').join(', '), ...onPageOf(what)].filter((s) => s.length > 0).join('; ')
    const line = isScript(owner)
      ? `Left behind by the script '${owner.slice(SCRIPT.length)}': ${said} — a script stops what it starts, and takes away what it ` +
        `puts on the page, in its stop(), which the engine calls each time its slide is left (docs/course-scripts.md, "What a script leaves")`
      : `Left behind by the widget '${owner}': ${said} — a widget stops what it starts, and takes away what it puts outside its ` +
        `element, in its dispose(), which the engine calls each time its slide goes (docs/course-widgets.md, "What a widget leaves")`
    left.lines.push(line)
    left.problems.push(line)
  }
  return left
}

/**
 * Runs in the page before its own scripts: watches what a scene's code can
 * start or add that the engine doesn't put away with the scene, which keeps
 * only its root in the 3D world and frees what that holds (docs/course-scenes.md,
 * "What else a scene leaves"): frame callbacks and timers, counted as they run;
 * the intervals alive and the timeouts waiting to run; the window's and
 * document's listeners, added or set as `on…` properties; and any canvas with
 * text drawn in it that is uploaded to WebGL as a texture, which breaks the
 * rule that text is never drawn in the 3D scene (lysark-design.md §4.2).
 * window.__lysarkPage() says where they stand, with the page's elements and
 * the 3D world's objects; recordGpuAtStart notes it as the first slide starts.
 * And whose they are: what a widget's own code started or added, a course's
 * widget's as much as the engine's (docs/course-widgets.md, "What a widget
 * leaves"), is said as that widget's (`by`, below), and what a course's
 * script's did as that script's (docs/course-scripts.md, "What a script
 * leaves"). Exported, with recordGpuAtStart, for scripts/check-left-behind.mjs,
 * which tests whose code runs in a page of its own.
 */
export function watchPage() {
  const ran = { frames: 0, timers: 0 }
  /** the frame and timer callbacks of each widget's that ran, by its type */
  const ranBy = new Map()
  const count = (type, what) => {
    if (!ranBy.has(type)) ranBy.set(type, { frames: 0, timers: 0 })
    ranBy.get(type)[what]++
  }
  /** the intervals alive, by id, each with the widget whose code set it, or null */
  const intervals = new Map()
  // the timeouts waiting to run, by id, each with its number in the order they were set, and its widget
  const timeouts = new Map()
  let set = 0
  /** @type {{ target: string, type: string, listener: unknown, capture: boolean, by: string | null }[]} */
  const listeners = []
  const withText = new WeakSet()
  const uploaded = new WeakSet()
  const textures = []
  /** the types of the widgets built */
  const built = new Set()
  /** the names of the scripts started */
  const started = new Set()

  // Whose code runs: a widget's, while its builder, onFrame or dispose() runs (__lysarkWatchWidgets,
  // below), and a script's, while the engine starts it, gives it a reveal step or a frame, or stops
  // it (__lysarkWatchScripts, below), and while what that code set to run later runs, a timer's or a
  // frame callback's, and what those set in turn; no one's otherwise, which is said as the scenes'
  // code. What starts then, a timer, a frame callback, a listener on the window or the document, is
  // that widget's or script's, and so is what is put on the page then, the first time it is there:
  // an element in the head, the body or the stage, a handler set as a property, an object in the 3D
  // world. What its code only puts back, a scene's handler it had set its own in place of, stays
  // whose it was. `type` is the widget's type or the script's key (whatWasLeft); `ticking` is
  // whether the engine's frame loop ran as the code started (requestAnimationFrame, below). Code of
  // a widget's or a script's run from anywhere else isn't followed: its listener when its event
  // comes, an observer's, a promise's or a three.js object's callback (docs/course-widgets.md, "What
  // a widget leaves"; docs/course-scripts.md, "What a script leaves")
  /** @type {{ type: string, ticking: boolean } | null} */
  let by = null
  /** the widget each element, handler and object in the world was put there by */
  const putBy = new WeakMap()
  /** each element, handler and object in the world on the page as a widget's code started or ended */
  const seen = new WeakSet()
  const placed = () => new Set([...elementsNow().map((e) => e.el), ...handlers().map((h) => h.fn), ...worldNow().map((w) => w.o)])
  const as = (type, run) => {
    const outer = by
    for (const x of placed()) seen.add(x)
    by = { type, ticking: window.__lysark?.isTicking?.() ?? true }
    try {
      return run()
    } finally {
      by = outer
      for (const x of placed()) {
        if (seen.has(x)) continue
        seen.add(x)
        putBy.set(x, type)
      }
    }
  }

  const frame = window.requestAnimationFrame
  window.requestAnimationFrame = function (callback) {
    if (typeof callback !== 'function') return frame.call(window, callback)
    const type = by?.type ?? null
    // the engine's frame loop, started by a widget's code (its wake()): the first frame asked for
    // once the loop runs, when it didn't as the code started (FrameLoop.start asks for it as it
    // starts). It counts as the widget's, but runs as no one's, and so do the frames the loop asks
    // for after it, so what the scenes' code does in them isn't said as the widget's
    let engine = false
    if (by && !by.ticking && window.__lysark?.isTicking?.()) {
      by.ticking = true
      engine = true
    }
    return frame.call(window, (time) => {
      ran.frames++
      if (type === null) return callback(time)
      count(type, 'frames')
      return engine ? callback(time) : as(type, () => callback(time))
    })
  }
  // a timer's run counts if it is an interval's, whenever it was set, or a timeout's set
  // once the deck had started, not one the page's own code set as it loaded. So what the
  // page had then is out of the count but for what runs in the second the check watches: a
  // frame loop (every frame callback counts) always, and an interval, or a timeout that sets
  // itself again, when it runs then; an interval alive at the start isn't counted as alive,
  // and a timeout that sets itself again waits in the count only once it has set itself again
  // since the start (docs/course-scenes.md, "What the check can't see"). A one-shot timeout is
  // seen only while it waits, or runs, in that second, which begins once the last slide
  // without a scene is shown and the frame loop has stopped: one a scene leaves that runs out
  // before then isn't.
  // The handler is given the `this` the browser gives the timer's. One given as a string
  // runs uncounted, and its timeout isn't known to wait (when it has run can't be seen);
  // its interval is still known to be alive
  const timer = (start, repeats) =>
    function (handler, ...rest) {
      const n = ++set
      const code = typeof handler !== 'function'
      const type = by?.type ?? null
      const id = start.call(
        window,
        code
          ? handler
          : function (...args) {
              if (!repeats) timeouts.delete(id)
              if (repeats || n > (window.__lysarkPageAtStart?.set ?? 0)) {
                ran.timers++
                if (type !== null) count(type, 'timers')
              }
              return type === null ? handler.apply(this, args) : as(type, () => handler.apply(this, args))
            },
        ...rest,
      )
      if (repeats) intervals.set(id, type)
      else if (!code) timeouts.set(id, { n, by: type })
      return id
    }
  window.setTimeout = timer(window.setTimeout, false)
  window.setInterval = timer(window.setInterval, true)
  // either clears either: the two share their ids
  for (const name of ['clearTimeout', 'clearInterval']) {
    const clear = window[name]
    window[name] = function (id) {
      intervals.delete(id)
      timeouts.delete(id)
      return clear.call(window, id)
    }
  }

  const where = (target) => (target === window ? 'window' : target === document ? 'document' : null)
  const add = EventTarget.prototype.addEventListener
  const remove = EventTarget.prototype.removeEventListener
  const capture = (options) => (typeof options === 'boolean' ? options : !!options?.capture)
  const at = (target, type, listener, options) =>
    listeners.findIndex((l) => l.target === target && l.type === type && l.listener === listener && l.capture === capture(options))
  // the page's own code: the lecture file's, not what the browser automation adds to the page
  const own = () => (new Error().stack ?? '').includes(document.URL.split('#')[0])
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    const target = where(this)
    const { once, signal } = typeof options === 'object' && options !== null ? options : {}
    // a listener that removes itself (once) is left out; one its signal removes, until it does
    if (target && listener && !once && !signal?.aborted && at(target, type, listener, options) < 0 && own()) {
      const entry = { target, type, listener, capture: capture(options), by: by?.type ?? null }
      listeners.push(entry)
      signal?.addEventListener('abort', () => {
        const i = listeners.indexOf(entry)
        if (i >= 0) listeners.splice(i, 1)
      })
    }
    return add.call(this, type, listener, options)
  }
  EventTarget.prototype.removeEventListener = function (type, listener, options) {
    const target = where(this)
    if (target) {
      const i = at(target, type, listener, options)
      if (i >= 0) listeners.splice(i, 1)
    }
    return remove.call(this, type, listener, options)
  }

  for (const context of [window.CanvasRenderingContext2D, window.OffscreenCanvasRenderingContext2D]) {
    if (!context) continue
    for (const name of ['fillText', 'strokeText']) {
      const draw = context.prototype[name]
      context.prototype[name] = function (...args) {
        withText.add(this.canvas)
        return draw.apply(this, args)
      }
    }
  }
  const bitmap = window.createImageBitmap
  if (bitmap) {
    window.createImageBitmap = function (source, ...rest) {
      const made = bitmap.call(window, source, ...rest)
      if (withText.has(source)) made.then((b) => withText.add(b)).catch(() => undefined)
      return made
    }
  }
  for (const context of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!context) continue
    for (const name of ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D']) {
      const upload = context.prototype[name]
      if (typeof upload !== 'function') continue
      context.prototype[name] = function (...args) {
        const source = args.find((a) => a !== null && typeof a === 'object' && withText.has(a))
        // each canvas once, though three.js uploads it again each time its scene is shown
        if (source && !uploaded.has(source)) {
          uploaded.add(source)
          textures.push(`${source.width} x ${source.height}`)
        }
        return upload.apply(this, args)
      }
    }
  }

  // where a scene's code could put an element: the page's head and body, and the stage's layers
  const parents = () =>
    [document.head, document.body, ...['stage', 'scene-layer', 'overlay-layer'].map((id) => document.getElementById(id))].filter(Boolean)
  const said = (el) =>
    `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${[...el.classList].map((c) => `.${c}`).join('')}`
  // a listener set as a property (window.onkeydown = …), which addEventListener never sees
  const handlers = () =>
    [
      ['window', window],
      ['document', document],
    ].flatMap(([name, target]) => {
      const found = []
      for (const key in target) if (key.startsWith('on') && typeof target[key] === 'function') found.push({ said: `${name} ${key}`, fn: target[key] })
      return found
    })
  // but for the slide shown, and the one before it as it fades out: the overlay's (src/overlay/overlay.ts)
  const elementsNow = () =>
    parents().flatMap((parent) =>
      [...parent.children].filter((el) => !el.matches('.slide-content')).map((el) => ({ el, said: `${said(el)} in ${said(parent)}` })),
    )
  const worldNow = () =>
    [...(window.__lysark?.sceneLayer?.scene?.children ?? [])].map((o) => ({ o, said: `${o.type}${o.name ? ` '${o.name}'` : ''}` }))
  window.__lysarkPage = () => ({
    frames: ran.frames,
    timers: ran.timers,
    ranBy: Object.fromEntries([...ranBy].map(([type, n]) => [type, { ...n }])),
    intervals: [...intervals].map(([id, type]) => ({ id, by: type })),
    set,
    timeouts: [...timeouts.values()],
    listeners: listeners.map((l) => ({ said: `${l.target} ${l.type}`, by: l.by })),
    handlers: handlers().map((h) => ({ ...h, by: putBy.get(h.fn) ?? null })),
    textures: [...textures],
    elements: elementsNow().map((e) => ({ ...e, by: putBy.get(e.el) ?? null })),
    world: worldNow().map((w) => ({ ...w, by: putBy.get(w.o) ?? null })),
    built: [...built],
    started: [...started],
  })

  // The widgets' code, run as theirs: recordGpuAtStart hands this the deck's handle as the deck sets
  // it, before the first slide is shown. The overlay builds a slide's widgets through the context the
  // slide engine gives each time it shows one (src/overlay/overlay.ts, src/engine/slide-engine.ts):
  // each builder runs as its widget's, and the onFrame and dispose() it gives too, read from its own
  // handle each time the overlay reads them, as the overlay reads them: a widget may give its
  // dispose() or take its onFrame away after it is built. What isn't a widget goes back to the
  // overlay as it came, which says it as it would
  window.__lysarkWatchWidgets = (lysark) => {
    const overlay = lysark?.overlay
    if (!overlay || typeof overlay.show !== 'function') return
    const show = overlay.show
    const widget = (ctx, spec) => {
      const type = String(spec?.type)
      built.add(type)
      const handle = as(type, () => ctx.createWidget(spec))
      if (handle === null || typeof handle !== 'object' || typeof handle.el !== 'object' || handle.el === null) return handle
      const watched = { el: handle.el }
      for (const name of ['onFrame', 'dispose']) {
        Object.defineProperty(watched, name, {
          enumerable: true,
          get: () => {
            const run = handle[name]
            return typeof run === 'function' ? (...args) => as(type, () => run.apply(handle, args)) : run
          },
        })
      }
      return watched
    }
    overlay.show = function (slide, chunks, ctx, ...rest) {
      const watched = typeof ctx?.createWidget === 'function' ? { ...ctx, createWidget: (spec) => widget(ctx, spec) } : ctx
      return show.call(this, slide, chunks, watched, ...rest)
    }
  }

  // A course's scripts' code, run as theirs (docs/course-scripts.md, "What a script leaves"), handed
  // the deck's handle as the widgets' is. The deck's one runner of scripts (src/features/scripts.ts)
  // is on it: its feature, which the deck's features call by name each time (src/engine/features.ts),
  // starts the slide's script as the slide is entered, once its scene is in place, gives it each
  // frame and stops it as the slide is left; and the deck gives it each reveal step through its
  // reveal (src/main.ts). Each runs as the script's: the start as the script of the slide entered,
  // the rest as the one running (`running`, none once it failed, when nothing more of it is
  // called). The runner's own code runs in it too, as the engine's code that builds a widget runs
  // as the widget's; none of it starts or puts anything on the page. A lecture file built before
  // the deck had scripts has no runner, and nothing is said as a script's
  window.__lysarkWatchScripts = (lysark) => {
    const runner = lysark?.scripts
    const feature = runner?.feature
    if (!feature || typeof feature.start !== 'function' || typeof runner.reveal !== 'function') return
    // a script's key, as whatWasLeft reads it (SCRIPT, above: this runs in the page, which has none of the module)
    const key = (name) => `script ${name}`
    const start = feature.start
    feature.start = function (entry, ...rest) {
      const name = entry?.slide?.script?.name
      // the runner starts none on a slide whose scene couldn't be shown
      if (typeof name !== 'string' || !entry.scene) return start.call(this, entry, ...rest)
      started.add(name)
      return as(key(name), () => start.call(this, entry, ...rest))
    }
    const asRunning = (call) =>
      function (...args) {
        const name = runner.running
        return typeof name === 'string' ? as(key(name), () => call.apply(this, args)) : call.apply(this, args)
      }
    if (typeof feature.stop === 'function') feature.stop = asRunning(feature.stop)
    if (typeof feature.frame === 'function') feature.frame = asRunning(feature.frame)
    runner.reveal = asRunning(runner.reveal)
  }
}

/**
 * Runs in the page before its own scripts: when the deck exposes
 * window.__lysark (src/main.ts, before the first frame is drawn), notes how
 * many geometries and textures three.js holds on the GPU, and its shader
 * programs by their material's type, so the check can compare them with a
 * slide without a scene once every scene has been shown.
 */
export function recordGpuAtStart() {
  let value
  Object.defineProperty(window, '__lysark', {
    configurable: true,
    get: () => value,
    set: (next) => {
      value = next
      window.__lysarkWatchWidgets?.(next)
      window.__lysarkWatchScripts?.(next)
      const info = next?.sceneLayer?.renderer?.info
      if (info?.memory && !window.__lysarkGpuAtStart) {
        const programs = (info.programs ?? []).map((program) => program.type)
        window.__lysarkGpuAtStart = { geometries: info.memory.geometries, textures: info.memory.textures, programs, gl: window.__lysarkGlObjects?.() }
      }
      // what the page has as the deck enters its first slide, once main.ts has added its own
      // listeners (after window.__lysark): watchPage's, which the slide without a scene is compared with
      const engine = next?.engine
      if (engine && typeof engine.start === 'function' && !window.__lysarkPageAtStart) {
        engine.start = function (...args) {
          delete engine.start
          const page = window.__lysarkPage?.()
          if (page) {
            window.__lysarkPageAtStart = {
              ...page,
              handlers: new Map(page.handlers.map((h) => [h.said, h.fn])),
              elements: new WeakSet(page.elements.map((e) => e.el)),
              world: new WeakSet(page.world.map((w) => w.o)),
            }
          }
          return engine.start(...args)
        }
      }
    },
  })
}

/**
 * Runs in the page on a slide with a scene: finds three.js's own lookup table
 * for lit materials (r185's DFG_LUT, 16 x 16), which the renderer makes at
 * the first lit frame and keeps for the page, whatever scene comes or goes.
 * It is not a scene's, so the GPU check allows it, and only it.
 */
function findThreeLut() {
  if (window.__lysarkThreeLut) return
  const { renderer } = window.__lysark.sceneLayer
  window.__lysark.sceneManager.active?.root.traverse((node) => {
    for (const material of [node.material].flat()) {
      if (!material || !renderer.properties.has(material)) continue
      const lut = renderer.properties.get(material).uniforms?.dfgLUT?.value
      if (lut?.isTexture && lut.name === 'DFG_LUT') window.__lysarkThreeLut = lut
    }
  })
}

/**
 * Runs in the page on a slide with a scene, once it is built: where the scene
 * as it runs differs from its description (docs/scene-catalogue.md). The
 * compiler and the editor take a scene's joints and anchors from its
 * description alone: a scene file's list pose sets the description's joints in
 * its order and is held to its limits, and an object hangs on its anchors. A
 * description that has drifted from its scene's code would let a pose set
 * joints the scene hasn't, or hold them to limits it doesn't, or hang an
 * object on an anchor it hasn't. An anchor counts only as a three.js object: a
 * robot's is a link looked up by name, undefined when the URDF has no such
 * link, and a label or camera on it only warns. Every channel of the scene is
 * one its description names, a joint or another channel (agilus-duo's ghost
 * joints), since the build checks the channels slides name against it; the
 * lecture's objects in the scene are anchors its description can't know.
 */
function compareWithDescription() {
  const { sceneManager, described, objects } = window.__lysark
  const name = sceneManager.activeSceneId
  const scene = sceneManager.active
  if (name === undefined || !scene) return null
  const description = described?.[name]
  if (!description) return { name, problems: ['the lecture file carries no description of it'] }
  const { path, joints, channels = [], anchors } = description
  const problems = []
  const list = (names) => `${names.length === 1 ? '' : 's'} ${names.join(', ')}`
  const has = Object.keys(scene.anchors).filter((anchor) => scene.anchors[anchor]?.isObject3D === true)
  // the lecture's own objects in the scene are anchors too (docs/scene-files.md)
  const placed = (objects?.[name] ?? []).map((object) => object.name)
  const unbuilt = anchors.filter((anchor) => !has.includes(anchor))
  const unnamed = has.filter((anchor) => !anchors.includes(anchor) && !placed.includes(anchor))
  if (unbuilt.length > 0) problems.push(`${path} names the anchor${list(unbuilt)}, which the scene hasn't`)
  if (unnamed.length > 0) problems.push(`the scene has the anchor${list(unnamed)}, which ${path} doesn't name`)
  for (const joint of joints) {
    const channel = scene.channels[joint.name]
    if (!channel) problems.push(`${path} names the joint ${joint.name}, which the scene has no channel for`)
    else if (Math.abs(channel.min - joint.min) > 1e-9 || Math.abs(channel.max - joint.max) > 1e-9) {
      problems.push(`the joint ${joint.name} goes from ${channel.min} to ${channel.max} in the scene, from ${joint.min} to ${joint.max} in ${path}`)
    }
  }
  // own keys only: a channel named like one of Object's members must not find it
  const absent = channels.filter((other) => !Object.hasOwn(scene.channels, other))
  if (absent.length > 0) problems.push(`${path} names the channel${list(absent)}, which the scene hasn't`)
  const named = [...joints.map((joint) => joint.name), ...channels]
  const unnamedChannels = Object.keys(scene.channels).filter((other) => !named.includes(other))
  if (unnamedChannels.length > 0) problems.push(`the scene has the channel${list(unnamedChannels)}, which ${path} doesn't name`)
  return { name, problems }
}

/**
 * lysark check: the lecture checked in a new browser, and checked once more in another if that run
 * lost the engine's WebGL context (checkAgainIfLost). In GitHub Actions a loss is also a warning
 * annotation, which can be read without signing in (scripts/ci-note.mjs), so a runner that loses
 * contexts shows, in the engine's own checks as in `lysark check` and `lysark site`.
 * @returns {Promise<{ ok: boolean, lines: string[], problems: string[], contextLost: number }>} `problems`: the lines that fail it, the first the one to lead with; `ok` when there are none; `contextLost`: the runs that lost the context, 0, 1 or 2
 */
export async function checkOffline(file) {
  const report = await checkAgainIfLost(() => checkOnce(file))
  if (report.contextLost > 0) ciWarning(`lysark check ${file}`, report.lines[0])
  return report
}

/** what the first of two runs found that its lost context may have caused, so the second's verdict stands for it */
const LOSS_MAY_CAUSE = new Set([
  // three.js logs an error for each shader it links while the context is lost
  'console',
  // a loss as three.js makes the engine's renderer keeps the deck from starting (countGlObjects):
  // what it threw, and anything else thrown before the deck could start, is filed here
  'start',
  // three's counts start again, and what it makes as it gives the context back counts as new
  'gpu',
])

/**
 * One run of the check (`run`, checkOnce in a new browser), and, if it lost the engine's WebGL
 * context, one more (docs/course-scenes.md, "Freed and counted"). With no loss the second time,
 * the second run's verdict stands, after a line saying the first lost it; with what the first run
 * found of a kind a loss can't cause, and the second found none of, added, said as the first run's:
 * a lecture's own error, request or leftover seen once is still its own. (Of a kind the second run
 * found too, only the second's are said: the first's are mostly the same findings, differing in
 * what changes between runs, a count or a blob: URL, but one the first run alone found of that
 * kind goes unsaid, another widget's leftover, say. The check fails either way, and the strings of
 * two runs aren't matched.) Lost again, the check fails,
 * the loss its first problem, before the errors the loss itself may cause. Exported for
 * scripts/check-offline.test.mjs, which runs it with stand-in runs.
 * @param {() => Promise<{ ok: boolean, lines: string[], problems: string[], lost: object[], found: Record<string, string[]> }>} run
 */
export async function checkAgainIfLost(run) {
  const first = await run()
  if (first.lost.length === 0) return { ok: first.ok, lines: first.lines, problems: first.problems, contextLost: 0 }
  const second = await run()
  const carried = Object.entries(first.found)
    .filter(([kind, found]) => !LOSS_MAY_CAUSE.has(kind) && found.length > 0 && (second.found[kind] ?? []).length === 0)
    .flatMap(([, found]) => found.map((problem) => `In the first run, whose WebGL context was lost: ${problem}`))
  if (second.lost.length === 0) {
    const line = `WebGL context: lost in the check's first run (${whenLost(first.lost)}), so the lecture was checked again in a new browser, with no loss`
    const problems = [...second.problems, ...carried]
    return { ok: problems.length === 0, lines: [line, ...second.lines, ...carried], problems, contextLost: 1 }
  }
  const line =
    `WebGL context: lost in both runs of the check (the first ${whenLost(first.lost)}; the second ${whenLost(second.lost)}), ` +
    "so the GPU lines can't be checked — a browser may lose it as it starts, before the deck draws anything in 3D, and a scene " +
    'that needs more of the GPU than the machine has may make it lose it: run the check again, and if it comes again, look at ' +
    'the slide named (docs/course-scenes.md, "Freed and counted")'
  return { ok: false, lines: [line, ...second.lines, ...carried], problems: [line, ...second.problems, ...carried], contextLost: 2 }
}

/**
 * A run whose deck didn't start (`timeout`, Playwright's first line on what it waited for): what
 * the page itself said, not just the timeout, so the problem it leads with is the page's own. What
 * the page threw is filed with the start, which it kept from happening: after a loss, the second
 * run's verdict stands for both (checkAgainIfLost). Exported for scripts/check-offline.test.mjs.
 */
export function didNotStart(timeout, pageErrors, consoleErrors, requests) {
  const lines = [
    `deck did not start: ${timeout}`,
    ...pageErrors.map((e) => `  pageerror: ${e}`),
    ...consoleErrors.map((e) => `  console.error: ${e}`),
    ...requests.map((r) => `  request: ${r}`),
  ]
  const found = {
    start: [`deck did not start: ${pageErrors[0] ?? consoleErrors[0] ?? timeout}`, ...pageErrors.map((e) => `pageerror: ${e}`)],
    console: consoleErrors.map((e) => `console.error: ${e}`),
    requests: requests.map((r) => `request: ${r}`),
  }
  return { ok: false, lines, problems: [...found.start, ...found.console, ...found.requests], found }
}

/** one run of lysark check, in a new browser: its report, the losses of the engine's WebGL context it noted (countGlObjects), and what it found by kind */
async function checkOnce(file) {
  const htmlPath = resolve(file)
  if (!existsSync(htmlPath)) {
    return { ok: false, lines: [`${htmlPath} not found`], problems: [`${htmlPath} not found`], lost: [], found: { start: [`${htmlPath} not found`] } }
  }
  const fileUrl = pathToFileURL(htmlPath).href
  // bounded: page.evaluate has no timeout of its own, and a page whose main thread never comes free
  // (a module looping as it loads, say) would hold the check for good
  const lostSoFar = (page) =>
    Promise.race([
      page.evaluate(() => window.__lysarkContextLosses?.() ?? []),
      new Promise((resolve) => setTimeout(() => resolve([]), 5000).unref()),
    ]).catch(() => [])

  const consoleErrors = []
  const secondThree = []
  const pageErrors = []
  const requests = [] // any network request at all is suspect under file://

  const browser = await launchChromium()
  try {
    const page = await browser.newPage()
    page.on('console', (msg) => {
      // a file the page couldn't load: Chromium's message doesn't name it, its location does. A data:
      // URL's location is the whole of it, megabytes of a model's or a picture's bytes: only its head
      const where = msg.location()?.url
      const missing = msg.type() === 'error' && /^Failed to load resource/.test(msg.text()) && where && where !== fileUrl
      const named = where?.startsWith('data:') ? `${where.slice(0, Math.min(where.indexOf(',') + 1 || 60, 60))}…` : where
      if (msg.type() === 'error') consoleErrors.push(missing ? `${msg.text()} (${named})` : msg.text())
      if (msg.type() === 'warning' && SECOND_THREE.test(msg.text())) secondThree.push(msg.text())
    })
    page.on('pageerror', (err) => pageErrors.push(err.message))
    let mediaBlobs = 0
    page.on('request', (req) => {
      // the document itself and inlined data: URIs are expected; anything else
      // (http(s), a sibling file, blob:) means an external dependency leaked in.
      // The one blob: allowed is a video or audio the page joined from its own
      // pieces (docs/media.md, the author's yes of 2026-11-30); a texture or a
      // script from a blob: still fails, as since scene-file step 9.
      const url = req.url()
      if (url === fileUrl || url.startsWith('data:')) return
      if (url.startsWith('blob:') && req.resourceType() === 'media') {
        mediaBlobs++
        return
      }
      requests.push(`${req.method()} ${url}`)
    })

    await page.addInitScript(countGlObjects)
    await page.addInitScript(watchPage)
    await page.addInitScript(recordGpuAtStart)
    try {
      await page.goto(fileUrl, { waitUntil: 'load' })
      await page.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })
    } catch (err) {
      return { ...didNotStart(String(err.message).split('\n')[0], pageErrors, consoleErrors, requests), lost: await lostSoFar(page) }
    }

    // step through every slide so scene builds/boundaries/scene-less all execute —
    // that is where a mesh/texture fetch would fire if one existed
    // three's lighting table is looked for once the slide's scene is built: a
    // large scene can take longer than the waits below, and until it is built
    // there is no scene to look in (goTo starts the transition at once)
    // (the wait is longer than a build that waits may take, BUILD_TIMEOUT_MS in
    // src/engine/scene-manager.ts, so a build that fails or never finishes is the
    // page's error, said with the others, and the deck goes on without it; a scene
    // that takes longer than the wait, working or waiting, fails the check)
    const lookForThreeLut = async (n) => {
      const built = await page
        .waitForFunction(() => !window.__lysark.sceneManager.busy, null, { timeout: 30000 })
        .then(() => true)
        .catch(() => false)
      if (!built) pageErrors.push(`slide ${n + 1}: its scene was still being put in place after 30 s`)
      else await page.evaluate(findThreeLut)
    }
    // each scene the lecture runs, compared once with its description
    const compared = new Map()
    const compareScene = async () => {
      const result = await page.evaluate(compareWithDescription)
      if (result && !compared.has(result.name)) compared.set(result.name, result.problems)
    }
    const slideCount = await page.evaluate(() => window.__lysark.engine.slideCount)
    const sceneless = []
    // every video and audio: on its slide, each must load or fail (a file this
    // browser can't decode logs an error, which fails the check): the probe
    // that CI's browser plays what the lecture has (docs/media.md)
    let mediaShown = 0
    const waitForMedia = async (n) => {
      // as many as the slide has, once the overlay has it in place (a scene's
      // crossfade can hold the slide back)
      const count = await page.evaluate(() => (window.__lysark.engine.current.fragments.join('').match(/data-lysark-media="/g) ?? []).length)
      if (count === 0) return
      mediaShown += count
      const placed = await page
        .waitForFunction((count) => document.querySelectorAll('.slide-content.shown video, .slide-content.shown audio').length >= count, count, {
          timeout: 15000,
        })
        .then(() => true)
        .catch(() => false)
      if (!placed) pageErrors.push(`slide ${n + 1}: its ${count} video and audio weren't on the page within 15 s`)
      const settled = await page
        .waitForFunction(() => window.__lysark.media?.settled() !== false, null, { timeout: 30000 })
        .then(() => true)
        .catch(() => false)
      if (!settled) pageErrors.push(`slide ${n + 1}: its video or audio didn't load within 30 s`)
    }
    /** the slide shown's reveal steps after its first, if it runs a course's script; none otherwise */
    const scriptSteps = () =>
      page.evaluate(() => (window.__lysark.engine.current.script ? window.__lysark.engine.current.fragments.length - 1 : 0))
    /** `count` reveal steps, each way ('next' or 'prev'), within the slide shown */
    const step = async (way, count) => {
      for (let n = 0; n < count; n++) {
        await page.evaluate((way) => window.__lysark.engine[way](), way)
        await page.waitForTimeout(150)
      }
    }
    for (let i = 0; i < slideCount; i++) {
      // a slide's video and audio are given their files as it is built, in
      // every reveal step, so stepping the slides is enough
      await page.evaluate((n) => window.__lysark.engine.goTo(n, 'forward'), i)
      await page.waitForTimeout(450) // transition + a few frames
      if (await page.evaluate(() => window.__lysark.engine.current.scene === undefined)) sceneless.push(i)
      else {
        await lookForThreeLut(i)
        await compareScene()
      }
      await waitForMedia(i)
      // a course's script is given each reveal step as it changes (docs/course-scripts.md): step
      // through a script slide's to its last, back to its first, and to its last again, so it is
      // given every step both ways and its slide is left from its last step, as → leaves it in
      // class, and one that fails at a reveal step, or as it is stopped after one, fails the check
      // here, not in class (the PDF never steps: its pages show every step)
      const steps = await scriptSteps()
      for (const way of ['next', 'prev', 'next']) await step(way, steps)
    }
    // the lecture's last slide, which the pass back over it never enters, is stepped back to its
    // first step here, so a script there is left from its first step too, as ← leaves it in class
    await step('prev', await scriptSteps())
    // and back across every boundary (suspend/restore paths). A script's slide, entered backward at
    // its last step, is stepped back to its first, so its script is given the steps after a
    // backward start, and is stopped from its first step too, as ← leaves it in class: what it
    // leaves, or how it fails, then, the check sees (docs/course-scripts.md, "What a script leaves")
    for (let i = slideCount - 2; i >= 0; i--) {
      await page.evaluate((n) => window.__lysark.engine.goTo(n, 'backward'), i)
      await page.waitForTimeout(300)
      await lookForThreeLut(i)
      await step('prev', await scriptSteps())
    }

    // KaTeX font integrity: a broken CSS inline pass drops fonts WITHOUT any
    // console error or network request, so the checks above are blind to it —
    // math would just render in a fallback serif. Assert the faces survived.
    const katexFaces = await page.evaluate(
      () => [...document.fonts].filter((f) => f.family.startsWith('KaTeX')).length,
    )

    // GPU memory (lysark-design.md §4.1): every scene has now been shown and put
    // away; on a slide without a scene, three.js must hold no more geometries
    // or textures than before the first scene, or src/scene/dispose.ts left one;
    // and the page no more WebGL objects of any kind, whoever made them
    // (docs/course-scenes.md, "Freed and counted")
    let gpu = { lines: ['GPU memory: not checked (no slide without a scene)'], problems: [] }
    if (sceneless.length > 0) {
      const slide = sceneless[sceneless.length - 1]
      await page.evaluate((n) => window.__lysark.engine.goTo(n, 'forward'), slide)
      await page.waitForFunction(() => !window.__lysark.sceneManager.busy && window.__lysark.sceneManager.active === null, null, { timeout: 15000 })
      const { start, now, lut } = await page.evaluate(() => {
        const { renderer } = window.__lysark.sceneLayer
        const { memory, programs } = renderer.info
        const lut = window.__lysarkThreeLut
        return {
          start: window.__lysarkGpuAtStart,
          now: {
            geometries: memory.geometries,
            textures: memory.textures,
            programs: (programs ?? []).map((program) => program.type),
            gl: window.__lysarkGlObjects?.(),
          },
          lut: lut !== undefined && renderer.properties.has(lut) ? 1 : 0,
        }
      })
      const ran = await page.evaluate(() => {
        const page = window.__lysarkPage?.()
        return { built: page?.built ?? [], started: page?.started ?? [] }
      })
      const lost = (await lostSoFar(page)).filter((event) => event.lost).length
      gpu = whatGpuHolds(slide, start, now, lut, ran, lost)
    }

    // what else a scene can leave (docs/course-scenes.md, "What else a scene leaves"): on the
    // same slide, once the engine's frame loop has stopped there (lysark-design.md §4), nothing
    // may run for a second, and the page may have no more intervals alive or timeouts waiting,
    // window or document listeners, elements in its head, body or the stage, or objects in the
    // 3D world than as the first slide started (watchPage). What a widget's or a script's code was
    // seen to start or add is said on a line of its own, the rest as the scenes' (docs/course-widgets.md,
    // "What a widget leaves"; docs/course-scripts.md, "What a script leaves"). And no canvas with
    // text in it may have become a texture, anywhere
    const textures = await page.evaluate(() => window.__lysarkPage?.().textures ?? [])
    const left = { lines: [], problems: [] }
    if (sceneless.length > 0) {
      const slide = sceneless[sceneless.length - 1]
      // the slide shown, the one before it gone (the overlay's swap waits a timer and two frames,
      // src/overlay/overlay.ts), and the frame loop stopped, or 5 s gone
      await page
        .waitForFunction(
          () => document.querySelectorAll('.slide-content').length === 1 && !!document.querySelector('.slide-content.shown') && !window.__lysark.isTicking(),
          null,
          { timeout: 5000 },
        )
        .catch(() => undefined)
      const before = await page.evaluate(() => window.__lysarkPage())
      await page.waitForTimeout(1000)
      const now = await page.evaluate(() => {
        const page = window.__lysarkPage()
        const start = window.__lysarkPageAtStart
        // those here now that weren't as the first slide started, one by one
        const more = (now, then) => {
          const rest = then.map((x) => x.said)
          return now.filter((x) => {
            const at = rest.indexOf(x.said)
            if (at >= 0) rest.splice(at, 1)
            return at < 0
          })
        }
        const alive = new Set((start?.intervals ?? []).map((i) => i.id))
        const whose = ({ said, by }) => ({ said, by })
        // each with the widget or script whose code started or added it (its key, whatWasLeft), or null (watchPage)
        return {
          recorded: start !== undefined,
          frames: page.frames,
          timers: page.timers,
          ranBy: page.ranBy,
          built: page.built,
          started: page.started,
          ticking: window.__lysark.isTicking(),
          intervals: page.intervals.filter((i) => !alive.has(i.id)).map((i) => i.by),
          // set once the deck had started, and still to run
          waiting: start ? page.timeouts.filter((t) => t.n > start.set).map((t) => t.by) : [],
          listeners: [
            ...more(page.listeners, start?.listeners ?? []),
            // set as a property since, or set to another function
            ...page.handlers.filter((h) => start?.handlers.get(h.said) !== h.fn),
          ].map(whose),
          elements: page.elements.filter((e) => !start?.elements.has(e.el)).map(whose),
          world: page.world.filter((w) => !start?.world.has(w.o)).map(whose),
        }
      })
      const said = whatWasLeft(slide, before, now)
      left.lines.push(...said.lines)
      left.problems.push(...said.problems)
    } else {
      // as the GPU's: a lecture whose every slide has a scene is fine, but not checked for this
      left.lines.push('Still running, and left on the page by the scenes: not checked (no slide without a scene)')
    }
    const drawnText = `Text drawn into a WebGL texture: ${
      textures.length > 0
        ? `${plural(textures.length, 'canvas', 'canvases')} (${textures.join(', ')}) — text is never drawn in the 3D scene: put it on the slide, or in a label anchored to the scene (lysark-design.md §4.2)`
        : 'none'
    }`
    left.lines.push(drawnText)
    if (textures.length > 0) left.problems.push(drawnText)

    const katex = `KaTeX @font-face rules: ${katexFaces} (expect ≥ ${MIN_KATEX_FACES})`
    const twoThrees = "three.js: two copies in the file, the engine's and another; a course scene that imports three must get the engine's (docs/course-scenes.md)"
    const lines = [
      `slides stepped: ${slideCount} (forward + backward)`,
      `console errors: ${consoleErrors.length}`,
      `uncaught exceptions: ${pageErrors.length}`,
      `external/network requests: ${requests.length}`,
      ...(mediaShown > 0 ? [`video and audio: ${mediaShown} shown, played through ${mediaBlobs} blob: request${mediaBlobs === 1 ? '' : 's'} the page made`] : []),
      katex,
      ...(compared.size > 0
        ? [`scenes as described: ${[...compared].map(([name, problems]) => `${name} ${problems.length === 0 ? 'yes' : 'no'}`).join(', ')}`]
        : []),
      ...[...compared].flatMap(([name, problems]) => problems.map((problem) => `  ${name}: ${problem}`)),
      ...gpu.lines,
      ...left.lines,
      ...(secondThree.length > 0 ? [twoThrees] : []),
      ...consoleErrors.map((e) => `  console.error: ${e}`),
      ...secondThree.map((e) => `  console.warn: ${e}`),
      ...pageErrors.map((e) => `  pageerror: ${e}`),
      ...requests.map((r) => `  request: ${r}`),
    ]
    // the lines that fail the check, each as it is said above, by kind (checkAgainIfLost keeps the
    // kinds a lost context can't cause), the page's own errors first: the first is the one `lysark
    // site` leads with, so the run's annotation names the problem
    const found = {
      console: consoleErrors.map((e) => `console.error: ${e}`),
      page: pageErrors.map((e) => `pageerror: ${e}`),
      requests: requests.map((r) => `request: ${r}`),
      three: secondThree.length > 0 ? [twoThrees] : [],
      katex: katexFaces >= MIN_KATEX_FACES ? [] : [katex],
      scenes: [...compared].flatMap(([name, problems]) => problems.map((problem) => `${name}: ${problem}`)),
      gpu: gpu.problems,
      left: left.problems,
    }
    const problems = Object.values(found).flat()
    return { ok: problems.length === 0, lines, problems, lost: await lostSoFar(page), found }
  } finally {
    await browser.close()
  }
}
