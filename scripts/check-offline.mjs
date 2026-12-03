// Single-file offline acceptance test (lysark-design.md §9b): load a student
// file over a real file:// URL — no server — step every slide, and assert ZERO
// console errors, uncaught exceptions, or (attempted) network requests, and one
// three.js in the file. This is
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
 * the shader programs three.js keeps for the page once a scene has had
 * shadows: its shadow map draws with its own two materials, which it makes
 * once and never frees (WebGLShadowMap.js), so they aren't a scene's
 */
const SHADOW_PROGRAMS = ['MeshDepthMaterial', 'MeshDistanceMaterial']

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

/** @returns {Promise<{ ok: boolean, lines: string[] }>} */
export async function checkOffline(file) {
  const htmlPath = resolve(file)
  if (!existsSync(htmlPath)) return { ok: false, lines: [`${htmlPath} not found`] }
  const fileUrl = pathToFileURL(htmlPath).href

  const consoleErrors = []
  const secondThree = []
  const pageErrors = []
  const requests = [] // any network request at all is suspect under file://

  const browser = await launchChromium()
  try {
    const page = await browser.newPage()
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text())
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
    await page.addInitScript(recordGpuAtStart)
    try {
      await page.goto(fileUrl, { waitUntil: 'load' })
      await page.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })
    } catch (err) {
      // report what the page itself said, not just the timeout
      return {
        ok: false,
        lines: [
          `deck did not start: ${String(err.message).split('\n')[0]}`,
          ...pageErrors.map((e) => `  pageerror: ${e}`),
          ...consoleErrors.map((e) => `  console.error: ${e}`),
          ...requests.map((r) => `  request: ${r}`),
        ],
      }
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
    let gpu = { ok: true, lines: ['GPU memory: not checked (no slide without a scene)'] }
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
      // the shader programs a scene left: those now that weren't there before the first scene,
      // but for the shadow map's own, which three.js keeps for the page (WebGLShadowMap.js)
      const left = [...now.programs]
      for (const type of start?.programs ?? []) {
        const at = left.indexOf(type)
        if (at >= 0) left.splice(at, 1)
      }
      const shadows = left.filter((type) => SHADOW_PROGRAMS.includes(type)).length
      const programsLeft = left.filter((type) => !SHADOW_PROGRAMS.includes(type))
      const memorySame = start !== undefined && now.geometries === start.geometries && now.textures === start.textures + lut
      const was = start ? `${start.geometries} geometries, ${start.textures} textures, ${start.programs.length} shader programs` : 'not recorded'
      // the WebGL objects alive now that weren't before the first scene, of each kind, but for
      // three.js's own lighting table and the shadow map's programs, which the line above names
      const allowed = { textures: lut, programs: shadows }
      const glLeft = Object.fromEntries(
        Object.entries(now.gl ?? {}).map(([kind, n]) => [kind, Math.max(0, n - (start?.gl?.[kind] ?? 0) - (allowed[kind] ?? 0))]),
      )
      const glSame = start?.gl !== undefined && now.gl !== undefined && Object.values(glLeft).every((n) => n === 0)
      gpu = {
        ok: memorySame && programsLeft.length === 0 && glSame,
        lines: [
          `GPU memory on slide ${slide + 1} (no scene), after every scene: ${now.geometries} geometries, ${now.textures} textures, ` +
            `${now.programs.length} shader programs (before the first scene: ${was}` +
            `${lut ? "; three.js's own lighting table since: 1 texture" : ''}` +
            `${shadows ? `; the shadow map's own programs since: ${shadows}` : ''})` +
            `${memorySame ? '' : ' — a scene left GPU memory behind'}` +
            `${programsLeft.length ? ` — scenes left shader programs behind: ${programsLeft.join(', ')}` : ''}`,
          now.gl === undefined
            ? 'WebGL objects: not counted (the page made no WebGL context the check could see)'
            : `WebGL objects left behind by the scenes, of every kind: ${glObjects(glLeft)}` +
              `${glSame ? '' : ' — something a scene made is still on the GPU, which the sweep (src/scene/dispose.ts) did not free (docs/course-scenes.md, "Freed and counted")'}`,
        ],
      }
    }

    const ok =
      consoleErrors.length === 0 &&
      secondThree.length === 0 &&
      pageErrors.length === 0 &&
      requests.length === 0 &&
      [...compared.values()].every((problems) => problems.length === 0) &&
      katexFaces >= MIN_KATEX_FACES &&
      gpu.ok
    const lines = [
      `slides stepped: ${slideCount} (forward + backward)`,
      `console errors: ${consoleErrors.length}`,
      `uncaught exceptions: ${pageErrors.length}`,
      `external/network requests: ${requests.length}`,
      ...(mediaShown > 0 ? [`video and audio: ${mediaShown} shown, played through ${mediaBlobs} blob: request${mediaBlobs === 1 ? '' : 's'} the page made`] : []),
      `KaTeX @font-face rules: ${katexFaces} (expect ≥ ${MIN_KATEX_FACES})`,
      ...(compared.size > 0
        ? [`scenes as described: ${[...compared].map(([name, problems]) => `${name} ${problems.length === 0 ? 'yes' : 'no'}`).join(', ')}`]
        : []),
      ...[...compared].flatMap(([name, problems]) => problems.map((problem) => `  ${name}: ${problem}`)),
      ...gpu.lines,
      ...(secondThree.length > 0
        ? ['three.js: two copies in the file, the engine\'s and another; a course scene that imports three must get the engine\'s (docs/course-scenes.md)']
        : []),
      ...consoleErrors.map((e) => `  console.error: ${e}`),
      ...secondThree.map((e) => `  console.warn: ${e}`),
      ...pageErrors.map((e) => `  pageerror: ${e}`),
      ...requests.map((r) => `  request: ${r}`),
    ]
    return { ok, lines }
  } finally {
    await browser.close()
  }
}
