// usage: node scripts/check-looks.mjs <looks.html>
//
// Runs the test course's looks lecture (test/course/lectures/looks) and checks
// what each slide's look does to its scene, which lysark check can't see
// (docs/looks.md). On each slide, found by its id:
//
// - between frames, the scene is as it was built: no toon twin and no outline
//   hull is left in it (a look changes the scene only while it draws);
// - while a toon slide draws, every lit material (standard, Phong, Lambert) is
//   a toon one, and what isn't lit stays; on any other slide nothing is toon;
// - while any slide draws, each mesh's materials have the texture, cut-out,
//   sides and see-through they have between frames (a toon twin takes them);
// - while an outline slide draws, each mesh that gets an outline has one hull
//   (lit, opaque, one-sided: not the see-through ghost, the cut-out sign or a
//   frame's axes), and no other mesh has one; on any other slide no mesh has;
// - three.js has a shader program for each look the slide has (for toon, at
//   least one: there is one for each variant, with a texture, cut out,
//   see-through), and none for a look it hasn't: once a look is switched off
//   within the running scene
//   (arm-none, and between the arm's looks) and once the scene is put away
//   (end), the look's run has freed what it made, and three.js the programs;
//
// and no console error or warning on the way (the look slot reports a look
// that draws a frame other than once), but three.js's note that the KUKA's
// meshes are Z-up, which its loader turns as it should, and the GL driver's
// performance notes on CI's software OpenGL.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/check-looks.mjs <looks.html>')
  process.exit(2)
}

const LIT = ['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshPhongMaterial', 'MeshLambertMaterial']
/**
 * each slide's looks; a kind of material that isn't lit that a toon slide
 * must keep while it draws; whether the slide has see-through meshes, which an
 * outline must leave out
 */
const SLIDES = [
  { id: 'pendulum-toon', looks: ['toon'] },
  { id: 'pendulum-outline', looks: ['outline'] },
  { id: 'pendulum-both', looks: ['toon', 'outline'] },
  { id: 'arm-toon', looks: ['toon'], unlit: 'MeshBasicMaterial' },
  { id: 'arm-none', looks: [] },
  { id: 'arm-toon-again', looks: ['toon'], unlit: 'MeshBasicMaterial' },
  { id: 'arm-outline', looks: ['outline'] },
  { id: 'arm-both', looks: ['toon', 'outline'], unlit: 'MeshBasicMaterial' },
  { id: 'agilus-toon', looks: ['toon'] },
  { id: 'duo-toon', looks: ['toon'] },
  { id: 'duo-outline', looks: ['outline'], seeThrough: true },
  { id: 'duo-both', looks: ['toon', 'outline'], seeThrough: true },
]

const problems = []
const passed = []
/** what a frame found, without each mesh's materials, for a line that reports it */
const brief = ({ kept, ...rest }) => rest
const check = (ok, what, got) => (ok ? passed : problems).push(`${what}${got === undefined ? '' : ` (got ${JSON.stringify(got)})`}`)

const browser = await launchChromium()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const messages = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error' && msg.type() !== 'warning') return
    if (msg.text().startsWith('THREE.ColladaLoader: You are loading an asset with a Z-UP coordinate system.')) return
    if (/^\[\.WebGL-\w+\]GL Driver Message \(OpenGL, Performance,/.test(msg.text())) return
    messages.push(`${msg.type()}: ${msg.text()}`)
  })
  page.on('pageerror', (err) => messages.push(`pageerror: ${err.message}`))
  await page.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'load' })
  await page.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })
  // what the scene has: as it is, and as each draw sees it
  await page.evaluate((LIT) => {
    window.__lysarkLooked = (scene) => {
      const kinds = {}
      let hulls = 0
      let wrong = 0
      let seeThrough = 0
      /** each mesh's materials: whether each has a texture, is cut out, its sides, whether it is see-through */
      const kept = {}
      scene.traverse((node) => {
        if (!node.isMesh) return
        if (node.name === 'look-outline') {
          hulls++
          return
        }
        const materials = [node.material].flat()
        for (const material of materials) kinds[material.type] = (kinds[material.type] ?? 0) + 1
        kept[node.uuid] = materials.map((m) => `${m.map ? 'texture' : '-'} ${m.alphaTest > 0 ? 'cut' : '-'} ${m.side} ${m.transparent ? 'see-through' : '-'}`).join(', ')
        // lit and see-through: the ghost robot (the floor's shadow is see-through too, and not lit)
        if (materials.some((m) => m.transparent && (LIT.includes(m.type) || m.type === 'MeshToonMaterial'))) seeThrough++
        // what src/scene/looks/outline.ts outlines, with a toon twin standing for its material
        const outlined =
          !node.isSkinnedMesh &&
          !node.isInstancedMesh &&
          materials.length > 0 &&
          materials.every(
            (m) =>
              (LIT.includes(m.type) || m.type === 'MeshToonMaterial') &&
              m.visible &&
              !m.transparent &&
              m.alphaTest === 0 &&
              !m.alphaHash &&
              !m.alphaMap &&
              m.side === 0,
          )
        const own = node.children.filter((child) => child.name === 'look-outline').length
        if (own !== (outlined ? 1 : 0)) wrong++
      })
      return { kinds, hulls, wrong, seeThrough, kept }
    }
    const renderer = window.__lysark.sceneLayer.renderer
    const render = renderer.render.bind(renderer)
    renderer.render = (scene, camera) => {
      window.__lysarkDrawn = window.__lysarkLooked(scene)
      render(scene, camera)
    }
  }, LIT)

  /** shows the slide with this id, once its scene is built */
  const show = async (id) => {
    const index = await page.evaluate((id) => window.__lysark.engine.opts.slides.findIndex((s) => s.id === id), id)
    if (index < 0) throw new Error(`the lecture has no slide '${id}'`)
    await page.evaluate((n) => window.__lysark.engine.goTo(n, 'forward'), index)
    await page.waitForFunction(() => !window.__lysark.sceneManager.busy, null, { timeout: 15000 })
    await page.waitForTimeout(600)
  }
  /** three.js's shader programs for each look */
  const programs = () =>
    page.evaluate(() => {
      const all = window.__lysark.sceneLayer.renderer.info.programs ?? []
      return { toon: all.filter((p) => p.type === 'MeshToonMaterial').length, outline: all.filter((p) => p.name === 'look-outline').length }
    })
  /** one frame drawn now: the scene before it, during it, after it, and three.js's programs */
  const frame = async () => ({
    ...(await page.evaluate(() => {
      const L = window.__lysark
      const before = window.__lysarkLooked(L.sceneLayer.scene)
      window.__lysarkDrawn = null
      if (L.sceneManager.active) L.sceneLayer.render()
      return { before, drawn: window.__lysarkDrawn, after: window.__lysarkLooked(L.sceneLayer.scene) }
    })),
    programs: await programs(),
  })

  for (const { id, looks, unlit, seeThrough } of SLIDES) {
    await show(id)
    const { before, drawn, after, programs } = await frame()
    check(
      !before.kinds.MeshToonMaterial && !after.kinds.MeshToonMaterial && before.hulls === 0 && after.hulls === 0,
      `${id}: between frames the scene is as it was built`,
      [brief(before), brief(after)],
    )
    if (!drawn) {
      check(false, `${id}: the scene draws`)
      continue
    }
    const changed = Object.keys(before.kept).filter((uuid) => drawn.kept[uuid] !== before.kept[uuid])
    check(
      changed.length === 0,
      `${id}: while it draws, each mesh's materials keep their texture, cut-out, sides and see-through`,
      changed.map((uuid) => [before.kept[uuid], drawn.kept[uuid]]),
    )
    const litDrawn = LIT.filter((type) => drawn.kinds[type])
    if (looks.includes('toon')) {
      check(drawn.kinds.MeshToonMaterial > 0 && litDrawn.length === 0, `${id}: while it draws, every lit material is toon`, drawn.kinds)
      if (unlit) check(before.kinds[unlit] > 0 && drawn.kinds[unlit] === before.kinds[unlit], `${id}: what isn't lit stays (${unlit})`, [before.kinds[unlit], drawn.kinds[unlit]])
      check(programs.toon > 0, `${id}: three.js has a toon program`, programs.toon)
    } else {
      check(!drawn.kinds.MeshToonMaterial && litDrawn.length > 0, `${id}: nothing is toon`, drawn.kinds)
      check(programs.toon === 0, `${id}: no toon program`, programs.toon)
    }
    if (looks.includes('outline')) {
      check(drawn.hulls > 0 && drawn.wrong === 0, `${id}: while it draws, each mesh that gets an outline has one hull, and no other mesh has`, brief(drawn))
      if (seeThrough) check(drawn.seeThrough > 0, `${id}: has see-through meshes, which get no outline`, drawn.seeThrough)
      check(programs.outline === 1, `${id}: three.js has the outline program`, programs.outline)
    } else {
      check(drawn.hulls === 0, `${id}: no mesh has an outline`, drawn.hulls)
      check(programs.outline === 0, `${id}: no outline program`, programs.outline)
    }
  }

  await show('end')
  const left = await programs()
  check(left.toon === 0 && left.outline === 0, "end: the looks' programs are gone with the scene", left)

  check(messages.length === 0, 'no console error or warning', messages)
} finally {
  await browser.close()
}

for (const line of passed) console.log(`✓ ${line}`)
for (const line of problems) {
  console.log(`✗ ${line}`)
  ciError('check-looks', line)
}
if (problems.length > 0) process.exit(1)
console.log('The looks lecture draws as it should.')
