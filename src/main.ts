import './styles.css'
import 'katex/dist/katex.min.css'
import 'uplot/dist/uPlot.min.css'
import { SceneLayer } from './scene/scene-layer'
import { buildSlider, createSlider } from './overlay/widgets/slider'
import { WidgetBuilders } from './overlay/widgets'
import { Overlay } from './overlay/overlay'
import { Presenter } from './overlay/presenter'
import { MotionSystem, SpringChannel } from './engine/motion-system'
import { SceneManager } from './engine/scene-manager'
import { SlideEngine } from './engine/slide-engine'
import { Features } from './engine/features'
import { layoutNamed } from './engine/layouts'
import { createCamera } from './features/camera'
import { createAnchoredLabels } from './features/anchored'
import { createIdle } from './features/idle'
import { createScripts } from './features/scripts'
import { FrameLoop } from './engine/frame-loop'
import { PrintClock } from './engine/print-clock'
import type { SceneInstance } from './engine/scene-types'
import type { WidgetSpec } from './engine/slide-types'
import deck from 'virtual:lysark-deck'
import { setLanguage } from './course/language.js'
import { initTheme } from './theme'
import { mountStage } from './stage'
import { createBusyMark } from './overlay/busy-mark'
import { createSceneNote } from './overlay/scene-note'
import { createCourseLogo } from './overlay/course-logo'
import { MediaStore } from './overlay/media'
import { slideRender } from './scene/render-settings'
// last: the course's settings, and its custom.css, whose rules must come after
// every other stylesheet (vite-plugin-course.ts, docs/course-files.md)
import course from 'virtual:lysark-course'

// the course's language, for the engine's own words, before any widget is made
// (lysark/course.yaml, docs/course-files.md); the student file's <html lang>
// has it from the build, the editor panel's page gets it here
setLanguage(course.language)
document.documentElement.lang = course.language
// before anything reads a colour (src/theme.ts); a course theme with base: light
// turns on the light palette. The print theme is the PDF's, which the modules are told
const printing = initTheme(course.palette) === 'print'

// the box the deck is drawn in; the 3D view and the anchored labels follow its
// size, not the window's (src/stage.ts, docs/stage.md)
const stage = mountStage()
const sceneLayer = new SceneLayer(document.getElementById('scene-layer')!, stage)
// the logo in a corner while a scene builds for a while (docs/logo.md), and the note on a
// slide whose scene couldn't be put in place (src/engine/scene-manager.ts): in the overlay
// layer, under the presenter's overview and help card, as the course logo is
const busyMark = createBusyMark(document.getElementById('overlay-layer')!)
const sceneNote = createSceneNote(document.getElementById('overlay-layer')!)

/** the start-up screen's fallback, set below; hideSplash clears it, so it isn't left waiting */
let splashFallback: number | undefined
/** fade out the start-up screen (index.html, docs/logo.md); once */
function hideSplash(): void {
  window.clearTimeout(splashFallback)
  const splash = document.getElementById('lysark-splash')
  if (!splash || splash.classList.contains('gone')) return
  splash.classList.add('gone')
  window.setTimeout(() => splash.remove(), 300)
}
const motion = new MotionSystem()
const sceneManager = new SceneManager(
  sceneLayer,
  motion,
  deck.scenes,
  document.getElementById('scene-layer')!,
  deck.objects,
  deck.models,
)

// the camera: the orbit controls, and the flight to each slide's view, a feature
// (src/features/camera.ts); its anchors are the active scene's
const { feature: cameraFeature, controls, cameraCtl } = createCamera({
  sceneLayer,
  motion,
  anchors: () => sceneManager.active?.anchors,
  // idle and a playing trajectory keep an anchor moving: a flight follows it for a while only
  moving: () => features.moving(),
})

// the split layout's shift of the view (docs/layouts.md), on the camera's spring, so it
// moves with the camera's flight; motion.settled() waits for it, as the PDF export does
const viewShift = motion.add('view.shift', new SpringChannel({ x0: 0, spring: cameraCtl.spring }))
/** a scene boundary was crossed: the next slide's shift jumps, under the crossfade */
let shiftSnaps = true

// ---------------------------------------------------------------------------
// Slide deck
// ---------------------------------------------------------------------------

const overlayHost = document.getElementById('overlay-layer')!
// the lecture's video and audio (docs/media.md): joined from the lecture file's
// pieces when a slide first shows one, with the loading indicator meanwhile
// (counted: two files on a slide join at once, and the indicator stays until both are done)
let mediaJoins = 0
const media = new MediaStore(deck.media ?? [], (on) => {
  mediaJoins += on ? 1 : -1
  ensureTicking()
})
const overlay = new Overlay(overlayHost, media)

// the PDF export's clock (src/engine/print-clock.ts, docs/pdf-clock.md): in the print theme the
// frames run on it, and a slide's motion steps from when its content is in place until it rests,
// then holds, so every export makes the same pages. None in the classroom
const printClock = printing ? new PrintClock({ ready: () => !overlay.swapping }) : null

// anchored labels get their own inset layer so per-frame projection never
// disturbs the screen-mode slide content (§4.2), a feature (src/features/anchored.ts)
const { feature: anchoredFeature, layer: anchorLayer } = createAnchoredLabels(overlayHost, sceneLayer)

// the widgets, built by type (src/overlay/widgets.ts): the engine's slider; robotics adds its
// six (src/robotics/runtime.ts), as a module the deck brings, below; then the builders of the
// described widgets the slides use, which come with the deck (vite-plugin-lecture.ts): the
// engine's (plot) and the course's own, which take the place of the engine's or a module's of
// their type, as the build said (docs/course-widgets.md). The build refuses a module's widget of
// an engine type (src/compiler/widget-checkers.ts), so only a course's replaces one here
const widgets = new WidgetBuilders({ scene: () => sceneManager.active, wake: () => ensureTicking() })
widgets.add('slider', buildSlider)

// what a slide does in the 3D view beyond its joints (src/engine/features.ts,
// docs/features.md), in the order they start and work in each frame
const features = new Features({ wake: () => ensureTicking(), now: printClock?.now })
for (const feature of [cameraFeature, anchoredFeature, createIdle({ printing })]) features.add(feature)
// then the modules' that come with the deck, after the engine's own: robotics' trajectories
// and their widgets (docs/features.md)
for (const module of deck.modules ?? []) module.install({ features, widgets, world: sceneLayer.scene, wake: () => ensureTicking(), printing })
for (const [type, build] of Object.entries(deck.widgets ?? {})) widgets.add(type as WidgetSpec['type'], build, true)
// and last the course's scripts the slides run, which come with the deck (docs/course-scripts.md):
// one feature, after the modules', so a script's setpoints are written after idle's. Started with
// the slide's reveal step as it is entered, and given each new one (onReveal, below); in the PDF
// at the slide's last step, with none after
const scripts = createScripts({ scripts: deck.scripts ?? {}, printing, step: () => engine.step, active: () => sceneManager.active })
features.add(scripts.feature)
/** the frames' clock, as the features have it: the PDF export's in the print theme */
const clock = printClock?.now ?? (() => performance.now())

const engine = new SlideEngine({
  slides: deck.slides,
  scenes: sceneManager,
  overlay,
  overlayCtx: { createWidget: (spec) => widgets.build(spec) },
  enterSlide: (slide, binding, boundary) => {
    // from here the frames do this slide's work (the slide before's features
    // stop now, and its widgets as its text starts to fade, overlay.show just
    // after): an error they throw is said again, also one the slide before
    // said (the editor panel says each slide's)
    loop.forgetReported()
    printClock?.enter()
    features.enter(slide, binding, boundary)
  },
  onSceneChange: (binding) => {
    shiftSnaps = true
    rebuildDebugSceneSection(binding)
  },
  // the slide's renderer settings before its scene's first frame, at a boundary
  onPrepareScene: (slide) => sceneLayer.setRender(slideRender(slide.render)),
  onSlideChange: (index, slide) => {
    hideSplash()
    sceneNote.hide()
    presenter.setSlide(index)
    // the renderer's settings: the course's, with the slide's scene file's over
    // them (docs/render-settings.md)
    sceneLayer.setRender(slideRender(slide.render))
    // the split layout centres the scene in the right half (docs/layouts.md): the shift
    // moves on the camera's spring within a scene, and jumps where the scene changes
    // (under the crossfade) or on a slide without one
    const shift = layoutNamed(slide.layout)?.viewShift ?? 0
    if (shiftSnaps || !slide.scene) viewShift.reset(shift)
    else viewShift.target = shift
    shiftSnaps = false
  },
  // entered without its scene, just now: say so on the slide, with why (the error
  // goes on to the console, and to the editor panel's banner)
  onSceneFailed: (_slide, error) => sceneNote.show(error),
  // a new reveal step for the slide's script, and the frames to show what it does with it. The PDF
  // has none: its pages show every step, and its script is started at the last
  onReveal: printing
    ? undefined
    : (step) => {
        scripts.reveal(step, clock())
        ensureTicking()
      },
})

// presenter niceties: overview, help, position indicator, shortcuts (§11)
const presenter = new Presenter(overlayHost, {
  slides: deck.slides,
  goTo: (i) => engine.goTo(i, i < engine.currentIndex ? 'backward' : 'forward'),
  currentIndex: () => engine.currentIndex,
})

// the course's logo in the lower right corner, the slide counter to its left
// (lysark/logo.svg, docs/course-files.md)
if (course.logo) createCourseLogo(overlayHost, course.logo)

window.addEventListener('keydown', (e) => {
  // focused form controls (slide widgets, debug sliders) keep their native
  // keyboard behavior — deck navigation must not hijack a slider mid-lesson
  if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) {
    return
  }
  // a video or audio with focus (its controls were used) plays and pauses on
  // Space; the arrows and Page keys still change the slide (docs/media.md)
  if (e.key === ' ' && e.target instanceof HTMLMediaElement) return
  if (e.ctrlKey || e.metaKey || e.altKey) return
  // presenter modals + Home/End/o/f/? claim their keys first
  if (presenter.handleKey(e)) {
    e.preventDefault()
    return
  }
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
    e.preventDefault()
    engine.next()
  } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
    e.preventDefault()
    engine.prev()
  } else if (e.key === 'd') {
    panel.classList.toggle('hidden')
  } else if (e.key === 't') {
    logTuning()
  }
})

// Touch navigation for phones/tablets (no keyboard): a tap in the left third goes
// back, a tap anywhere else advances. Gated to touch pointers so mouse use keeps
// the keyboard-only flow, and a MOVED touch is left to OrbitControls — so
// touch-drag still orbits the camera while a clean tap navigates. Interactive UI
// (widgets, debug panel, presenter modals) is excluded so its controls stay tappable.
const NAV_IGNORE = 'a, video, audio, input, textarea, select, button, [contenteditable], .slide-widgets, .panel, .overview, .help-card'
let tapX = 0
let tapY = 0
let tapNav = false
// the link a press began on: a click follows a link only if the press began on it, so the tap
// that reveals a step doesn't open the link that the step puts under the finger (docs/links.md)
let pressedLink: Element | null = null
window.addEventListener(
  'click',
  (e) => {
    const link = e.target instanceof Element ? e.target.closest('a') : null
    if (link && link !== pressedLink) e.preventDefault()
  },
  true,
)
window.addEventListener('pointerdown', (e) => {
  pressedLink = e.target instanceof Element ? e.target.closest('a') : null
  tapNav = e.pointerType === 'touch' && !(e.target instanceof HTMLElement && e.target.closest(NAV_IGNORE))
  tapX = e.clientX
  tapY = e.clientY
})
window.addEventListener('pointerup', (e) => {
  if (!tapNav || e.pointerType !== 'touch') return
  // a drag (> ~10px) is an orbit gesture, not a tap — leave it to the camera
  if (Math.abs(e.clientX - tapX) > 10 || Math.abs(e.clientY - tapY) > 10) return
  const box = stage.getBoundingClientRect()
  if (e.clientX - box.left < box.width * 0.3) engine.prev()
  else engine.next()
})

// per-slide motion tuning aid (§11): dump the live camera spring + PID gains as
// frontmatter YAML so a value tuned in the debug panel can be pasted back into
// slides.md — closing the tune-by-feel loop the debug sliders open
function logTuning(): void {
  const z = (n: number) => Number(n.toFixed(3))
  const lines = [
    `# tuning for slide '${engine.current.id}'`,
    `camera:`,
    `  spring: { omega: ${z(cameraCtl.spring.omega)}, zeta: ${z(cameraCtl.spring.zeta)} }`,
  ]
  const active = sceneManager.active
  if (active) {
    lines.push(`# per-channel PID gains:`)
    for (const [name, ch] of Object.entries(active.channels)) {
      lines.push(`#   ${name}: { kp: ${z(ch.pid.kp)}, ki: ${z(ch.pid.ki)}, kd: ${z(ch.pid.kd)} }`)
    }
  }
  console.log(lines.join('\n'))
}

// deep link: #3 opens slide 3 (works under file://, spec §6)
const parsedHash = Number(window.location.hash.slice(1))
const initialSlide = Number.isInteger(parsedHash) && parsedHash >= 1 ? parsedHash : 1
window.addEventListener('hashchange', () => {
  const n = Number(window.location.hash.slice(1))
  if (Number.isInteger(n) && n >= 1 && n <= engine.slideCount && n - 1 !== engine.currentIndex) {
    // browser Back into a slide is backward navigation: show its end state
    engine.goTo(n - 1, n - 1 < engine.currentIndex ? 'backward' : 'forward')
  }
})

// ---------------------------------------------------------------------------
// Debug panel — hidden by default, toggled with 'd'; scene section rebuilds
// on every scene boundary
// ---------------------------------------------------------------------------

const panel = document.createElement('div')
panel.className = 'panel hidden'

const sceneSection = document.createElement('div')
panel.appendChild(sceneSection)

function heading(parent: HTMLElement, title: string): void {
  const h = document.createElement('h2')
  h.textContent = title
  parent.appendChild(h)
}

function rebuildDebugSceneSection(binding: SceneInstance | null): void {
  sceneSection.replaceChildren()
  if (!binding) {
    heading(sceneSection, 'Scene-less slide — no channels')
    return
  }
  heading(sceneSection, 'Channel setpoints (PID)')
  for (const [name, channel] of Object.entries(binding.channels)) {
    sceneSection.appendChild(
      createSlider({
        label: name,
        min: channel.min,
        max: channel.max,
        value: channel.setpoint,
        format: (v) => `${v.toFixed(2)} rad`,
        onInput: (v) => {
          channel.setpoint = v
          ensureTicking()
        },
      }).el,
    )
  }
  heading(sceneSection, 'PID gains (all channels)')
  const pids = Object.values(binding.channels).map((c) => c.pid)
  const gainDefs: Array<[string, number, number, number, (v: number) => void]> = [
    ['Kp', 0.5, 40, pids[0]?.kp ?? 12, (v) => pids.forEach((p) => (p.kp = v))],
    ['Ki', 0, 20, pids[0]?.ki ?? 0, (v) => pids.forEach((p) => (p.ki = v))],
    ['Kd', 0, 10, pids[0]?.kd ?? 2.5, (v) => pids.forEach((p) => (p.kd = v))],
  ]
  for (const [label, min, max, value, set] of gainDefs) {
    sceneSection.appendChild(
      createSlider({
        label,
        min,
        max,
        value,
        onInput: (v) => {
          set(v)
          ensureTicking()
        },
      }).el,
    )
  }
}

heading(panel, 'Camera spring (ω, ζ)')
panel.appendChild(
  createSlider({
    label: 'ω',
    min: 1,
    max: 12,
    value: cameraCtl.spring.omega,
    onInput: (v) => (cameraCtl.spring.omega = v),
  }).el,
)
panel.appendChild(
  createSlider({
    // ζ < ~0.4 can swing the look point past the camera on large moves
    // (verified in review); real decks spring look-relative if they need more
    label: 'ζ',
    min: 0.4,
    max: 2,
    value: cameraCtl.spring.zeta,
    onInput: (v) => (cameraCtl.spring.zeta = v),
  }).el,
)

const badge = document.createElement('div')
badge.className = 'badge'
panel.appendChild(badge)

document.getElementById('overlay-layer')!.appendChild(panel)

// handle for browser-automation verification and, later, the PDF exporter's settle probe
;(window as unknown as Record<string, unknown>).__lysark = {
  sceneLayer,
  controls,
  motion,
  cameraCtl,
  engine,
  sceneManager,
  anchorLayer,
  overlay,
  media,
  // the course's scripts (docs/course-scripts.md): the one running, and the first that failed, which the PDF export stops on
  scripts,
  // what each scene's description says, which lysark check compares with the scene as it runs
  described: deck.described ?? {},
  // the lecture's objects by scene (docs/scene-files.md): each is one of its scene's anchors too
  objects: deck.objects ?? {},
  presenter,
  ensureTicking: () => ensureTicking(),
  isTicking: () => loop.running,
  // the PDF export's clock, in the print theme: the export takes a slide's picture once it holds
  printClock,
}

// ---------------------------------------------------------------------------
// Frame loop (src/engine/frame-loop.ts): fixed-timestep motion, then camera,
// then render. Pausable — on a settled scene-less slide the loop stops
// entirely (spec §3); any interaction or transition restarts it. A frame that
// throws is reported once on each slide and the loop goes on, so one bad slide
// doesn't freeze the rest of the lecture.
// ---------------------------------------------------------------------------

function frame(now: number, dt: number): void {
  // in the print theme, only while the slide's motion steps on the PDF export's clock: before its
  // content is in place, and once it rests, nothing moves, nor is said to (src/engine/print-clock.ts)
  const steps = !printClock || printClock.stepping
  if (steps) {
    // idle sweeps setpoints and trajectory playback sets joint state BEFORE the
    // integrator reads them this frame (§11)
    features.frame(now, dt)
    motion.step(dt)
    // the camera, after the joints it may follow have moved
    features.afterMotion(now, dt)
  }

  // Ki ≥ Kd·Kp is closed-loop unstable for ẍ = τ (Routh–Hurwitz) — reachable
  // from the gain sliders on purpose; the badge names it instead of hiding it
  const firstPid = sceneManager.active
    ? Object.values(sceneManager.active.channels)[0]?.pid
    : undefined
  const unstable = !!firstPid && firstPid.ki > 0 && firstPid.ki >= firstPid.kd * firstPid.kp
  const settled = motion.settled()
  // after the camera has followed its anchor: the held view looks where the anchor came to rest
  if (steps) printClock?.stepped(settled)
  badge.textContent = unstable ? 'unstable gains: Ki ≥ Kd·Kp' : settled ? 'settled' : 'moving'
  badge.classList.toggle('settled', settled && !unstable)
  badge.classList.toggle('unstable', unstable)

  sceneLayer.setViewShift(Math.abs(viewShift.x) < 1e-4 ? 0 : viewShift.x)
  const sceneVisible = sceneManager.active !== null || sceneManager.busy
  // in the print theme only the held state is drawn: the frames in which the motion steps cost
  // little then, and come as fast as the browser asks for them
  if (sceneVisible && (!printClock || printClock.held)) sceneLayer.render()

  // anchored labels: project after render() so matrices are fresh. Reveal on
  // settle — but an idle slide's joints sweep forever and never settle, nor do
  // a trajectory's as it plays, so there fall back to camera-settle (spec §4:
  // "camera settle + anchored fade-in"); the label just tracks the still-moving
  // node (§4.2, §5).
  // in the print theme the view is still once the slide's motion holds, settled
  features.afterRender(now, settled && (!printClock || printClock.held))
  busyMark.update(sceneManager.busy || mediaJoins > 0, now)
  // live plots sample here; t origin is arbitrary (window scrolls relatively). In the print
  // theme, in the frames that step only: a plot holds what the slide's motion did
  if (steps) overlay.tick(now / 1000)
}

const loop = new FrameLoop({
  frame,
  // keep ticking while a scene is live (orbiting needs frames); on scene-less
  // slides, stop once everything has settled — zero rAF work at rest (§4); in
  // the print theme, once the slide's motion holds
  more: () =>
    sceneManager.active !== null ||
    sceneManager.busy ||
    mediaJoins > 0 ||
    (printClock ? !printClock.held : features.settling() || !motion.settled(0.5)),
  // the PDF export's clock, in the print theme
  requestFrame: printClock?.requestFrame,
  now: printClock?.now,
})

function ensureTicking(): void {
  loop.start()
}

for (const event of ['keydown', 'pointerdown', 'wheel', 'hashchange']) {
  window.addEventListener(event, () => ensureTicking())
}

// the start-up screen (index.html) stays until the first slide is shown, so the
// first scene's build (three.js parses its meshes on the main thread, which
// freezes the page) happens behind it; at the latest after 10 s, so a deck that
// fails to start doesn't hide behind it. Set before the deck starts, so the first
// slide clears it however soon it is shown: a slide without a scene runs no timer
// of the engine's at rest (lysark-design.md §4, docs/course-scenes.md)
splashFallback = window.setTimeout(hideSplash, 10_000)

ensureTicking()
engine.start(initialSlide - 1)
