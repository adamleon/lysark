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
 */
function countGlObjects() {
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
}

/** a count of WebGL objects, as a line says it: "1 texture, 2 framebuffers" (the kinds are countGlObjects') */
function glObjects(counts) {
  const one = { queries: 'query' }
  const said = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${n === 1 ? (one[kind] ?? kind.replace(/s$/, '').replace(/s objects$/, ' object')) : kind}`)
  return said.length > 0 ? said.join(', ') : 'none'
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
 */
function watchPage() {
  const ran = { frames: 0, timers: 0 }
  const intervals = new Set()
  // the timeouts waiting to run, by id, each with its number in the order they were set
  const timeouts = new Map()
  let set = 0
  /** @type {{ target: string, type: string, listener: unknown, capture: boolean }[]} */
  const listeners = []
  const withText = new WeakSet()
  const uploaded = new WeakSet()
  const textures = []

  const frame = window.requestAnimationFrame
  window.requestAnimationFrame = function (callback) {
    if (typeof callback !== 'function') return frame.call(window, callback)
    return frame.call(window, (time) => {
      ran.frames++
      return callback(time)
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
      const id = start.call(
        window,
        code
          ? handler
          : function (...args) {
              if (!repeats) timeouts.delete(id)
              if (repeats || n > (window.__lysarkPageAtStart?.set ?? 0)) ran.timers++
              return handler.apply(this, args)
            },
        ...rest,
      )
      if (repeats) intervals.add(id)
      else if (!code) timeouts.set(id, n)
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
      const entry = { target, type, listener, capture: capture(options) }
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
  window.__lysarkPage = () => ({
    frames: ran.frames,
    timers: ran.timers,
    intervals: intervals.size,
    set,
    timeouts: [...timeouts.values()],
    listeners: listeners.map((l) => `${l.target} ${l.type}`),
    handlers: handlers(),
    textures: [...textures],
    // but for the slide shown, and the one before it as it fades out: the overlay's (src/overlay/overlay.ts)
    elements: parents().flatMap((parent) =>
      [...parent.children].filter((el) => !el.matches('.slide-content')).map((el) => ({ el, said: `${said(el)} in ${said(parent)}` })),
    ),
    world: [...(window.__lysark?.sceneLayer?.scene?.children ?? [])].map((o) => ({ o, said: `${o.type}${o.name ? ` '${o.name}'` : ''}` })),
  })
}

/**
 * Runs in the page before its own scripts: when the deck exposes
 * window.__lysark (src/main.ts, before the first frame is drawn), notes how
 * many geometries and textures three.js holds on the GPU, and its shader
 * programs by their material's type, so the check can compare them with a
 * slide without a scene once every scene has been shown.
 */
function recordGpuAtStart() {
  let value
  Object.defineProperty(window, '__lysark', {
    configurable: true,
    get: () => value,
    set: (next) => {
      value = next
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

/** @returns {Promise<{ ok: boolean, lines: string[], problems: string[] }>} `problems`: the lines that fail it, the first the one to lead with; `ok` when there are none */
export async function checkOffline(file) {
  const htmlPath = resolve(file)
  if (!existsSync(htmlPath)) return { ok: false, lines: [`${htmlPath} not found`], problems: [`${htmlPath} not found`] }
  const fileUrl = pathToFileURL(htmlPath).href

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
      // report what the page itself said, not just the timeout: the problem it leads with is the page's own
      const timeout = String(err.message).split('\n')[0]
      const lines = [
        `deck did not start: ${timeout}`,
        ...pageErrors.map((e) => `  pageerror: ${e}`),
        ...consoleErrors.map((e) => `  console.error: ${e}`),
        ...requests.map((r) => `  request: ${r}`),
      ]
      const problems = [
        `deck did not start: ${pageErrors[0] ?? consoleErrors[0] ?? timeout}`,
        ...pageErrors.map((e) => `pageerror: ${e}`),
        ...consoleErrors.map((e) => `console.error: ${e}`),
        ...requests.map((r) => `request: ${r}`),
      ]
      return { ok: false, lines, problems }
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
    }
    // and back across every boundary (suspend/restore paths)
    for (let i = slideCount - 2; i >= 0; i--) {
      await page.evaluate((n) => window.__lysark.engine.goTo(n, 'backward'), i)
      await page.waitForTimeout(300)
      await lookForThreeLut(i)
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
      const memory =
        `GPU memory on slide ${slide + 1} (no scene), after every scene: ${now.geometries} geometries, ${now.textures} textures, ` +
        `${now.programs.length} shader programs (before the first scene: ${was}` +
        `${lut ? "; three.js's own lighting table since: 1 texture" : ''})` +
        `${memorySame ? '' : ' — a scene left GPU memory behind'}` +
        `${programsLeft.length ? ` — scenes left shader programs behind: ${programsLeft.join(', ')}` : ''}`
      const objects =
        now.gl === undefined
          ? 'WebGL objects: not counted (the page made no WebGL context the check could see)'
          : `WebGL objects left behind by the scenes, of every kind: ${glObjects(glLeft)}` +
            `${glSame ? '' : ' — something a scene made is still on the GPU, which the sweep (src/scene/dispose.ts) did not free (docs/course-scenes.md, "Freed and counted")'}`
      gpu = {
        lines: [memory, objects],
        problems: [...(memorySame && programsLeft.length === 0 ? [] : [memory]), ...(glSame ? [] : [objects])],
      }
    }

    // what else a scene can leave (docs/course-scenes.md, "What else a scene leaves"): on the
    // same slide, once the engine's frame loop has stopped there (lysark-design.md §4), nothing
    // may run for a second, and the page may have no more intervals alive or timeouts waiting,
    // window or document listeners, elements in its head, body or the stage, or objects in the
    // 3D world than as the first slide started (watchPage). And no canvas with text in it may
    // have become a texture, anywhere
    const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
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
          const rest = [...then]
          return now.filter((x) => {
            const at = rest.indexOf(x)
            if (at >= 0) rest.splice(at, 1)
            return at < 0
          })
        }
        return {
          recorded: start !== undefined,
          frames: page.frames,
          timers: page.timers,
          ticking: window.__lysark.isTicking(),
          intervals: Math.max(0, page.intervals - (start?.intervals ?? 0)),
          // set once the deck had started, and still to run
          waiting: start ? page.timeouts.filter((n) => n > start.set).length : 0,
          listeners: [
            ...more(page.listeners, start?.listeners ?? []),
            // set as a property since, or set to another function
            ...page.handlers.filter((h) => start?.handlers.get(h.said) !== h.fn).map((h) => h.said),
          ],
          elements: page.elements.filter((e) => !start?.elements.has(e.el)).map((e) => e.said),
          world: page.world.filter((w) => !start?.world.has(w.o)).map((w) => w.said),
        }
      })
      const frames = now.frames - before.frames
      const timers = now.timers - before.timers
      const running = [
        ...(now.intervals > 0 ? [`${plural(now.intervals, 'interval')} (setInterval)`] : []),
        ...(now.waiting > 0 ? [`${plural(now.waiting, 'timeout')} waiting to run (setTimeout)`] : []),
        ...(frames > 0
          ? [
              `${plural(frames, 'frame callback')} in 1 s` +
                (now.ticking ? " (the engine's frame loop hasn't stopped)" : " (a frame loop of a scene's own: the engine's has stopped)"),
            ]
          : []),
        ...(timers > 0 ? [`${plural(timers, 'timer callback')} in 1 s`] : []),
      ]
      const leftOn = [
        ...(now.listeners.length > 0 ? [`${plural(now.listeners.length, 'listener')}: ${now.listeners.join(', ')}`] : []),
        ...(now.elements.length > 0 ? [`${plural(now.elements.length, 'element')}: ${now.elements.join(', ')}`] : []),
        ...(now.world.length > 0
          ? [`${plural(now.world.length, 'object')} in the 3D world outside every scene: ${now.world.join(', ')}`]
          : []),
      ]
      const stillRunning =
        `Still running on slide ${slide + 1} (no scene), after every scene: ${running.join(', ') || 'nothing'}` +
        (running.length > 0
          ? ' — something keeps running after its scene is put away: a scene starts what its own code runs in build(), not as its file loads, stops it in serialize(), which the engine calls as the deck leaves it, and starts it again in restore() (docs/course-scenes.md, "What else a scene leaves")'
          : '')
      const leftOnPage = now.recorded
        ? `Left on the page by the scenes: ${leftOn.join('; ') || 'nothing'}` +
          (leftOn.length > 0
            ? ' — a scene is put away by taking its root out of the 3D world and freeing what it holds; what its own code puts anywhere else, it takes away in serialize() and puts back in restore() (docs/course-scenes.md, "What else a scene leaves")'
            : '')
        : "Left on the page by the scenes: not checked, as the page as the first slide started wasn't recorded"
      left.lines.push(stillRunning, leftOnPage)
      if (running.length > 0) left.problems.push(stillRunning)
      if (!now.recorded || leftOn.length > 0) left.problems.push(leftOnPage)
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
    // the lines that fail the check, each as it is said above, the page's own errors first: the
    // first is the one `lysark site` leads with, so the run's annotation names the problem
    const problems = [
      ...consoleErrors.map((e) => `console.error: ${e}`),
      ...pageErrors.map((e) => `pageerror: ${e}`),
      ...requests.map((r) => `request: ${r}`),
      ...(secondThree.length > 0 ? [twoThrees] : []),
      ...(katexFaces >= MIN_KATEX_FACES ? [] : [katex]),
      ...[...compared].flatMap(([name, problems]) => problems.map((problem) => `${name}: ${problem}`)),
      ...gpu.problems,
      ...left.problems,
    ]
    return { ok: problems.length === 0, lines, problems }
  } finally {
    await browser.close()
  }
}
