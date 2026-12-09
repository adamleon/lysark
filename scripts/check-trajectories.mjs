// usage: node scripts/check-trajectories.mjs <trajectories.html>
//
// Runs the test course's trajectory lecture (test/course/lectures/trajectories)
// and checks what its slides do as they run, which lysark check can't see: no
// engine lecture has a trajectory, and steps 13 and 14 of
// docs/lysark-for-others-proposal.md move the code that runs them. On each
// slide, found by its id:
//
// - every widget the slide has is on the page (a widget whose builder gives up
//   is left out without an error: a joints graph without samples, say);
// - the traces: both on the two slider slides, none anywhere else;
// - idle moves its joints' setpoints, and its label shows once the camera,
//   which looks at the swept tool, has stopped following it; the slide after it puts those it
//   doesn't set back where the scene is built with them, also when a slide
//   without a scene came between, and after the trajectories ran;
// - a trajectory plays: the joints get their playback once eased to the start,
//   a profile moves them by itself, and the path slider moves them;
// - a profile's anchored label shows, with a dwell (the motion settles in it)
//   and without one (it never settles: once the camera has arrived);
// - the markers: a curve's shows the time, under `auto` (the robot is at the
//   profile's s of it) and under `time` (the comparison's marker is where it
//   is), and the joints graph's shows s;
// - a comparison shows the slide's `label` as its title, or without one the
//   quantity it shows;
// - the toggle swaps which robot of agilus-duo is the ghost, and a toggle on a
//   slide without a trajectory starts at the first robot, whatever the toggle
//   before it was left at, its joints (both robots') where the scene is built
//   with them, not where the comparison left them;
// - leaving a trajectory's slide for one without a scene frees its playback
//   and traces;
// - in the PDF's print theme, a profile (with a dwell and without), a time
//   profile and a comparison hold the end of their leg, settled, with their
//   plots' markers at the end; and idle doesn't sweep, but holds the slide's
//   pose, settled, its label shown;
//
// and no console error or warning on the way (a joint a trajectory names that
// the scene hasn't only warns), but three.js's note that the KUKA's meshes are
// Z-up, which its loader turns as it should, and the GL driver's performance
// notes: on CI's software OpenGL, Chromium notes a stall when the canvas is
// read for the snapshot a scene-to-scene change shows (spec §4.1).
//
// Where a check reads what the deck's frames change, it waits for the frames,
// not for time alone: on engine CI's Linux, headless Chromium draws with
// ANGLE's SwiftShader (scripts/browser.mjs), at about two frames a second on
// agilus-duo, and a
// playback under `time` steps once a frame, by at most 0.1 s
// (src/robotics/trajectory/feature.ts). A sample is taken at least 250 ms and
// one deck frame after the one before, and the samples go on, for up to 20 s,
// until what they look for has come.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'

const file = process.argv[2]
if (!file) {
  console.error('usage: node scripts/check-trajectories.mjs <trajectories.html>')
  process.exit(2)
}

const problems = []
const passed = []
const check = (ok, what, got) => (ok ? passed : problems).push(`${what}${got === undefined ? '' : ` (got ${JSON.stringify(got)})`}`)

const browser = await launchChromium()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const messages = []
  /** the console's errors and warnings, and what a page throws, but the notes above */
  const listen = (page, which = '') => {
    page.on('console', (msg) => {
      if (msg.type() !== 'error' && msg.type() !== 'warning') return
      if (msg.text().startsWith('THREE.ColladaLoader: You are loading an asset with a Z-UP coordinate system.')) return
      if (/^\[\.WebGL-\w+\]GL Driver Message \(OpenGL, Performance,/.test(msg.text())) return
      messages.push(`${msg.type()}${which}: ${msg.text()}`)
    })
    page.on('pageerror', (err) => messages.push(`pageerror${which}: ${err.message}`))
  }
  listen(page)
  await page.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'load' })
  await page.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })

  /** shows the slide with this id, once its scene is built and its widgets are in place */
  const show = async (id) => {
    const index = await page.evaluate((id) => window.__lysark.engine.opts.slides.findIndex((s) => s.id === id), id)
    if (index < 0) throw new Error(`the lecture has no slide '${id}'`)
    await page.evaluate((n) => window.__lysark.engine.goTo(n, 'forward'), index)
    await page.waitForFunction(() => !window.__lysark.sceneManager.busy, null, { timeout: 15000 })
    // the overlay swaps the slide's content after its fade, and shows it two frames later
    // (src/overlay/overlay.ts), as the print part below waits for too
    await page.waitForFunction(
      (id) => window.__lysark.engine.current.id === id && document.querySelectorAll('.slide-content').length === 1 && !!document.querySelector('.slide-content.shown'),
      id,
      { timeout: 15000 },
    )
  }
  /** the next frame of the deck: its loop asks for each frame before anything asked here */
  const nextFrame = () => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done())))
  /**
   * `read(arg)` in the page, at least 250 ms and one deck frame apart: 7 times, and on until
   * `enough` holds of what was read, for up to 20 s from the first
   */
  const sampled = async (read, arg, enough) => {
    const seen = []
    const until = Date.now() + 20000
    while (seen.length < 7 || (!enough(seen) && Date.now() < until)) {
      seen.push(await page.evaluate(read, arg))
      await Promise.all([page.waitForTimeout(250), nextFrame()])
    }
    return seen
  }
  /** what the slide shown has: widgets, traces and the joints' state */
  const state = () =>
    page.evaluate(() => {
      const L = window.__lysark
      const channels = L.sceneManager.active?.channels ?? {}
      const joint = (name) => {
        const ch = channels[name]
        return ch ? { setpoint: ch.setpoint, x: ch.x, playback: ch.playback ? { x: ch.playback.x } : null } : null
      }
      return {
        widgets: document.querySelectorAll('.slide-content.shown .slide-widgets > *').length,
        wanted: L.engine.current.widgets.length,
        traces: L.sceneLayer.scene.getObjectByName('trace-layer').children.length,
        joint1: joint('joint_1'),
        joint4: joint('joint_4'),
        ghost1: joint('ghost_joint_1'),
        robot0Scale: L.sceneManager.active?.root.children[0]?.scale.x ?? null,
      }
    })
  /** waits until the shown slide's joint_1 has its playback (eased to the start, or 3 s) */
  const playing = (name = 'joint_1') =>
    page
      .waitForFunction((name) => window.__lysark.sceneManager.active?.channels[name]?.playback != null, name, { timeout: 6000 })
      .then(() => true)
      .catch(() => false)

  /**
   * the joints of the scene shown that aren't where the slide puts them: every joint has a
   * default, the setpoint the scene is built with unless its own defaults say otherwise
   * (src/engine/scene-manager.ts), and the slide's joints go over them
   */
  const astray = () =>
    page.evaluate(() => {
      const L = window.__lysark
      const active = L.sceneManager.active
      const put = { ...active.defaults.joints, ...L.engine.current.effective.joints }
      return Object.entries(active.channels)
        .filter(([name, ch]) => ch.setpoint !== put[name])
        .map(([name, ch]) => `${name} at ${ch.setpoint}, put at ${put[name]}`)
    })

  // where the slide after idle puts joint_1, which no slide sets: where the scene is built with it
  await show('after-idle')
  const found = (await state()).joint1?.setpoint
  const builtWith = await page.evaluate(() => window.__lysark.sceneManager.active.defaults.joints.joint_1)
  check(typeof found === 'number' && found === builtWith, "after-idle: joint_1, which no slide sets, is at the scene's default for it", [found, builtWith])

  // idle: the setpoints move, the label is there
  await show('idle')
  let a = await state()
  await page.waitForTimeout(700)
  let b = await state()
  check(a.joint1 && b.joint1 && a.joint1.setpoint !== b.joint1.setpoint, "idle: joint_1's setpoint moves", [a.joint1?.setpoint, b.joint1?.setpoint])
  check(a.traces === 0, 'idle: no traces', a.traces)
  const labels = () => page.evaluate(() => document.querySelectorAll('.anchor-label').length)
  check((await labels()) === 1, 'idle: the anchored label is built', await labels())
  // the camera looks at tool0, which idle keeps moving: it follows it for two seconds, comes to
  // rest and hands the view back, and the label, which waits for it, shows (src/features/camera.ts;
  // until engine v2.22.0 it followed for good, and the label never showed). The two seconds are
  // counted in frames of at most 0.1 s, 20 frames or more: at two frames a second, 10 s and
  // the camera's coming to rest after them, so the wait leaves room for a slower one
  const idleShown = await page
    .waitForFunction(() => document.querySelector('.anchor-label.revealed') !== null, null, { timeout: 40000 })
    .then(() => true)
    .catch(() => false)
  const handedBack = await page.evaluate(() => !window.__lysark.cameraCtl.active && window.__lysark.controls.enabled)
  check(idleShown && handedBack, 'idle: the camera stops following the swept tool and hands the view back, and the label shows', { idleShown, handedBack })

  // after idle, joint_1 is back at the scene's default, and joint_4 at the next slide's 0.3
  // (idle swept it around its own slide's -0.3); the same after a slide without a scene, which
  // puts the scene away with idle's setpoints
  await show('after-idle')
  a = await state()
  check(a.joint1?.setpoint === found && a.joint4?.setpoint === 0.3, "after-idle: joint_1 is back at the scene's default, joint_4 at the slide's 0.3", [found, a.joint1?.setpoint, a.joint4?.setpoint])
  await show('idle')
  await page.waitForTimeout(700)
  await show('title')
  await show('after-idle')
  a = await state()
  check(
    a.joint1?.setpoint === found && a.joint4?.setpoint === 0.3,
    "after-idle, by way of the title: joint_1 is back at the scene's default, joint_4 at the slide's 0.3",
    [found, a.joint1?.setpoint, a.joint4?.setpoint],
  )

  // a slider in joint space, then in task space
  for (const id of ['joint-space', 'task-space']) {
    await show(id)
    a = await state()
    check(a.widgets === a.wanted && a.wanted === 2, `${id}: both widgets (path, joints graph) are on the page`, [a.widgets, a.wanted])
    check(a.traces === 2, `${id}: both traces are drawn`, a.traces)
    check(await playing(), `${id}: joint_1 gets its playback`)
    const start = (await state()).joint1.playback?.x
    // the path slider to its end; the trajectory puts the joints there in the deck's next frame
    await page.evaluate(() => {
      const input = document.querySelector('.slide-content.shown .slide-widgets input[type="range"]')
      input.value = input.max
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await Promise.all([page.waitForTimeout(300), nextFrame()])
    const end = (await state()).joint1.playback?.x
    if (id === 'joint-space') check(Math.abs(end - 1.2) < 1e-6, 'joint-space: the path slider at its end puts joint_1 at the end, 1.2', [start, end])
    else check(typeof end === 'number' && Math.abs(end - start) > 0.5, 'task-space: the path slider moves joint_1 along the line', [start, end])
  }

  // a profile on its own plays by itself
  await show('profile')
  a = await state()
  check(a.widgets === a.wanted && a.wanted === 1, 'profile: the curve is on the page', [a.widgets, a.wanted])
  check(a.traces === 0, "profile: the slider slide's traces are gone", a.traces)
  check(await playing(), 'profile: joint_1 gets its playback')
  const moves = (xs) => new Set(xs.map((x) => x?.toFixed(3))).size > 2
  /** joint_1's playback, sampled until it moves: past the profile's dwell of 0.7 s, it does */
  const run = (name = 'joint_1') => sampled((name) => window.__lysark.sceneManager.active?.channels[name]?.playback?.x, name, moves)
  /** the cubic's s at the normalized time τ (src/robotics/time-scaling.ts) */
  const cubic = (tau) => 3 * tau * tau - 2 * tau * tau * tau
  /**
   * where each plot's marker is, by the plot's class, as a fraction of its plot's width (each
   * plot's x runs from 0 to 1), and joint_1's playback in the same frame: sampled until each
   * marker has been in more than two places
   */
  const markersOver = (...plots) =>
    sampled(
      (plots) => ({
        at: plots.map((plot) => {
          const marker = document.querySelector(`.slide-content.shown .${plot} .curve-marker`)
          return marker ? Number((parseFloat(marker.style.left) / marker.parentElement.clientWidth).toFixed(4)) : null
        }),
        x: window.__lysark.sceneManager.active?.channels.joint_1?.playback?.x ?? null,
      }),
      plots,
      (seen) => plots.every((_, i) => new Set(seen.map((m) => m.at[i])).size > 2),
    )
  let xs = await run()
  check(moves(xs), 'profile: joint_1 moves by itself', xs)
  /** whether the shown slide's anchored label shows within 4 s */
  const revealed = () =>
    page
      .waitForFunction(() => document.querySelector('.anchor-label.revealed') !== null, null, { timeout: 4000 })
      .then(() => true)
      .catch(() => false)
  check(await revealed(), 'profile: the anchored label shows, as the motion settles in the dwell')
  // the curve's plot is over time, and its marker shows the time: joint_1, from -1.5 to 1.5,
  // is at the cubic's s of it (until 2026-12-03 the marker stood at s, behind the time)
  const profileMarkers = await markersOver('curve-plot')
  check(
    new Set(profileMarkers.map((m) => m.at[0])).size > 2 &&
      profileMarkers.every(({ at: [tau], x }) => typeof tau === 'number' && typeof x === 'number' && Math.abs(cubic(tau) - (x + 1.5) / 3) < 0.01),
    "profile: the curve's marker moves, at the time the robot is at the cubic's s of",
    profileMarkers,
  )

  // without a dwell the motion never settles; the label shows once the camera has arrived
  await show('no-dwell')
  check(await playing(), 'no-dwell: joint_1 gets its playback')
  xs = await run()
  const settled = await page.evaluate(() => window.__lysark.motion.settled())
  check(moves(xs) && !settled, "no-dwell: joint_1 moves by itself, and the motion isn't settled", [xs, settled])
  check(await revealed(), 'no-dwell: the anchored label shows all the same')

  // under `time` the curve's and the joints graph's markers follow the playback
  await show('time-markers')
  a = await state()
  check(a.widgets === a.wanted && a.wanted === 3, 'time-markers: the curve, the joints graph and the comparison are on the page', [a.widgets, a.wanted])
  /** the shown slide's comparison's title */
  const compareTitle = () => page.evaluate(() => document.querySelector('.slide-content.shown .compare-plot .compare-title')?.textContent ?? null)
  let title = await compareTitle()
  check(title === 'Two profiles', "time-markers: the comparison has the slide's label as its title", title)
  check(await playing(), 'time-markers: joint_1 gets its playback')
  const markers = await markersOver('curve-plot', 'joints-plot', 'compare-plot')
  const curveAt = markers.map((m) => m.at[0])
  check(new Set(curveAt).size > 2, "time-markers: the curve's marker moves", curveAt)
  check(new Set(markers.map((m) => m.at[1])).size > 2, "time-markers: the joints graph's marker moves", markers)
  // the curve's and the comparison's plots are over time, the joints graph's over s: the
  // curve's marker is where the comparison's is, and the joints graph's at the cubic's s of it
  check(
    markers.every(
      ({ at: [curve, joints, compare] }) =>
        [curve, joints, compare].every((at) => typeof at === 'number') && Math.abs(curve - compare) < 0.01 && Math.abs(joints - cubic(curve)) < 0.01,
    ),
    "time-markers: the curve's marker is at the comparison's time, the joints graph's at the robot's s",
    markers,
  )

  // the trajectories have left joint_1 and the others elsewhere: the slide after idle puts every
  // joint where it puts it, as it did when the lecture came to it first
  await show('after-idle')
  let off = await astray()
  check(off.length === 0, 'after-idle, after the trajectories: every joint where the slide puts it', off)

  // a slide without a scene frees the playback and the traces
  await show('between')
  a = await state()
  check(a.traces === 0 && a.joint1 === null, 'between: no traces, no scene', [a.traces, a.joint1])

  // two profiles compared on agilus-duo
  await show('compare')
  a = await state()
  check(a.widgets === a.wanted && a.wanted === 3, 'compare: transport, compare and toggle are on the page', [a.widgets, a.wanted])
  // without a label, the quantity shown over time, in the test course's Norwegian
  title = await compareTitle()
  check(title === 'posisjon vs. tid', 'compare: the comparison without a label names the quantity it shows', title)
  check((await playing('joint_1')) && (await playing('ghost_joint_1')), 'compare: both robots get their playback')
  xs = await run()
  const ghost = await run('ghost_joint_1')
  check(moves(xs) && moves(ghost), 'compare: the time profiles play by themselves, on both robots', [xs, ghost])
  const after = await state()
  check(after.robot0Scale === 1, 'compare: robot 0 starts solid', after.robot0Scale)
  await page.click('.slide-content.shown .widget-toggle-btn')
  await page.waitForTimeout(200)
  check((await state()).robot0Scale !== 1, 'compare: the toggle turns robot 0 into the ghost', (await state()).robot0Scale)

  // a toggle on a slide without a trajectory starts at the first robot all the same
  await show('toggle-alone')
  a = await state()
  const button = await page.evaluate(() => document.querySelector('.slide-content.shown .widget-toggle-btn')?.textContent ?? null)
  // the test course's words are Norwegian (test/course/lysark/course.yaml): "Fremhevet: cubic"
  check(/: cubic$/.test(button ?? '') && a.robot0Scale === 1, 'toggle-alone: the toggle starts with robot 0 solid', [button, a.robot0Scale])
  // and both robots are where the scene is built with them, not where the comparison left them
  off = await astray()
  check(off.length === 0, "toggle-alone: both robots' joints where the scene is built with them", off)

  await show('end')
  a = await state()
  check(a.traces === 0 && a.joint1 === null, 'end: no traces, no scene', [a.traces, a.joint1])

  // in the PDF's print theme a playing trajectory holds the end of its leg (docs/features.md):
  // joint_1 at `to` (1.5), both robots of a comparison, each plot's marker at the right end, the
  // motion settled; and it stays there, so the export's picture doesn't depend on when it is taken
  const printed = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  listen(printed, ' (print theme)')
  await printed.addInitScript(() => (window.__LYSARK_THEME__ = 'print'))
  await printed.goto(pathToFileURL(resolve(file)).href, { waitUntil: 'load' })
  await printed.waitForFunction(() => !!window.__lysark, null, { timeout: 15000 })
  for (const id of ['profile', 'no-dwell', 'time-markers', 'compare']) {
    await printed.evaluate((id) => {
      const L = window.__lysark
      L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === id), 'forward')
    }, id)
    await printed.waitForFunction(() => !window.__lysark.sceneManager.busy && !window.__lysark.engine.entering, null, { timeout: 15000 })
    const settled = await printed
      .waitForFunction(() => window.__lysark.motion.settled(), null, { timeout: 4000 })
      .then(() => true)
      .catch(() => false)
    // the motion settles a frame after the slide is entered, before its text and widgets are in:
    // the overlay builds them after the old text's 160 ms fade, as the PDF export waits for too
    await printed.waitForFunction(
      (id) => window.__lysark.engine.current.id === id && document.querySelectorAll('.slide-content').length === 1 && !!document.querySelector('.slide-content.shown'),
      id,
      { timeout: 4000 },
    )
    await printed.waitForTimeout(100) // a few frames, for each plot's marker to be placed
    // a marker for each plot the slide has: the curve, the joints graph, the comparison
    const plots = await printed.evaluate(() => window.__lysark.engine.current.widgets.filter((w) => ['curve', 'jointgraph', 'compare'].includes(w.type)).length)
    const seen = []
    for (let i = 0; i < 4; i++) {
      seen.push(
        await printed.evaluate(() => {
          const channels = window.__lysark.sceneManager.active?.channels ?? {}
          const markers = [...document.querySelectorAll('.slide-content.shown .curve-marker')].map((m) =>
            Number((parseFloat(m.style.left) / m.parentElement.clientWidth).toFixed(3)),
          )
          return { x: channels.joint_1?.playback?.x ?? null, ghost: channels.ghost_joint_1?.playback?.x ?? null, markers }
        }),
      )
      await printed.waitForTimeout(400)
    }
    const held = seen.every((at) => at.x === 1.5 && (id !== 'compare' || at.ghost === 1.5) && at.markers.length === plots && at.markers.every((m) => Math.abs(m - 1) < 0.01))
    const same = seen.every((at) => JSON.stringify(at) === JSON.stringify(seen[0]))
    check(settled && held && same, `print theme, ${id}: held at the end of the leg, settled, ${plots} plot marker${plots === 1 ? '' : 's'} at the end`, { settled, plots, seen })
  }
  // idle in the PDF: no sweep. Its joints stay where the slide puts them (it has no center):
  // joint_1 at the scene's default, joint_4 at the slide's -0.3; the motion settles there, and
  // the label shows, as it does once the motion has settled. joint_1 starts where the trajectory
  // slides left the scene, 1.5 rad away, and takes about 3.4 s to settle: the wait leaves room
  // for a slow runner
  await printed.evaluate(() => {
    const L = window.__lysark
    L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'idle'), 'forward')
  })
  await printed.waitForFunction(() => !window.__lysark.sceneManager.busy && !window.__lysark.engine.entering && window.__lysark.engine.current.id === 'idle', null, { timeout: 15000 })
  const idleSettled = await printed
    .waitForFunction(() => window.__lysark.motion.settled(), null, { timeout: 10000 })
    .then(() => true)
    .catch(() => false)
  const idleLabel = await printed
    .waitForFunction(() => document.querySelector('.anchor-label.revealed') !== null, null, { timeout: 4000 })
    .then(() => true)
    .catch(() => false)
  const idleSeen = []
  for (let i = 0; i < 4; i++) {
    idleSeen.push(
      await printed.evaluate(() => {
        const L = window.__lysark
        const channels = L.sceneManager.active.channels
        return { joint1: channels.joint_1.setpoint, joint4: channels.joint_4.setpoint, put: L.sceneManager.active.defaults.joints.joint_1 }
      }),
    )
    await printed.waitForTimeout(400)
  }
  check(
    idleSettled && idleLabel && idleSeen.every((at) => at.joint1 === at.put && at.joint4 === -0.3),
    "print theme, idle: no sweep, joint_1 at the scene's default and joint_4 at the slide's -0.3, settled, the label shown",
    { idleSettled, idleLabel, idleSeen },
  )
  await printed.close()

  check(messages.length === 0, 'no console error or warning', messages)
} finally {
  await browser.close()
}

for (const line of passed) console.log(`✓ ${line}`)
for (const line of problems) {
  console.log(`✗ ${line}`)
  ciError('check-trajectories', line)
}
if (problems.length > 0) process.exit(1)
console.log('The trajectory lecture runs as it should.')
