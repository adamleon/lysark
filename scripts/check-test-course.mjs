// usage: node scripts/check-test-course.mjs <course-files.html> <editor-dir>
//
// Engine CI's check that a course's own files (lysark/: course.yaml,
// theme.yaml, custom.css; docs/course-files.md) reach what the course builds:
// the lecture of the engine's test course (test/course), on screen and in the
// PDF's colours, and the editor runtime built in that course. Run after
// `lysark build course-files` and `lysark editor-build` in a copy of the test
// course. Fails with a list of what is wrong.
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchChromium } from './browser.mjs'
import { ciError } from './ci-note.mjs'

const [lectureFile, editorDir] = process.argv.slice(2)
if (!lectureFile || !editorDir) {
  console.error('usage: node scripts/check-test-course.mjs <course-files.html> <editor-dir>')
  process.exit(2)
}

const problems = []
const expect = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`)
  if (!ok) {
    problems.push(what)
    ciError('check-test-course', what)
  }
}

// the lecture, opened from disk as a student opens it
const browser = await launchChromium()
try {
  // two device pixels per CSS pixel, as a sharp laptop screen has, so the
  // course's pixel-ratio of 1.5 caps it (docs/render-settings.md)
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL(resolve(lectureFile)).href)
  await page.waitForFunction(() => !!window.__lysark, null, { timeout: 30_000 })
  const lang = await page.evaluate(() => document.documentElement.lang)
  expect(lang === 'nb', `the lecture's <html lang> is the course's language, nb (got '${lang}')`)

  // the theme (lysark/theme.yaml) and custom.css, on the title slide
  const look = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    const h1 = document.querySelector('.slide-content h1')
    const style = h1 ? getComputedStyle(h1) : null
    return {
      accent: root.getPropertyValue('--accent').trim(),
      accentRgb: root.getPropertyValue('--accent-rgb').trim(),
      plot1: root.getPropertyValue('--plot-1').trim(),
      headings: style?.fontFamily ?? '',
      letterSpacing: style?.letterSpacing ?? '',
      mark: h1 ? getComputedStyle(h1, '::after').backgroundImage : '',
    }
  })
  expect(look.accent === '#0b6bcb' && look.accentRgb === '11, 107, 203', `the theme's accent is the deck's (got ${look.accent}, ${look.accentRgb})`)
  expect(look.plot1 === '#654321', `custom.css's plot-1 wins over the theme's (got ${look.plot1})`)
  expect(/^Georgia/.test(look.headings), `headings are in the theme's font (got ${look.headings})`)
  expect(look.letterSpacing !== 'normal' && look.letterSpacing !== '0px', `custom.css's rule is used (letter-spacing ${look.letterSpacing})`)
  expect(look.mark.startsWith('url("data:image/svg+xml'), `custom.css's image is built into the file (got ${look.mark.slice(0, 40)}…)`)

  // the course logo (lysark/logo.svg): built in, in the lower right corner, the counter to its left
  await page.waitForFunction(() => document.querySelector('.course-logo')?.complete, null, { timeout: 10_000 }).catch(() => {})
  const corner = await page.evaluate(() => {
    const logo = document.querySelector('.course-logo')
    const counter = document.querySelector('.deck-counter')
    if (!logo || !counter) return null
    const l = logo.getBoundingClientRect()
    const c = counter.getBoundingClientRect()
    return { src: logo.getAttribute('src') ?? '', logo: [l.left, l.right, l.top, l.bottom], counter: [c.left, c.right, c.top, c.bottom], w: innerWidth, h: innerHeight }
  })
  expect(corner?.src.startsWith('data:image/svg+xml') === true, `the course logo is built into the file (got ${corner ? corner.src.slice(0, 30) : 'no logo'}…)`)
  expect(
    !!corner && corner.w - corner.logo[1] <= 20 && corner.h - corner.logo[3] <= 20 && corner.logo[1] - corner.logo[0] > 40,
    `the course logo is in the lower right corner (got ${JSON.stringify(corner?.logo)} in ${corner?.w}x${corner?.h})`,
  )
  expect(
    !!corner && corner.counter[1] <= corner.logo[0] - 4,
    `the slide counter is left of the logo (counter ${JSON.stringify(corner?.counter)}, logo ${JSON.stringify(corner?.logo)})`,
  )
  // a phone's stage has no room for it: no logo, the counter in the corner;
  // grown again, the logo is back with the counter to its left
  const cornerAt = async (width, height) => {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(300)
    return page.evaluate(() => {
      const l = document.querySelector('.course-logo').getBoundingClientRect()
      const c = document.querySelector('.deck-counter').getBoundingClientRect()
      return { logoShown: l.width > 0, counterRight: innerWidth - c.right, gap: l.left - c.right }
    })
  }
  const phone = await cornerAt(390, 844)
  expect(!phone.logoShown && Math.round(phone.counterRight) === 16, `on a phone the logo hides and the counter is in the corner (${JSON.stringify(phone)})`)
  const grown = await cornerAt(1600, 900)
  expect(grown.logoShown && grown.gap >= 4, `grown again, the logo is back with the counter to its left (${JSON.stringify(grown)})`)

  await page.evaluate(() => {
    location.hash = '#2'
  })
  await page.waitForFunction(() => window.__lysark.engine.current.id === 'curve' && !window.__lysark.sceneManager.busy, null, {
    timeout: 30_000,
  })
  const title = await page
    .waitForSelector('.u-title', { timeout: 10_000 })
    .then((el) => el.textContent())
    .catch(() => null)
  expect(title === 'Tidsskalering – cubic', `a curve without a title has the course's words, 'Tidsskalering – cubic' (got '${title}')`)
  // the content is shown two frames after it is put in (src/overlay/overlay.ts)
  await page.waitForSelector('.slide-content.shown h2', { timeout: 10_000 }).catch(() => {})
  const stripe = await page.evaluate(() => {
    const h2 = document.querySelector('.slide-content.shown h2')
    return h2 ? getComputedStyle(h2, '::after').backgroundImage : ''
  })
  expect(stripe.startsWith('url("data:image/svg+xml'), `custom.css's image from assets/ is built into the file (got ${stripe.slice(0, 40)}…)`)

  // video and audio (docs/media.md): stored in pieces (CI builds with small
  // ones), joined into a blob: when the slide shows them, playing, paused
  // when the slide is left
  const goToSlide = async (id) => {
    await page.evaluate((id) => {
      const L = window.__lysark
      L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === id), 'forward')
    }, id)
    // the slide in place with as many video and audio as it has, each loaded
    await page.waitForFunction(
      (id) => {
        const L = window.__lysark
        const want = (L.engine.current.fragments.join('').match(/data-lysark-media="/g) ?? []).length
        const shown = document.querySelectorAll('.slide-content.shown video, .slide-content.shown audio').length
        return L.engine.current.id === id && shown === want && document.querySelectorAll('.slide-content').length === 1 && L.media.settled()
      },
      id,
      { timeout: 30_000 },
    )
  }
  const piecesBefore = await page.evaluate(() => document.querySelectorAll('script[type="application/octet-stream"]').length)
  await goToSlide('video')
  const video = await page.evaluate(async () => {
    const v = document.querySelector('.slide-content.shown video')
    const pieces = document.querySelectorAll('script[type="application/octet-stream"][data-lysark-media="0"]').length
    if (!v) return null
    v.muted = true
    await v.play().catch(() => {})
    await new Promise((r) => setTimeout(r, 600))
    return { src: v.src, ready: v.readyState, width: v.videoWidth, time: v.currentTime, label: v.getAttribute('aria-label'), pieces }
  })
  expect(piecesBefore > 4, `the files are stored in pieces in the lecture file (${piecesBefore} pieces)`)
  expect(
    !!video && video.src.startsWith('blob:') && video.ready >= 2 && video.width === 320 && video.time > 0.1,
    `the MP4 video plays from a blob: the page joined (${JSON.stringify(video)})`,
  )
  expect(video?.pieces === 0, `a joined file's pieces are taken out of the page (${video?.pieces} left)`)
  expect(video?.label === 'A test clip', `a Markdown video's text is its label (got '${video?.label}')`)
  // Space on the focused video plays and pauses it, and doesn't change the slide
  const space = await page.evaluate(() => {
    const v = document.querySelector('.slide-content.shown video')
    v.focus()
    return v.paused
  })
  await page.keyboard.press(' ')
  await page.waitForTimeout(300)
  const afterSpace = await page.evaluate(() => ({ slide: window.__lysark.engine.current.id, paused: document.querySelector('.slide-content.shown video')?.paused }))
  expect(afterSpace.slide === 'video' && afterSpace.paused !== space, `Space plays or pauses a focused video and stays on the slide (${JSON.stringify(afterSpace)})`)
  // playing as the slide is left: paused as its fade starts, while it is still on
  // the page (so only the engine's pause can have stopped it), not heard on
  const leaving = await page.evaluate(async () => {
    const v = document.querySelector('.slide-content.shown video')
    await v.play().catch(() => {})
    const playing = !v.paused
    const L = window.__lysark
    L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'more-media'), 'forward')
    for (let i = 0; i < 120; i++) {
      await new Promise((r) => requestAnimationFrame(r))
      const content = v.closest('.slide-content')
      if (v.isConnected && content && !content.classList.contains('shown')) return { playing, fading: true, paused: v.paused }
      if (!v.isConnected) break
    }
    return { playing, fading: false, paused: v.paused }
  })
  expect(
    leaving.playing && leaving.fading && leaving.paused,
    `a video playing on a slide is paused as the slide fades out (${JSON.stringify(leaving)})`,
  )
  await goToSlide('more-media')
  // autoplay (muted) plays by itself when the slide is shown
  await page.waitForTimeout(400)
  const auto = await page.evaluate(() => {
    const v = document.querySelector('.slide-content.shown video')
    return { autoplay: v?.hasAttribute('autoplay'), paused: v?.paused, time: v?.currentTime }
  })
  expect(auto.paused === false && auto.time > 0, `an autoplay video plays by itself when its slide is shown (${JSON.stringify(auto)})`)
  const more = await page.evaluate(() =>
    [...document.querySelectorAll('.slide-content.shown video, .slide-content.shown audio')].map((m) => ({
      tag: m.tagName.toLowerCase(),
      blob: m.src.startsWith('blob:'),
      ready: m.readyState,
      duration: m.duration,
    })),
  )
  expect(
    more.length === 3 && more.every((m) => m.blob && m.ready >= 1),
    `the WebM video, the M4A audio and the WebM audio load from blobs (${JSON.stringify(more)})`,
  )
  // the renderer's settings (docs/render-settings.md): the course's from
  // theme.yaml on a slide of the arm, and scenes/bright.yaml's over them on
  // its own slide; back to the course's on the next slide of the arm
  // and whether the floor's shader draws shadows: switching shadows within a
  // running scene must make the materials' shaders again (three.js doesn't by itself)
  const renderer = () =>
    page.evaluate(() => {
      const L = window.__lysark
      const r = L.sceneLayer.renderer
      let floorShadows = null
      L.sceneLayer.scene.traverse((node) => {
        if (!node.material?.isShadowMaterial) return
        const program = r.properties.get(node.material).currentProgram
        if (program) floorShadows = r.getContext().getShaderSource(program.fragmentShader).includes('#define USE_SHADOWMAP')
      })
      return { toneMapping: r.toneMapping, exposure: r.toneMappingExposure, shadows: r.shadowMap.enabled, pixelRatio: r.getPixelRatio(), floorShadows }
    })
  const goToScene = async (id) => {
    await page.evaluate((id) => {
      const L = window.__lysark
      L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === id), 'forward')
    }, id)
    await page.waitForFunction((id) => window.__lysark.engine.current.id === id && !window.__lysark.sceneManager.busy, id, { timeout: 30_000 })
    // and two of the deck's frames, drawn with the slide's settings: within one running scene,
    // the change draws nothing until the next frame (src/engine/scene-manager.ts), and frames can
    // come slower than 300 ms (scripts/browser.mjs)
    await Promise.all([page.waitForTimeout(300), page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))))])
  }
  // the course's own widget (lysark/widgets/gauge.ts, docs/course-widgets.md): built from the course's
  // code, its look from custom.css, showing where the cart came to rest, x = 0.3 of -0.6 to 0.6
  await goToScene('gauge')
  await page.waitForFunction(() => window.__lysark.motion.settled() && document.querySelector('.slide-content.shown .gauge'), null, { timeout: 30_000 })
  const gauge = await page.evaluate(() => {
    const el = document.querySelector('.slide-content.shown .gauge')
    const track = el?.querySelector('.gauge-track')
    const bar = el?.querySelector('.gauge-bar')
    return {
      label: el?.querySelector('.gauge-label')?.textContent,
      value: el?.querySelector('.gauge-value')?.textContent,
      share: track && bar ? bar.getBoundingClientRect().width / track.getBoundingClientRect().width : null,
      colour: bar ? getComputedStyle(bar).backgroundColor : null,
      grid: el ? getComputedStyle(el).display : null,
    }
  })
  expect(
    gauge.label === 'The cart' && gauge.value === '0.30' && Math.abs((gauge.share ?? 0) - 0.75) < 0.01,
    `the course's own widget shows where the cart is: its label, 0.30, three quarters of the bar (${JSON.stringify(gauge)})`,
  )
  expect(
    gauge.colour === 'rgb(11, 107, 203)' && gauge.grid === 'grid',
    `the course's widget draws in the theme's accent, and custom.css gives its look (${JSON.stringify(gauge)})`,
  )

  // the course's own script (lysark/scripts/sway.ts, docs/course-scripts.md), after the gauge's
  // slide put the cart at 0.3: at the first step it keeps the cart there, from the second it
  // sways it 0.2 each way, back at the first it rests again, and leaving the slide as it sways
  // stops it, where the slide before puts the cart
  await goToScene('sway')
  /**
   * the script running, the cart's setpoint now and 250 ms and two of the deck's frames later (the
   * script sets it in its frame, and frames can come slower than that), its playback, and whether
   * the scripts' feature says it moves the robot on purpose (docs/features.md, "Still")
   */
  const cart = () =>
    page.evaluate(async () => {
      const L = window.__lysark
      const x = L.sceneManager.active?.channels.x
      const first = x?.setpoint
      const moving = L.scripts.feature.moving()
      await new Promise((resolve) => setTimeout(resolve, 250))
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return { running: L.scripts.running, step: L.engine.step, setpoints: [first, x?.setpoint], playback: x?.playback ?? null, moving }
    })
  const rests = await cart()
  expect(
    rests.running === 'sway' && rests.step === 0 && rests.setpoints.every((v) => Math.abs(v - 0.3) < 1e-9),
    `the course's script runs on its slide, and at its first step keeps the cart where the slide before put it, 0.3 (${JSON.stringify(rests)})`,
  )
  expect(rests.moving === true, `a script that drives joints moves the robot on purpose for its whole slide, as it rests too (${JSON.stringify(rests)})`)
  await page.evaluate(() => window.__lysark.engine.next())
  const sways = await cart()
  expect(
    sways.step === 1 && sways.setpoints[0] !== sways.setpoints[1] && sways.setpoints.every((v) => v >= 0.1 - 1e-9 && v <= 0.5 + 1e-9),
    `at the second step it sways the cart, within 0.2 of 0.3 (${JSON.stringify(sways)})`,
  )
  await page.evaluate(() => window.__lysark.engine.prev())
  const back = await cart()
  expect(
    back.step === 0 && back.setpoints.every((v) => Math.abs(v - 0.3) < 1e-9),
    `back at the first step the cart rests where it began (${JSON.stringify(back)})`,
  )
  // to the second step again, and away as the cart sways, off 0.3
  await page.evaluate(() => window.__lysark.engine.next())
  await page.waitForFunction(() => Math.abs(window.__lysark.sceneManager.active.channels.x.setpoint - 0.3) > 0.02, null, { timeout: 10_000 })
  await page.evaluate(() => window.__lysark.engine.goTo(window.__lysark.engine.currentIndex - 1, 'backward'))
  await page.waitForFunction(() => window.__lysark.engine.current.id === 'gauge' && !window.__lysark.engine.entering, null, { timeout: 30_000 })
  const left = await cart()
  expect(
    left.running === null && left.setpoints.every((v) => Math.abs(v - 0.3) < 1e-9) && left.playback === null && left.moving === false,
    `leaving the slide as the cart sways stops the script, and the slide before puts the cart back at 0.3 (${JSON.stringify(left)})`,
  )

  await goToScene('bright')
  const bright = await renderer()
  await goToScene('dim')
  const dim = await renderer()
  await goToScene('lit')
  const lit = await renderer()
  await goToScene('curve')
  const course = await renderer()
  expect(
    course.toneMapping === 4 && course.exposure === 1.1 && course.shadows === true && course.pixelRatio === 1.5,
    `the course's renderer settings: ACES, exposure 1.1, shadows, at most 1.5 device pixels per pixel (${JSON.stringify(course)})`,
  )
  expect(
    bright.toneMapping === 6 && bright.exposure === 1.1 && bright.shadows === true && bright.pixelRatio === 1,
    `a scene file's settings over the course's: AgX, at most 1 device pixel per pixel, the course's exposure and shadows (${JSON.stringify(bright)})`,
  )
  expect(
    dim.toneMapping === 4 && dim.shadows === false && dim.floorShadows === false && lit.shadows === true && lit.floorShadows === true,
    `shadows switched off and on again within one running scene, its shaders made again each time (${JSON.stringify({ dim, lit })})`,
  )

  // an autoplay video in a reveal step: still until its step is shown, playing
  // then, and paused when the step is hidden again
  await goToSlide('stepped')
  await page.waitForTimeout(400)
  const stepped = async () => page.evaluate(() => {
    const v = document.querySelector('.slide-content.shown video')
    return { shown: !v.closest('.fragment:not(.visible)'), paused: v.paused }
  })
  const before = await stepped()
  await page.evaluate(() => window.__lysark.engine.next())
  await page.waitForTimeout(500)
  const revealed = await stepped()
  await page.evaluate(() => window.__lysark.engine.prev())
  await page.waitForTimeout(300)
  const hidden = await stepped()
  expect(
    !before.shown && before.paused && revealed.shown && !revealed.paused && !hidden.shown && hidden.paused,
    `an autoplay video in a reveal step plays when the step is shown, and stops when it is hidden (${JSON.stringify({ before, revealed, hidden })})`,
  )
  expect(errors.length === 0, `the lecture runs without errors${errors.length ? `: ${errors.join('; ')}` : ''}`)

  // the PDF's look: the print colours from theme.yaml, on the engine's light palette
  const print = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 })
  await print.goto(`${pathToFileURL(resolve(lectureFile)).href}?theme=print`)
  await print.waitForFunction(() => !!window.__lysark, null, { timeout: 30_000 })
  const printed = await print.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return { accent: root.getPropertyValue('--accent').trim(), background: root.getPropertyValue('--background').trim() }
  })
  expect(
    printed.accent === '#0a4f96' && printed.background === '#ffffff',
    `the PDF has the theme's print accent on the light palette (got ${printed.accent} on ${printed.background})`,
  )
  // its 3D view at the export's 2 device pixels per pixel, not the course's 1.5 for the screen
  await print.evaluate(() => {
    const L = window.__lysark
    L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'curve'), 'forward')
  })
  await print.waitForFunction(() => window.__lysark.engine.current.id === 'curve' && !window.__lysark.sceneManager.busy, null, { timeout: 30_000 })
  const printRatio = await print.evaluate(() => window.__lysark.sceneLayer.renderer.getPixelRatio())
  expect(printRatio === 2, `the PDF draws the 3D view at 2 device pixels per pixel, whatever the course's pixel-ratio (got ${printRatio})`)
  // and its video and audio: a frame of the video without controls, a note
  // naming each, in the course's language; no audio player
  await print.evaluate(() => {
    const L = window.__lysark
    L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'more-media'), 'forward')
  })
  await print.waitForFunction(
    () => {
      const L = window.__lysark
      const want = (L.engine.current.fragments.join('').match(/data-lysark-media="/g) ?? []).length
      const shown = document.querySelectorAll('.slide-content.shown video, .slide-content.shown audio').length
      return L.engine.current.id === 'more-media' && shown === want && document.querySelectorAll('.slide-content').length === 1 && L.media.settled()
    },
    null,
    { timeout: 30_000 },
  )
  await print.waitForTimeout(400)
  const paper = await print.evaluate(() => ({
    notes: [...document.querySelectorAll('.slide-content.shown .media-note')].map((n) => n.textContent),
    controls: document.querySelector('.slide-content.shown video')?.controls,
    frame: document.querySelector('.slide-content.shown video')?.readyState,
    // its autoplay doesn't play in the PDF, which shows the frame it chose
    paused: document.querySelector('.slide-content.shown video')?.paused,
    audioShown: [...document.querySelectorAll('.slide-content.shown audio')].some((a) => getComputedStyle(a).display !== 'none'),
  }))
  expect(
    paper.notes.join(' | ') === 'Video: videos/clip.webm, i forelesningsfilen | Lyd: audio/tone.m4a, i forelesningsfilen | Lyd: audio/tone.webm, i forelesningsfilen',
    `the PDF names each video and audio in a note, in the course's language (${JSON.stringify(paper.notes)})`,
  )
  expect(
    paper.controls === false && paper.frame >= 2 && paper.paused === true && !paper.audioShown,
    `the PDF shows the video's frame without controls, not playing, and no audio player (${JSON.stringify(paper)})`,
  )
  // and the course's own widget in the print theme's accent: it reads the token as it draws, not as
  // its module loads, before the page has set the print theme (docs/course-widgets.md)
  await print.evaluate(() => {
    const L = window.__lysark
    L.engine.goTo(L.engine.opts.slides.findIndex((s) => s.id === 'gauge'), 'forward')
  })
  await print.waitForFunction(
    () => window.__lysark.engine.current.id === 'gauge' && window.__lysark.motion.settled() && document.querySelector('.slide-content.shown .gauge-bar'),
    null,
    { timeout: 30_000 },
  )
  const printedGauge = await print.evaluate(() => getComputedStyle(document.querySelector('.slide-content.shown .gauge-bar')).backgroundColor)
  expect(
    printedGauge === 'rgb(10, 79, 150)',
    `in the PDF the course's widget draws in the theme's print accent, #0a4f96 (got ${printedGauge})`,
  )
  // and the course's script holds one still state in the PDF (the author's answer 5): started at its
  // slide's last step, the cart at the end of its sway, 0.5, at rest, as the page is taken
  await print.evaluate(() => window.__lysark.engine.next())
  await print.waitForFunction(() => window.__lysark.engine.current.id === 'sway' && !window.__lysark.engine.entering && window.__lysark.printClock.held, null, {
    timeout: 30_000,
  })
  const still = await print.evaluate(() => {
    const L = window.__lysark
    const x = L.sceneManager.active?.channels.x
    return {
      step: L.engine.step,
      setpoint: x?.setpoint,
      at: x?.x,
      settled: L.motion.settled(),
      gauge: document.querySelector('.slide-content.shown .gauge-value')?.textContent,
    }
  })
  expect(
    Math.abs(still.setpoint - 0.5) < 1e-9 && Math.abs(still.at - 0.5) < 0.005 && still.settled && still.gauge === '0.50',
    `in the PDF the course's script holds the cart still at the end of its sway, 0.50 on the gauge (${JSON.stringify(still)})`,
  )
} finally {
  await browser.close()
}

// the editor runtime built in the course: the panel shows the course's settings
// too (the panel's page is the extension's own, so the runtime sets its lang)
const scripts = readdirSync(join(editorDir, 'assets')).filter((f) => f.endsWith('.js'))
expect(
  // the settings module, minified: {language:"nb"}
  scripts.some((f) => /language:\s*"nb"|"language":\s*"nb"/.test(readFileSync(join(editorDir, 'assets', f), 'utf8'))),
  "the editor runtime has the course's settings",
)
// the course's own scene (lysark/scenes/cart.ts, docs/course-scenes.md): its code, whose root
// is named scene:cart, and its description, by its path from the course
const code = scripts.map((f) => readFileSync(join(editorDir, 'assets', f), 'utf8')).join('\n')
expect(code.includes('scene:cart') && code.includes('lysark/scenes/cart.yaml'), "the editor runtime has the course's own scene, cart, and its description")
// and its own widget (lysark/widgets/gauge.ts, docs/course-widgets.md): its builder, which names
// its elements gauge-…, and its description, by its path from the course
expect(code.includes('gauge-track') && code.includes('lysark/widgets/gauge.yaml'), "the editor runtime has the course's own widget, gauge, and its description")
// and its own script (lysark/scripts/sway.ts, docs/course-scripts.md): its code, which says so if the
// scene has no joint x, and its description, by its path from the course
expect(
  code.includes("the scene has no joint 'x'") && code.includes('lysark/scripts/sway.yaml'),
  "the editor runtime has the course's own script, sway, and its description",
)
const styles = readdirSync(join(editorDir, 'assets'))
  .filter((f) => f.endsWith('.css'))
  .map((f) => readFileSync(join(editorDir, 'assets', f), 'utf8'))
  .join('\n')
expect(/--accent:\s*#0b6bcb/.test(styles), "the editor runtime has the course's theme")
expect(/letter-spacing:\s*\.12em/.test(styles), "the editor runtime has the course's custom.css")
// the panel's page takes images only as data: (src/editor/panel-page.js)
expect(
  (styles.match(/data:image\/svg\+xml/g) ?? []).length >= 2 &&
    !readdirSync(join(editorDir, 'assets')).some((f) => f.startsWith('mark') || f.startsWith('stripe')),
  "custom.css's images, from lysark/ and from assets/, are built into the editor runtime's CSS, not files of their own",
)

if (problems.length > 0) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''} with the test course`)
  process.exit(1)
}
console.log('\nThe test course has its own files in the lecture and the editor runtime.')
