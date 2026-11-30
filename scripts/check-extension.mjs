// End-to-end check of the Lysark VS Code extension (docs/editor-host.md): the
// real extension in VS Code for the web (@vscode/test-web, cross-origin
// isolated like vscode.dev and github.dev), driven with Playwright, against an
// editor runtime served the way GitHub Pages serves it. For each editor
// folder it makes a small course from the demo lecture (an image in the
// lecture folder, one in the course's assets/, a scene file, and models in
// both), opens slides.md, checks finding one's way in it (extension 0.4.0,
// docs/slide-navigation.md: Quick Outline lists the slides' own headings, every
// settings block is folded on opening, each slide's first line has its
// separator, Lysark: Fold or Unfold Slide Settings opens and folds them, a
// slide typed between two others leaves the blocks after it folded, a
// README.md and a slides.md at the course's top keep their own headings, and
// the first slide typed into a new lecture stays open), puts the cursor in a
// later slide and opens the preview, which must start on that slide with no
// slide shown before it (extension 0.4.1), types new slides, which Ctrl+S and
// ▷ must show, starting there, but not after a slide was chosen in the panel
// (extension 0.4.2), and, by the runtime's message version:
//
//   3  images shown from both folders, and with models (v2.13.0) models from
//      both folders shown in the scene, and from v2.14.0 those with material:
//      file in their files' own look, a texture's image loaded from a data:
//      address with no blob: address asked for (this panel's connect-src has
//      none); a model just over the 32 MB VS Code's editor reads, made in the
//      course at run time, named in the banner, from engine v2.14.1 with its
//      size (extension 0.4.1 says it); saving a scene file sends the files
//      again; V and Scene Actions… write the view into slides.md; undoing that
//      edit reaches the panel; and with an engine that has named views
//      (v2.5.0), V on a slide that names one writes it into the scene file,
//      and every slide that uses it takes it; with Save view as… (v2.6.0),
//      Shift+V makes a new view and scene file, and one Ctrl+Z undoes both;
//      with the joint sliders (v2.8.0), J and P change the pose a slide
//      names in the scene file, in place; with Save pose as… (v2.9.0),
//      Shift+P adds a new pose to a scene file and names it on the slide;
//      with the object handles (v2.12.0), dragging an object with M writes
//      its at into the scene file, in place
//   2  (engine v2.3.x) V writes the view; Scene Actions… says to update the engine
//
//   node scripts/check-extension.mjs <editor dir> [<editor dir> …]
//
// Not part of CI: it runs one pinned VS Code Insiders build (VSCODE_COMMIT below),
// downloaded on the first run only (about 55 MB, into extension/.vscode-test-web), as the
// workbench's markup changes between Insiders builds. Unpinned, test-web asked for the newest
// build on every run and, when there was one, deleted the cached one and downloaded it. Moving
// the pin is a deliberate change. Run it before an extension release, with this engine's
// editor (`node bin/lysark.mjs editor-build`) and the previous release's.
import { execSync, spawn } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'
import { parse as parseYaml } from 'yaml'
import { launchBrowser } from './browser.mjs'
import { EDITOR_PREFIX, serveEditor, stopServer } from './editor-server.mjs'
import { editorProtocol } from '../src/editor/panel-page.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const EXTENSION = join(ROOT, 'extension')
const TEST_WEB = '@vscode/test-web@0.0.80'
/** the VS Code for the web build the check runs: Insiders 1.147, cached in extension/.vscode-test-web */
const VSCODE_COMMIT = '0f38c8f0ffcd27a721b2927a22f1c02085e2c8a0'

/**
 * true if the editor build knows named views (engine v2.5.0): its compiler's
 * message for a misspelled one is in its files
 */
function knowsNamedViews(editorDir) {
  return buildSays(editorDir, 'a named view needs')
}

/** true if the editor build knows named poses (engine v2.7.0): the compiler's limits message is in its files */
function knowsPoses(editorDir) {
  return buildSays(editorDir, 'outside its limits')
}

/** true if the editor build knows objects in scene files (engine v2.11.0): the compiler's message for a ring of parents is in its files */
function knowsObjects(editorDir) {
  return buildSays(editorDir, 'hang on each other in a ring')
}

/**
 * Where a slide of the demo lecture is (0-based), by its id, so the checks
 * below go to the slide they mean when slides are added to the demo
 */
function demoSlide(id) {
  const ids = [...readFileSync(join(ROOT, 'lectures/demo/slides.md'), 'utf8').matchAll(/^id: *(\S+?) *\r?$/gm)].map((m) => m[1])
  const index = ids.indexOf(id)
  if (index < 0) throw new Error(`the demo lecture has no slide '${id}' (its slides: ${ids.join(', ')})`)
  return index
}

/** true if one of the editor build's scripts holds `text` */
function buildSays(editorDir, text) {
  const assets = join(editorDir, 'assets')
  return readdirSync(assets).some((f) => f.endsWith('.js') && readFileSync(join(assets, f), 'utf8').includes(text))
}

/** true if the editor build has the joint sliders and P (engine v2.8.0): the sliders' line about P is in its files */
function knowsPosePanel(editorDir) {
  return buildSays(editorDir, 'P: save this pose into slide')
}

/** true if the editor build has Save pose as… (engine v2.9.0): its dialog's title is in its files */
function knowsSavePoseAs(editorDir) {
  return buildSays(editorDir, "Save the robot's pose")
}

/** true if the editor build moves objects (engine v2.12.0): the objects' panel line is in its files */
function knowsObjectHandles(editorDir) {
  return buildSays(editorDir, 'Letting go writes the object')
}

/** true if the editor build shows models from files (engine v2.13.0): the compiler's message for a file type it can't show is in its files */
function knowsModels(editorDir) {
  return buildSays(editorDir, "isn't a file a lecture can show")
}

/** true if the editor build shows models in their files' own look (engine v2.14.0): the message for a textured model without material: is in its files */
function knowsTextures(editorDir) {
  return buildSays(editorDir, 'write material: file to show them')
}

/** true if the editor build names the size of a model VS Code won't read (engine v2.14.1): its words for one are in its files */
function knowsModelSize(editorDir) {
  return buildSays(editorDir, "VS Code's editor reads per file")
}

/**
 * A model just over the 32 MB VS Code's editor reads per file (MAX_READ_BYTES
 * in extension/src/extension.ts), made in the course at run time (never
 * committed; the course is deleted after), and the object that shows it. The
 * extension sends the panel no bytes of it, only that it is too large, and
 * from 0.4.1 its size.
 */
const OVERSIZED_MODEL = 'models/oversized.stl'
const OVERSIZED_OBJECT = 'oversized part'
const OVERSIZED_BYTES = 32_000_001

/** the demo's scene file comment that starts its models, which come last (lectures/demo/scenes/arm.yaml) */
const MODELS_MARK = /\r?\n[ \t]*# models \(from v2\.13\.0\)[\s\S]*$/

/** the model makeCourse adds from the course's assets/, by its path from the lecture folder */
const ASSETS_MODEL = '../../assets/bracket.stl'

/** the srcs of the models in a course's demo lecture, as its scene file writes them */
function courseModels(course) {
  const objects = parseYaml(readFileSync(join(course, 'lectures/demo/scenes/arm.yaml'), 'utf8')).objects ?? {}
  return Object.values(objects).flatMap((object) => (typeof object?.model === 'string' ? [object.model] : []))
}

/** the demo's objects with material: file (from v2.14.0), by name: in an older editor the line is an error */
function ownLookObjects(arm) {
  const objects = parseYaml(arm).objects ?? {}
  return Object.keys(objects).filter((name) => objects[name]?.material === 'file')
}

/** true if the editor build has Save view as… (engine v2.6.0): its dialog's title is in its files */
function knowsSaveAs(editorDir) {
  const assets = join(editorDir, 'assets')
  return readdirSync(assets).some((f) => f.endsWith('.js') && readFileSync(join(assets, f), 'utf8').includes('Save this camera view'))
}

/**
 * The demo's slides.md with every `camera: <name>` written out as the view's
 * values, for an editor that doesn't know named views.
 */
function inlineViews(slides, sceneText) {
  const views = parseYaml(sceneText).views ?? {}
  return slides.replace(/^camera: *(\S[^\r\n]*?) *(?=\r?$)/gm, (line, name) => (views[name] ? `camera: ${JSON.stringify(views[name])}` : line))
}

/**
 * The demo's slides.md with every `joints: <name>` written out as the pose's
 * values, for an editor that doesn't know named poses (the demo's arm scene:
 * a list is joint1, joint2, joint3).
 */
function inlinePoses(slides, sceneText) {
  const poses = parseYaml(sceneText).poses ?? {}
  const asJoints = (pose) => (Array.isArray(pose) ? Object.fromEntries(pose.map((v, k) => [`joint${k + 1}`, v])) : pose)
  return slides.replace(/^joints: *(\S[^\r\n]*?) *(?=\r?$)/gm, (line, name) => (poses[name] ? `joints: ${JSON.stringify(asJoints(poses[name]))}` : line))
}

/**
 * The course's README.md: a Markdown file that is not a slides.md, with a
 * heading between two `---` lines that a plugin treating it as slides would
 * hide (not at the top, where Markdown would read the pair as front matter)
 */
const README = '# Test course\n\nNot a lecture: Lysark leaves its headings alone.\n\n---\n## Between two rules\n---\n\n## After the rules\n'

/**
 * A slides.md at the top of the course, as another slide tool's deck might
 * be: not a lecture (that is lectures/<name>/slides.md), though it splits by
 * Lysark's rules, which would fold `## Second` away as settings and label the
 * slides. It starts with an empty line, so Markdown reads no front matter.
 */
const OTHER_DECK = '\n---\nlayout: cover\n---\n# A deck\n\nText.\n\n---\n## Second\n---\n\n## Third\n'

/**
 * Each slide of a slides.md, by the compiler's rules (src/compiler/slide-ranges.ts),
 * written out again here so the check doesn't take the extension's word for
 * them: its opening and closing `---` lines (0-based) and its id
 */
function slideParts(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const fence = (line) => line.trimEnd() === '---'
  const parts = []
  let i = 0
  while (i < lines.length && !fence(lines[i])) i++
  while (i < lines.length) {
    const open = i++
    while (i < lines.length && !fence(lines[i])) i++
    if (i >= lines.length) throw new Error(`slides.md: the settings block on line ${open + 1} has no closing ---`)
    const close = i++
    let code = false
    while (i < lines.length && !(fence(lines[i]) && !code)) {
      if (/^(?:`{3,}|~{3,})/.test(lines[i].trimStart())) code = !code
      i++
    }
    const id = lines.slice(open + 1, close).map((line) => /^id: *(\S+?) *$/.exec(line)?.[1]).find(Boolean) ?? null
    parts.push({ open, close, id })
  }
  return parts
}

/**
 * The outline VS Code's Markdown extension makes of a text: each heading as
 * `## text`, its text the heading's plain text, as the Markdown language
 * service names its symbols
 */
function outlineOf(text) {
  const tokens = new MarkdownIt({ html: true }).parse(text, {})
  const plain = (token) => (token.children ? token.children.map(plain).join('') : ['text', 'code_inline'].includes(token.type) ? token.content : '')
  return tokens.flatMap((token, k) => (token.type === 'heading_open' ? [`${'#'.repeat(Number(token.tag.slice(1)))} ${plain(tokens[k + 1]).trim()}`] : []))
}

/** a course folder whose workspace settings point the extension at `editorUrl` */
function makeCourse(editorUrl, namedViews, poses, objects, models, textures) {
  const dir = mkdtempSync(join(tmpdir(), 'lysark-course-'))
  const lecture = join(dir, 'lectures', 'demo')
  mkdirSync(join(lecture, 'scenes'), { recursive: true })
  mkdirSync(join(dir, 'assets'))
  mkdirSync(join(dir, '.vscode'))
  cpSync(join(ROOT, 'lectures/demo/images'), join(lecture, 'images'), { recursive: true })
  cpSync(join(ROOT, 'lectures/demo/models'), join(lecture, 'models'), { recursive: true })
  let arm = readFileSync(join(ROOT, 'lectures/demo/scenes/arm.yaml'), 'utf8')
  // objects come last in the file (their slide's anchors then warn, and the camera stays),
  // and the models last among them
  if (!objects) arm = arm.replace(/\r?\nobjects:[\s\S]*$/, '\n')
  else if (!models) {
    if (!MODELS_MARK.test(arm)) throw new Error("lectures/demo/scenes/arm.yaml has no '# models (from v2.13.0)' comment to leave its models out at")
    arm = arm.replace(MODELS_MARK, '\n')
  } else {
    // an editor before v2.14.0 knows no material: file, and refuses a textured model: such an
    // object is left out, and an untextured one gets the grey preset
    if (!textures) {
      const all = parseYaml(arm).objects ?? {}
      for (const name of ownLookObjects(arm)) {
        const file = readFileSync(join(ROOT, 'lectures/demo', all[name].model))
        const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8'))
        const block = new RegExp(`(\\r?\\n  ${name}:[^\\r\\n]*)((?:\\r?\\n {4}[^\\r\\n]*)*)`)
        arm = arm.replace(block, (_, head, body) => ((json.images ?? []).length > 0 ? '' : head + body.replace(/\r?\n {4}material: file[^\r\n]*/, '')))
      }
    }
    // a model from the course's assets/ too: its bytes as they are (the extension reads any file's)
    writeFileSync(join(dir, 'assets/bracket.stl'), readFileSync(join(ROOT, 'lectures/demo/models/bracket.stl')))
    // and one too large for VS Code's editor: never read, so its bytes don't matter
    writeFileSync(join(lecture, OVERSIZED_MODEL), Buffer.alloc(OVERSIZED_BYTES))
    arm =
      `${arm.replace(/\s*$/, '\n')}  shelf bracket:\n    model: ${ASSETS_MODEL}\n    unit: mm\n    up: z\n    at: [0.12, 0.3, -0.12]\n    parent: table\n` +
      `  ${OVERSIZED_OBJECT}:\n    model: ${OVERSIZED_MODEL}\n    at: [-0.6, 0, 0.6]\n`
  }
  let slides = readFileSync(join(ROOT, 'lectures/demo/slides.md'), 'utf8')
  // what an older editor doesn't know is written out as numbers
  if (!poses) slides = inlinePoses(slides, arm)
  if (namedViews) writeFileSync(join(lecture, 'scenes/arm.yaml'), poses ? arm : arm.replace(/\r?\nposes:[\s\S]*$/, '\n'))
  else slides = inlineViews(slides, arm)
  writeFileSync(join(lecture, 'slides.md'), `${slides}\n---\nid: asset-image\n---\n## An image from the course assets\n\n![dot](../../assets/dot.svg)\n`)
  writeFileSync(join(lecture, 'scenes/agilus.yaml'), 'base: agilus\n')
  writeFileSync(
    join(dir, 'assets/dot.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#c33"/></svg>\n',
  )
  const pkg = { name: 'test-course', private: true, homepage: 'https://example.invalid/test-course/', dependencies: { lysark: 'github:adamleon/lysark' } }
  writeFileSync(join(dir, 'package.json'), JSON.stringify(pkg, null, 2))
  writeFileSync(join(dir, '.vscode/settings.json'), JSON.stringify({ 'lysark.editorUrl': editorUrl }))
  writeFileSync(join(dir, 'README.md'), README)
  writeFileSync(join(dir, 'slides.md'), OTHER_DECK)
  // a lecture just begun, for typing its first slide
  mkdirSync(join(dir, 'lectures/new'))
  writeFileSync(join(dir, 'lectures/new/slides.md'), '')
  return dir
}

/** move the cursor of the active editor to line `n` (1-based) with Go to Line */
async function goToLine(page, n) {
  await page.keyboard.press('Control+G')
  await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
  await page.keyboard.type(String(n), { delay: 10 })
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
}

/**
 * Holding a panel page as it starts: a page asks for the deck's script (assets/main-*.js) once it
 * has its files and has begun to start the deck, and says 'shown' only once it has it. Armed, the
 * next request for it waits until released (or 60 s); the editor server asks `wait` before each
 * file it serves.
 */
const deckHold = (() => {
  let armed = false
  let asked = () => {}
  let release = () => {}
  return {
    /** hold the next page that starts; resolves once it asks for the script (it then has its files) */
    arm() {
      armed = true
      return new Promise((done) => {
        asked = done
      })
    },
    /** let the held page go on, and hold no other */
    release() {
      armed = false
      release()
    },
    async wait(rel) {
      if (!armed || !/^assets\/main-[^/]+\.js$/.test(rel ?? '')) return
      armed = false
      asked()
      await new Promise((done) => {
        const timer = setTimeout(done, 60_000)
        release = () => {
          clearTimeout(timer)
          done()
        }
      })
    },
  }
})()

function freePort() {
  return new Promise((done) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      server.close(() => done(port))
    })
  })
}

/** VS Code for the web on `port`, with the extension from extension/, opened on `folder` */
async function startTestWeb(folder, port) {
  const windows = process.platform === 'win32'
  const args = ['--yes', TEST_WEB, '--quality=insiders', `--commit=${VSCODE_COMMIT}`, '--extensionDevelopmentPath=.', '--browserType=none', `--port=${port}`, '--coi', windows ? `"${folder}"` : folder]
  const child = spawn('npx', args, { cwd: EXTENSION, shell: windows, detached: !windows })
  const stop = () => {
    running.delete(stop)
    try {
      // the whole tree: npx, and test-web under it
      if (windows) execSync(`taskkill /pid ${child.pid} /t /f`, { stdio: 'ignore' })
      else process.kill(-child.pid)
    } catch {
      // already gone
    }
  }
  running.add(stop)
  let output = ''
  try {
    await new Promise((done, failed) => {
      const timer = setTimeout(() => failed(new Error(`VS Code for the web did not start:\n${output.slice(-2000)}`)), 300_000)
      const read = (chunk) => {
        output += chunk
        if (/Listening on http/.test(output)) {
          clearTimeout(timer)
          done()
        }
      }
      child.stdout.on('data', read)
      child.stderr.on('data', read)
      child.on('exit', (code) => failed(new Error(`VS Code for the web exited (${code}):\n${output.slice(-2000)}`)))
    })
  } catch (err) {
    stop()
    throw err
  }
  return stop
}

/** test-web servers still running, stopped also when the check is interrupted (Ctrl+C) */
const running = new Set()
process.on('SIGINT', () => {
  for (const stop of [...running]) stop()
  process.exit(130)
})

/**
 * The active editor's lines in sight, as VS Code renders them: each with its
 * line number, its text, and the content of every ::after in it (a
 * separator's label, a folded block's ⋯). Runs in the page.
 */
function linesInSight() {
  const editor = document.querySelector('.editor-group-container.active .monaco-editor')
  if (!editor) return []
  const outside = (e) => !e.closest('.sticky-widget')
  const numbers = [...editor.querySelectorAll('.margin-view-overlays .line-numbers')]
    .filter(outside)
    .map((e) => ({ top: e.getBoundingClientRect().top, n: Number(e.textContent.trim()) }))
  return [...editor.querySelectorAll('.view-lines .view-line')].filter(outside).map((line) => {
    const top = line.getBoundingClientRect().top
    const box = line.querySelector('.inline-folded')?.getBoundingClientRect()
    return {
      n: numbers.find((x) => Math.abs(x.top - top) < 3)?.n,
      text: line.textContent.replace(/\u00a0/g, ' '),
      after: [...line.querySelectorAll('span')].map((s) => getComputedStyle(s, '::after').content).filter((c) => c && c !== 'none' && c !== 'normal'),
      dots: box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null,
    }
  })
}

/**
 * Finding one's way in slides.md (extension 0.4.0, docs/slide-navigation.md),
 * in the lecture drive just opened, as VS Code shows it: Quick Outline, which
 * lines are shown (the folds), the separators, the fold command, a slide
 * typed between two others; the course's README.md and a slides.md at its
 * top, which are not lectures and
 * must keep their own headings; and the first slide typed into a new lecture,
 * which stays open. Leaves every settings block open and the demo's slides.md
 * in front, as the steps after it expect.
 */
async function checkNavigation(page, course, { check, tab, quickOpen }) {
  const slides = readFileSync(join(course, 'lectures/demo/slides.md'), 'utf8')
  const parts = slideParts(slides)
  const folded = parts.filter((p) => p.close > p.open + 1)
  // the lines a folded block hides (1-based, as VS Code numbers them): its settings and its closing ---
  const settings = new Set(folded.flatMap((p) => Array.from({ length: p.close - p.open }, (_, k) => p.open + 2 + k)))
  const plain = slides.replace(/\r\n/g, '\n').split('\n')
  const expected = outlineOf(plain.map((line, k) => (parts.some((p) => k >= p.open && k <= p.close) ? '' : line)).join('\n'))

  /** every line of the active editor VS Code renders, by number, scrolling it from top to bottom (and back) */
  const rendered = async () => {
    // the editor's box on screen (its .view-lines is as tall as the whole text); the mouse goes
    // over the line numbers, since over the text a hover can open under it and take the wheel
    const box = await page.locator('.editor-group-container.active .monaco-editor').first().boundingBox()
    await page.mouse.move(box.x + 12, box.y + box.height / 2)
    // each wheel tick scrolls the editor about 50 px, however large its delta
    const ticks = async (delta, count) => {
      for (let k = 0; k < count; k++) await page.mouse.wheel(0, delta)
      await page.waitForTimeout(150)
    }
    const toTop = async () => {
      for (let k = 0; k < 80 && !(await page.evaluate(linesInSight)).some((l) => l.n === 1); k++) await ticks(-100, 10)
      await page.waitForTimeout(300)
    }
    await toTop()
    const seen = new Map()
    for (let k = 0, still = 0; k < 400 && still < 3; k++) {
      const before = seen.size
      for (const line of await page.evaluate(linesInSight)) if (line.n) seen.set(line.n, line)
      still = seen.size === before ? still + 1 : 0
      await ticks(100, 3)
    }
    await toTop()
    return seen
  }
  /** lines of 1…count shown though `hidden` has them, or hidden though it doesn't */
  const misshown = (seen, count, hidden) => {
    const wrong = []
    for (let n = 1; n <= count; n++) if (seen.has(n) === hidden.has(n)) wrong.push(`${n}${seen.has(n) ? ' shown' : ' hidden'}`)
    return wrong.length ? `; wrong: ${wrong.slice(0, 10).join(', ')}${wrong.length > 10 ? ` and ${wrong.length - 10} more` : ''}` : ''
  }
  /** the symbols Quick Outline (Ctrl+Shift+O) lists for the active editor, in order */
  const quickOutline = async () => {
    await page.keyboard.press('Control+Shift+O')
    await page.waitForSelector('.quick-input-widget .quick-input-list .monaco-list-row .label-name', { timeout: 15_000 }).catch(() => {})
    await page.waitForTimeout(800)
    const rows = new Map()
    const box = await page.locator('.quick-input-widget .quick-input-list').first().boundingBox()
    if (box) await page.mouse.move(box.x + box.width / 2, box.y + 20)
    for (let k = 0; k < 20; k++) {
      const before = rows.size
      const found = await page.$$eval('.quick-input-widget .quick-input-list .monaco-list-row', (els) =>
        els.map((e) => ({ index: Number(e.dataset.index), label: (e.querySelector('.label-name')?.textContent ?? '').replace(/\u00a0/g, ' ').trim() })),
      )
      for (const row of found) if (row.label) rows.set(row.index, row.label)
      if (!box || rows.size === before) break
      await page.mouse.wheel(0, box.height - 40)
      await page.waitForTimeout(250)
    }
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([, label]) => label)
  }
  /** Quick Outline once the Markdown language server has answered: what it lists when it matches, or at last */
  const outline = async (want) => {
    let rows = []
    for (let attempt = 0; attempt < 4; attempt++) {
      rows = await quickOutline()
      if (JSON.stringify(rows) === JSON.stringify(want)) break
      await page.waitForTimeout(2500)
    }
    return rows
  }
  /** run a command from the Command Palette */
  const palette = async (name) => {
    await page.keyboard.press('F1')
    await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
    await page.keyboard.type(name, { delay: 10 })
    await page.waitForTimeout(600)
    await page.keyboard.press('Enter')
    await page.waitForTimeout(1500)
  }
  const foldCommand = () => palette('Lysark: Fold or Unfold Slide Settings')
  /** close the active editor: View: Close Editor, picked by its exact name, since typing it also lists Close All Editors, above it */
  const closeEditor = async () => {
    await page.keyboard.press('F1')
    await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
    await page.keyboard.type('View: Close Editor', { delay: 10 })
    await page.waitForTimeout(600)
    await page
      .locator('.quick-input-widget .quick-input-list .monaco-list-row', { has: page.locator('.label-name', { hasText: /^View: Close Editor$/ }) })
      .first()
      .click()
    await page.waitForTimeout(800)
  }

  // folded on opening: wait for the first block to fold (the folding waits for every provider,
  // Markdown's language server included, which starts with the first Markdown file)
  const first = folded[0]
  for (let k = 0; k < 30; k++) {
    const top = await page.evaluate(linesInSight)
    if (!first || (top.some((l) => l.n === first.open + 1) && !top.some((l) => l.n === first.open + 2))) break
    await page.waitForTimeout(1000)
  }
  const atOpen = await rendered()
  const lineCount = plain.length
  const wrongAtOpen = misshown(atOpen, lineCount, settings)
  check(
    folded.length > 0 && !wrongAtOpen,
    `slides.md opens with every settings block folded (${folded.length}): its opening --- shown, its settings and closing --- not, every other line shown${wrongAtOpen}`,
  )
  if (!first) return

  // the separators: each slide's opening line ends with its number and id, and no other line has one
  const labels = parts.map((p, k) => (p.id ? `slide ${k + 1} · ${p.id}` : `slide ${k + 1}`))
  const missing = parts.flatMap((p, k) => (atOpen.get(p.open + 1)?.after.some((c) => c.includes(labels[k])) ? [] : [`${labels[k]} (line ${p.open + 1}: ${JSON.stringify(atOpen.get(p.open + 1)?.after ?? null)})`]))
  const opening = new Set(parts.map((p) => p.open + 1))
  const stray = [...atOpen.values()].filter((l) => !opening.has(l.n) && l.after.some((c) => /slide \d/.test(c))).map((l) => l.n)
  check(
    missing.length === 0 && stray.length === 0,
    `each slide's opening line carries its separator, "${labels[0]}" to "${labels.at(-1)}"` +
      (missing.length ? `; missing: ${missing.slice(0, 4).join(', ')}` : '') +
      (stray.length ? `; on other lines: ${stray.join(', ')}` : ''),
  )

  // Quick Outline: the slides' own headings, nothing from a settings block
  const rows = await outline(expected)
  check(
    JSON.stringify(rows) === JSON.stringify(expected),
    `Quick Outline lists slides.md's ${expected.length} headings and nothing from a settings block: ${JSON.stringify(rows)}` +
      (JSON.stringify(rows) === JSON.stringify(expected) ? '' : `, expected ${JSON.stringify(expected)}`),
  )

  // the fold command: opens them all, folds them all, folds them all when one was opened by its ⋯,
  // and opens them all again for the steps after this
  const none = new Set()
  await foldCommand()
  const opened = misshown(await rendered(), lineCount, none)
  await foldCommand()
  const refolded = misshown(await rendered(), lineCount, settings)
  const dots = (await page.evaluate(linesInSight)).find((l) => l.n === first.open + 1)?.dots
  if (dots) await page.mouse.click(dots.x, dots.y)
  await page.waitForTimeout(800)
  const oneOpen = (await page.evaluate(linesInSight)).some((l) => l.n === first.open + 2)
  await foldCommand()
  const afterOne = misshown(await rendered(), lineCount, settings)

  // a slide typed between two others, a line at a time, with every block folded: while it is
  // half typed the text doesn't split into slides, and the blocks after it must stay folded
  // (slide-blocks.ts, SlideTracker); its own block stays open, since VS Code folds "imports"
  // ranges once per editor, and the separators after it count on. Then the typed lines are
  // deleted again and the file saved, so the steps after this see the text as it was.
  // the first slide with a body line just above its opening ---
  const at = parts.findIndex((p, k) => k > 0 && p.open - 1 > parts[k - 1].close)
  let typedWrong = at > 0 ? '' : '; no slide has a body line above it'
  if (at > 0) {
    // the typed lines go at the slide's opening line (0-based), which moves down by 3
    const where = parts[at].open
    await goToLine(page, where)
    await page.keyboard.press('End')
    for (const text of ['---', 'id: typed', '---']) {
      await page.keyboard.press('Enter')
      await page.keyboard.type(text, { delay: 40 })
      await page.waitForTimeout(1000)
    }
    await page.waitForTimeout(1500)
    const seen = await rendered()
    const hidden = new Set([...settings].map((n) => (n > where ? n + 3 : n)))
    const label = (n, want) => (seen.get(n)?.after.some((c) => c.includes(want)) ? '' : `; line ${n} lacks "${want}"`)
    typedWrong =
      misshown(seen, lineCount + 3, hidden) +
      label(where + 1, `slide ${at + 1} · typed`) +
      label(where + 4, labels[at].replace(`slide ${at + 1}`, `slide ${at + 2}`))
    await goToLine(page, where + 1)
    for (let k = 0; k < 3; k++) await page.keyboard.press('Shift+ArrowDown')
    await page.keyboard.press('Delete')
    await page.keyboard.press('Control+S')
    await page.waitForTimeout(1000)
  }

  await foldCommand()
  const reopened = misshown(await rendered(), lineCount, none)
  check(
    !opened && !refolded && oneOpen && !afterOne && !reopened,
    'Lysark: Fold or Unfold Slide Settings opened every block, folded them all, folded them all after ⋯ opened one, and opened them again' +
      (opened ? `; opening${opened}` : '') +
      (refolded ? `; folding${refolded}` : '') +
      (oneOpen ? '' : `; clicking the ⋯ of line ${first.open + 1} didn't open its block`) +
      (afterOne ? `; folding with one open${afterOne}` : '') +
      (reopened ? `; opening again${reopened}` : ''),
  )
  check(
    !typedWrong,
    `a slide typed above slide ${at + 1}, a line at a time, stays open, every block stays folded while it is half typed and after, and the slides after it count on${typedWrong}`,
  )

  // files that are not lectures: their headings, folds and lines are Markdown's own (opened from
  // the top of the Explorer: test-web's Quick Open finds no README.md)
  const untouched = async (name, text, what) => {
    await page.locator('.explorer-folders-view .monaco-list-row[aria-level="1"]', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) }).first().dblclick()
    await page.waitForTimeout(1500)
    const want = outlineOf(text)
    const got = await outline(want)
    const seen = await rendered()
    const wrong = misshown(seen, text.split('\n').length, none)
    const labelled = [...seen.values()].filter((l) => l.after.some((c) => /slide \d/.test(c))).map((l) => l.n)
    check(
      JSON.stringify(got) === JSON.stringify(want) && !wrong && labelled.length === 0,
      `${what} keeps its own headings, ${JSON.stringify(got)}, with nothing folded and no separator` +
        (JSON.stringify(got) === JSON.stringify(want) ? '' : `; expected ${JSON.stringify(want)}`) +
        wrong +
        (labelled.length ? `; separators on lines ${labelled.join(', ')}` : ''),
    )
    await closeEditor()
  }
  await untouched('README.md', README, 'README.md')
  await untouched('slides.md', OTHER_DECK, 'A slides.md at the top of the course (not lectures/<name>/slides.md)')

  // a lecture just begun: VS Code folds the blocks of the kind Imports the first time it has some
  // to fold in an editor, so in a file opened without one, the first slide typed would fold with
  // the cursor in it, and the next line typed would land in its settings
  await quickOpen('lectures/new/slides.md')
  await page.waitForSelector('.editor-group-container.active .monaco-editor .view-lines', { timeout: 20_000 })
  await page.waitForTimeout(3000)
  await page.locator('.editor-group-container.active .monaco-editor .view-lines').first().click()
  for (const [k, text] of ['---', 'id: first', '---'].entries()) {
    if (k) await page.keyboard.press('Enter')
    await page.keyboard.type(text, { delay: 40 })
  }
  await page.waitForTimeout(2500)
  const typed = await page.evaluate(linesInSight)
  const shown = typed.map((l) => l.n).filter(Boolean)
  const cursor = ((await page.locator('.statusbar [id="status.editor.selection"]').first().textContent().catch(() => '')) ?? '').trim()
  const label = typed.find((l) => l.n === 1)?.after ?? []
  check(
    [1, 2, 3].every((n) => shown.includes(n)) && /^Ln 3, Col 4\b/.test(cursor) && label.some((c) => c.includes('slide 1 · first')),
    `the first slide typed into a new lecture stays open, the cursor where it was typed, its separator "slide 1 · first": lines ${JSON.stringify(shown)}, ${cursor}, ${JSON.stringify(label)}`,
  )
  // empty again and saved, so that closing it asks nothing
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await page.keyboard.press('Control+S')
  await page.waitForTimeout(1000)
  await closeEditor()
  await tab('slides.md').click()
  await page.waitForTimeout(800)
}

/**
 * Following the cursor into a slide just typed (extension 0.4.2, docs/slide-navigation.md), with
 * the preview open on the first slide and following the cursor, as VS Code shows it: (1) a slide
 * typed after the one shown, a line at a time (the preview stays on the first meanwhile), then
 * Ctrl+S, and Ctrl+S again once the page has the files: the preview starts on the new slide,
 * with no navigation before it (0.4.1 stays on the first; the 0.4.2 first built lost the slide
 * at the second Ctrl+S, which sends nothing new); (2) another slide typed, a slide
 * chosen in the panel, then Ctrl+S: the preview stays on the slide chosen, found in the new text;
 * (3) another slide typed, then ▷: the new slide; (4) the preview on a slide, a slide typed above
 * it and saved, and while the page loaded afresh for that is starting (held there), another slide
 * typed after it and saved: the preview starts on the slide it was on. Then the typed slides are deleted and the file
 * saved (also when a page never settled, which skips the steps after it), and the cursor goes to
 * the first slide, which the preview follows, as the steps after this expect. Returns the deck's
 * frame.
 */
async function checkTypedSlides(page, course, frame, { check, tab }) {
  // the editor's text, kept here as it is typed (the course's slides.md as the steps before left it)
  const current = readFileSync(join(course, 'lectures/demo/slides.md'), 'utf8').replace(/\r\n/g, '\n').split('\n')
  const ids = slideParts(current.join('\n')).map((p) => p.id)
  const parts = () => slideParts(current.join('\n'))
  /** mark the deck's page, so the page that replaces it is told apart */
  const mark = (f) => f.evaluate(() => {
    window.__beforeTyping = true
  }).catch(() => {})
  /** in the page, once its deck has settled: where it is, how many navigations it made, its slides' ids */
  const deckState = () => {
    const L = window.__lysark
    if (window.__beforeTyping || !L?.engine || L.engine.currentIndex < 0 || L.sceneManager.busy) return null
    return { slide: L.engine.currentIndex + 1, navigations: L.engine.navSeq, id: L.engine.opts.slides[L.engine.currentIndex].id, ids: L.engine.opts.slides.map((s) => s.id) }
  }
  /** the deck that loads afresh after the marked one: its state once settled, and again a moment later (no late navigation) */
  const restarted = async (timeout = 60_000) => {
    const until = Date.now() + timeout
    while (Date.now() < until) {
      for (const f of page.frames()) {
        if (!(await f.evaluate(deckState).catch(() => null))) continue
        await page.waitForTimeout(1500)
        const state = await f.evaluate(deckState).catch(() => null)
        if (state) return { frame: f, state }
      }
      await page.waitForTimeout(250)
    }
    return { frame: null, state: null }
  }
  /** a slide typed after line `after` (1-based) of the editor, a line at a time; it is slide `index + 1` then */
  const typeSlide = async (after, id, heading) => {
    await goToLine(page, after)
    await page.keyboard.press('End')
    for (const text of ['---', `id: ${id}`, '---', heading, '']) {
      await page.keyboard.press('Enter')
      if (text) await page.keyboard.type(text, { delay: 40 })
      await page.waitForTimeout(600)
    }
    current.splice(after, 0, '---', `id: ${id}`, '---', heading, '')
    return parts().findIndex((p) => p.id === id)
  }
  const where = (state) => JSON.stringify(state && { slide: state.slide, navigations: state.navigations, id: state.id })

  /** a deck that loaded afresh after the marked one has settled */
  const settledAfresh = async () => {
    for (const f of page.frames()) if (await f.evaluate(deckState).catch(() => null)) return true
    return false
  }
  let next
  /** steps (1) to (3); false if a page never settled, which skips the rest */
  const steps = async () => {
    // (1) a slide typed after the first, then Ctrl+S, and Ctrl+S again, as out of habit, once the
    // first save is done (VS Code joins a save asked for while one is on its way) and before the
    // page loaded afresh for it has started: the second sends nothing new, and the files on their
    // way must still name the slide
    const one = await typeSlide(parts()[1].open, 'typed-one', '## Typed one')
    // the panel's aids are kept across its reloads (docs/stage.md): C on now, still on in the
    // page that loads afresh for this Ctrl+S (checked below), then off again
    const pressC = (f) => f.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', bubbles: true })))
    const classroomOn = (f) => f.evaluate(() => document.documentElement.classList.contains('lysark-classroom')).catch(() => false)
    const hasAids = await frame.evaluate(() => typeof window.__lysark?.engine?.reshow === 'function').catch(() => false)
    if (hasAids) await pressC(frame).catch(() => {})
    const aidBefore = hasAids && (await classroomOn(frame))
    const meanwhile = await frame.evaluate(() => window.__lysark.engine.currentIndex + 1).catch(() => null)
    await mark(frame)
    await frame
      .evaluate(() => {
        window.__sourceCame = false
        window.addEventListener('message', (e) => {
          if (e.data?.type === 'lysark:source') window.__sourceCame = true
        })
      })
      .catch(() => {})
    await page.keyboard.press('Control+S')
    // the first save is done once the page gets its files, and it then compiles them before it
    // answers and the panel loads afresh (VS Code's auto-save of the browser versions has saved
    // the typing already, so the editor never looks unsaved)
    const came = await frame
      .waitForFunction(() => window.__sourceCame, null, { timeout: 20_000, polling: 10 })
      .then(() => true, () => false)
    const early = !(await settledAfresh())
    await page.keyboard.press('Control+S')
    next = await restarted()
    check(
      meanwhile === 1 && came && early && next.state?.slide === one + 1 && next.state.navigations === 1 && next.state.id === 'typed-one',
      `a slide typed after slide 1, a line at a time (the preview stayed on slide ${meanwhile}), then Ctrl+S, and again once its files reached the page (${came ? 'they did' : 'not seen'}, ${early ? 'before' : 'after'} the page loaded afresh started): the preview started on the new slide ${one + 1}, with no other first: ${where(next.state)}`,
    )
    if (!next.frame) return false
    frame = next.frame
    if (hasAids) {
      const aidAfter = await classroomOn(frame)
      check(
        aidBefore && aidAfter,
        `C (the classroom's 16:9 shape), switched on before that Ctrl+S, was ${aidAfter ? 'still on' : 'off'} in the page loaded afresh (VS Code's panel state)`,
      )
      if (aidAfter) await pressC(frame).catch(() => {})
    }

    // (2) another slide typed, then a slide chosen in the panel (as a link to it does), then Ctrl+S
    const two = await typeSlide(parts()[one + 1].open, 'typed-two', '## Typed two')
    const chosenId = 'control-loop'
    // counted in the text the panel shows, which lacks 'typed-two'
    const chosen = parts().filter((p) => p.id !== 'typed-two').findIndex((p) => p.id === chosenId)
    await frame.evaluate((n) => {
      location.hash = `#${n + 1}`
    }, chosen)
    const went = await frame
      .waitForFunction((n) => window.__lysark.engine.currentIndex === n && !window.__lysark.sceneManager.busy, chosen, { timeout: 20_000 })
      .then(() => true, () => false)
    await page.waitForTimeout(800)
    // back to the editor without moving its cursor, which is still in the new slide
    await tab('slides.md').click()
    await page.waitForTimeout(500)
    await mark(frame)
    await page.keyboard.press('Control+S')
    next = await restarted()
    const stayed = parts().findIndex((p) => p.id === chosenId)
    check(
      went && next.state?.slide === stayed + 1 && next.state.navigations === 1 && next.state.id === chosenId,
      `another slide typed (slide ${two + 1}), slide ${chosen + 1} '${chosenId}' chosen in the panel, then Ctrl+S: the preview stayed on '${chosenId}', slide ${stayed + 1} of the new text: ${where(next.state)}`,
    )
    if (!next.frame) return false
    frame = next.frame

    // (3) another slide typed after the one shown, then ▷
    const three = await typeSlide(parts()[stayed + 1].open, 'typed-three', '## Typed three')
    await mark(frame)
    await page.keyboard.press('F1')
    await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
    await page.keyboard.type('Open Lysark Preview', { delay: 10 })
    await page.waitForTimeout(600)
    await page.keyboard.press('Enter')
    next = await restarted()
    check(
      next.state?.slide === three + 1 && next.state.navigations === 1 && next.state.id === 'typed-three',
      `another slide typed after the one shown, then ▷: the preview started on the new slide ${three + 1}: ${where(next.state)}`,
    )
    if (!next.frame) return false
    frame = next.frame

    // (4) the cursor into 'control-loop', which the preview follows; a slide typed above it, the
    // cursor back in it, and Ctrl+S. Then, while the page loaded afresh for that is starting (held
    // there), another slide typed after it, the cursor back in it, and Ctrl+S: that page loads
    // afresh before it has said 'shown', and the next starts on 'control-loop', found in the
    // newest text (up to the 0.4.2 first built, a slide later: the slide, counted in the text the
    // page was starting with, was read as counted in the text shown before it)
    const shownId = 'control-loop'
    const inSlide = (id) => parts().find((p) => p.id === id).close + 2
    await tab('slides.md').click()
    await page.waitForTimeout(400)
    await goToLine(page, inSlide(shownId))
    const before = parts().findIndex((p) => p.id === shownId)
    const followed = await frame
      .waitForFunction((n) => window.__lysark.engine.currentIndex === n && !window.__lysark.sceneManager.busy, before, { timeout: 20_000 })
      .then(() => true, () => false)
    await typeSlide(parts()[before].open, 'typed-four', '## Typed four')
    await goToLine(page, inSlide(shownId))
    await page.waitForTimeout(600)
    await mark(frame)
    const asked = deckHold.arm()
    await page.keyboard.press('Control+S')
    const held = await Promise.race([asked.then(() => true), new Promise((done) => setTimeout(() => done(false), 30_000))])
    await typeSlide(parts()[parts().length - 1].open, 'typed-five', '## Typed five')
    await goToLine(page, inSlide(shownId))
    await page.waitForTimeout(600)
    await page.keyboard.press('Control+S')
    next = await restarted()
    deckHold.release()
    const after = parts().findIndex((p) => p.id === shownId)
    // the newest text's slides: the held page, which a lost second save would leave to start
    // after its hold, has the first text's, and starts on the slide either way
    const newest = JSON.stringify(next.state?.ids) === JSON.stringify(parts().map((p) => p.id))
    check(
      followed && held && newest && next.state?.slide === after + 1 && next.state.navigations === 1 && next.state.id === shownId,
      `the preview on '${shownId}' (slide ${before + 1}${followed ? '' : ', not reached'}), a slide typed above it and saved, then, while the page loaded afresh for it was starting (${held ? 'held there' : 'not seen'}), another typed after it and saved: the preview started on '${shownId}', slide ${after + 1} of the newest text: ${where(next.state)}` +
        (next.state && !newest ? `; its slides aren't the newest text's: ${JSON.stringify(next.state.ids)}` : ''),
    )
    if (!next.frame) return false
    frame = next.frame
    return true
  }
  if (!(await steps())) check(false, 'a page never settled: the steps after it skipped, and the typed slides deleted')
  deckHold.release()

  // the typed slides deleted, the last first, and the file saved: the text as it was (also when
  // a step above failed, so the steps after this one find it)
  await tab('slides.md').click()
  await page.waitForTimeout(400)
  for (const id of ['typed-five', 'typed-four', 'typed-three', 'typed-two', 'typed-one'].filter((id) => current.includes(`id: ${id}`))) {
    const at = current.indexOf(`id: ${id}`) - 1
    await goToLine(page, at + 1)
    for (let k = 0; k < 5; k++) await page.keyboard.press('Shift+ArrowDown')
    await page.keyboard.press('Delete')
    await page.waitForTimeout(400)
    current.splice(at, 5)
  }
  await mark(frame)
  await page.keyboard.press('Control+S')
  next = await restarted()
  if (!next.frame) {
    check(false, 'the typed slides deleted and the file saved: the preview loaded afresh')
    return null
  }
  frame = next.frame
  // the cursor to the first slide, which the preview follows
  await page.keyboard.press('Control+Home')
  const first = await frame
    .waitForFunction(() => {
      const L = window.__lysark
      return L.engine.currentIndex === 0 && !L.sceneManager.busy && !L.cameraCtl.active
    }, null, { timeout: 20_000 })
    .then(() => true, () => false)
  check(
    first && JSON.stringify(next.state.ids) === JSON.stringify(ids),
    `the typed slides deleted and the file saved: the deck has its ${ids.length} slides again, and the preview followed the cursor to slide 1` +
      (JSON.stringify(next.state.ids) === JSON.stringify(ids) ? '' : `; its slides: ${JSON.stringify(next.state.ids)}`),
  )
  return frame
}

/** the workbench steps; returns the lines of the report and whether all passed */
async function drive(page, protocol, namedViews, saveAs, posePanel, savePoseAs, objectHandles, models, textures, modelSize, course, lines) {
  let ok = true
  // a blob: address, which extension 0.4.0's panel can't fetch (its connect-src), asked for or
  // refused, with the frame that asked (VS Code's own workbench and webview host use blob: too)
  const blobs = []
  page.on('request', (req) => {
    if (!req.url().startsWith('blob:')) return
    let asker = null
    try {
      asker = req.frame()
    } catch {
      // a service worker's request has no frame: VS Code's
      return
    }
    blobs.push({ url: req.url(), frame: asker })
  })
  page.on('console', (msg) => {
    if (/Refused to [^\n]*blob:/.test(msg.text())) blobs.push({ url: msg.text().split('\n')[0], frame: null })
  })
  const check = (passed, what) => {
    lines.push(`${passed ? '✓' : '✗'} ${what}`)
    if (!passed) ok = false
  }
  const quickOpen = async (path) => {
    await page.keyboard.press('Control+P')
    await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
    await page.keyboard.type(path, { delay: 10 })
    await page.waitForTimeout(1200)
    await page.keyboard.press('Enter')
  }
  const tab = (text) => page.locator('.tabs-container .tab', { hasText: text }).first()
  /** the deck's frame, once the deck runs (a panel loaded afresh has a new one) */
  const panelFrame = async (timeout = 60_000) => {
    const until = Date.now() + timeout
    while (Date.now() < until) {
      for (const f of page.frames()) {
        if (await f.evaluate(() => !!window.__lysark?.engine).catch(() => false)) return f
      }
      await page.waitForTimeout(500)
    }
    return null
  }
  /** the top of slides.md as the editor shows it (test-web keeps saves in its server, not on disk) */
  const editorTop = async () => {
    await tab('slides.md').click()
    await page.waitForTimeout(400)
    await page.keyboard.press('Control+Home')
    await page.waitForTimeout(400)
    const rows = await page.$$eval('.editor-group-container.active .monaco-editor .view-line', (els) =>
      els.map((e) => ({ top: parseFloat(e.style.top), text: e.textContent.replace(/ /g, ' ') })),
    )
    return rows.sort((a, b) => a.top - b.top).slice(0, 12).map((r) => r.text)
  }
  const changedLines = (before, after) => after.filter((line, i) => line !== before[i])
  const camera = (frame) => frame.evaluate(() => JSON.stringify(window.__lysark.engine.current.effective.camera))
  /** turn the panel's camera, as dragging would, and save the view by V or through Scene Actions… */
  const saveView = async (frame, how) => {
    await frame.evaluate(() => {
      window.__lysark.sceneLayer.camera.position.x += 0.35
    })
    if (how === 'V') {
      await frame.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v' })))
    } else {
      await tab('Lysark').click()
      await page.waitForTimeout(500)
      await page.locator('[aria-label="Scene Actions…"]').first().click()
      await page.waitForSelector('.quick-input-widget .quick-input-list .monaco-list-row', { timeout: 10_000 })
      await page.keyboard.press('Enter') // the first action: save the view
    }
    await page.waitForTimeout(2500)
  }

  await page.waitForSelector('.monaco-workbench', { timeout: 120_000 })
  await page.waitForTimeout(4000)
  await quickOpen('lectures/demo/slides.md')
  await page.waitForSelector('.monaco-editor .view-lines', { timeout: 20_000 })
  await page.waitForTimeout(1500)
  await checkNavigation(page, course, { check, tab, quickOpen })
  // the preview opens on the slide the cursor is in (extension 0.4.1): the cursor goes into the
  // body of the demo's slide 'objects', a slide of the arm scene, as the first slide is
  const startAt = demoSlide('objects')
  const startLine = slideParts(readFileSync(join(course, 'lectures/demo/slides.md'), 'utf8'))[startAt].close + 2
  await goToLine(page, startLine)
  await page.keyboard.press('F1')
  await page.waitForSelector('.quick-input-widget input', { timeout: 10_000 })
  await page.keyboard.type('Open Lysark Preview', { delay: 10 })
  await page.waitForTimeout(600)
  await page.keyboard.press('Enter')
  // the workspace names the editor's address, so the extension asks first
  const load = page.locator('.monaco-dialog-box .monaco-button', { hasText: 'Load' })
  await load.waitFor({ timeout: 15_000 })
  await load.click()
  let frame = await panelFrame()
  check(!!frame, 'the preview started the deck')
  if (!frame) return false
  // started there: the deck's first navigation (its start) went to that slide, and none came
  // after it (the engine counts them, navSeq), so slide 1 was never shown first
  const started = await frame
    .waitForFunction(() => {
      const L = window.__lysark
      return L.engine.currentIndex >= 0 && !L.sceneManager.busy ? { slide: L.engine.currentIndex + 1, navigations: L.engine.navSeq } : null
    }, null, { timeout: 30_000 })
    .then((handle) => handle.jsonValue(), () => null)
  check(
    started?.slide === startAt + 1 && started?.navigations === 1,
    `with the cursor on line ${startLine}, in slide ${startAt + 1}, the preview opened on that slide and showed no other first: ${JSON.stringify(started)}`,
  )
  // back to the first slide by moving the cursor (the preview follows it), as the steps after this expect
  await tab('slides.md').click()
  await page.waitForTimeout(400)
  await page.keyboard.press('Control+Home')
  const followed = await frame
    .waitForFunction(() => {
      const L = window.__lysark
      return L.engine.currentIndex === 0 && !L.sceneManager.busy && !L.cameraCtl.active
    }, null, { timeout: 20_000 })
    .then(() => true, () => false)
  check(followed, 'the cursor moved to the first slide, and the preview went there')
  // following the cursor into a slide just typed (extension 0.4.2): leaves the text as it was and
  // the preview on the first slide, in a page loaded afresh
  frame = (await checkTypedSlides(page, course, frame, { check, tab })) ?? frame

  if (protocol >= 3) {
    const images = await frame.evaluate(() => Object.keys(window.__LYSARK_IMAGES__ ?? {}).sort())
    check(
      JSON.stringify(images) === JSON.stringify(['../../assets/dot.svg', 'images/two-link-arm.svg']),
      `images from the lecture folder and the course's assets/: ${JSON.stringify(images)}`,
    )
    if (models) {
      // models from both folders too, read through the extension as images are, and shown: each
      // model object of the first slide's scene (the arm's) is built with the file's meshes
      const shown = await frame
        .waitForFunction(() => {
          const L = window.__lysark
          if (L.sceneManager.busy || L.sceneManager.activeSceneId !== 'arm') return null
          const meshes = {}
          for (const [name, node] of Object.entries(L.sceneManager.active.anchors)) {
            const model = node.children.find((child) => child.name === `object:${name}:model`)
            if (!model) continue
            meshes[name] = 0
            model.traverse((part) => {
              if (part.isMesh) meshes[name] += 1
            })
          }
          return { files: Object.keys(window.__LYSARK_MODELS__ ?? {}).sort(), meshes }
        }, null, { timeout: 30_000 })
        .then((handle) => handle.jsonValue(), () => null)
      // the course's scene file has the one from assets/ too (makeCourse), and the one too large to show
      const srcs = courseModels(course).filter((src) => src !== OVERSIZED_MODEL)
      const expected = [...new Set(srcs)].sort()
      const built = Object.values(shown?.meshes ?? {})
      check(
        JSON.stringify(shown?.files) === JSON.stringify(expected) && srcs.includes(ASSETS_MODEL) && built.length === srcs.length && built.every((n) => n > 0),
        `models from the lecture folder and the course's assets/, shown in the scene: ${JSON.stringify(shown)}`,
      )
      if (textures) {
        // material: file (v2.14.0): the file's own materials, and a texture's image an <img> from a
        // data: address, which the released panel's img-src allows; never a blob: address, which
        // its connect-src doesn't (GLTFLoader's own way would fetch one, and the texture would be missing)
        const own = ownLookObjects(readFileSync(join(course, 'lectures/demo/scenes/arm.yaml'), 'utf8'))
        const looks = await frame
          .waitForFunction((names) => {
            const L = window.__lysark
            if (L.sceneManager.busy || L.sceneManager.activeSceneId !== 'arm') return null
            const out = {}
            for (const name of names) {
              out[name] = []
              L.sceneManager.active.anchors[name]?.children.find((child) => child.name === `object:${name}:model`)?.traverse((part) => {
                if (!part.isMesh) return
                const image = part.material.map?.image
                out[name].push({
                  material: part.material.name,
                  texture: part.material.map
                    ? {
                        img: image instanceof HTMLImageElement,
                        data: typeof image?.src === 'string' && image.src.startsWith('data:image/'),
                        size: image instanceof HTMLImageElement && image.complete ? [image.naturalWidth, image.naturalHeight] : null,
                      }
                    : null,
                })
              })
            }
            return Object.values(out).every((parts) => parts.length > 0 && parts.every((p) => !p.texture || p.texture.size)) ? out : null
          }, own, { timeout: 30_000 })
          .then((handle) => handle.jsonValue(), () => null)
        const textured = Object.entries(looks ?? {}).filter(([, parts]) => parts.some((p) => p.texture))
        const panelBlobs = blobs.filter((b) => b.frame === null || b.frame === frame).map((b) => b.url)
        check(
          !!looks &&
            Object.values(looks).every((parts) => parts.every((p) => p.material !== '')) &&
            textured.length > 0 &&
            textured.every(([, parts]) => parts.every((p) => !p.texture || (p.texture.img && p.texture.data && p.texture.size[0] > 0))) &&
            panelBlobs.length === 0,
          `models in their files' own look (material: file), textures loaded from data: addresses, no blob: address in the panel: ${JSON.stringify(looks)}` +
            (panelBlobs.length > 0 ? `; blob: ${JSON.stringify(panelBlobs)}` : ''),
        )
      } else lines.push("(models in their files' own look not checked: this editor has none)")

      // the model over VS Code's 32 MB: named in the banner at its line; from engine v2.14.1 with
      // its size in MB, which only extension 0.4.1's answer gives (one byte over: 32.000001 MB)
      const arm = readFileSync(join(course, 'lectures/demo/scenes/arm.yaml'), 'utf8')
      const where = `scenes/arm.yaml, line ${arm.split(/\r?\n/).findIndex((l) => l.trim() === `model: ${OVERSIZED_MODEL}`) + 1}: object '${OVERSIZED_OBJECT}'`
      const said = await frame
        .waitForFunction((object) => {
          const el = [...document.querySelectorAll('div')].find((d) => d.style.position === 'fixed' && d.style.bottom === '12px')
          return el?.textContent.includes(`object '${object}'`) ? el.textContent : null
        }, OVERSIZED_OBJECT, { timeout: 20_000 })
        .then((handle) => handle.jsonValue(), () => null)
      const named = (said ?? '').split('\n').find((l) => l.startsWith(where)) ?? said
      if (modelSize) {
        const words =
          `${where}: the model '${OVERSIZED_MODEL}' is 32.000001 MB, more than the 32 MB VS Code's editor reads per file, ` +
          "so the preview can't show it. The lecture doesn't build with it either: a model may be at most 5 MB."
        check(!!said?.includes(words), `a model of ${OVERSIZED_BYTES} bytes, more than VS Code's editor reads, named with its size: ${JSON.stringify(named)}`)
      } else {
        check(!!said?.includes(where), `a model of ${OVERSIZED_BYTES} bytes, more than VS Code's editor reads, named (this editor doesn't say its size): ${JSON.stringify(named)}`)
      }
    } else lines.push('(models not checked: this editor has none, nor a model over 32 MB)')
    await frame.evaluate(() => {
      window.__received = []
      window.addEventListener('message', (e) => window.__received.push(e.data))
    })
    // from the Explorer (Quick Open doesn't index files made after the start)
    await page.locator('.explorer-folders-view .monaco-list-row', { hasText: /^scenes$/ }).first().click()
    await page.waitForTimeout(800)
    await page.locator('.explorer-folders-view .monaco-list-row', { hasText: 'agilus.yaml' }).first().dblclick()
    await page.waitForTimeout(1500)
    await page.keyboard.press('Control+End')
    await page.keyboard.type('# touched\n')
    await page.keyboard.press('Control+S')
    await page.waitForTimeout(2500)
    const sent = await frame.evaluate(() => window.__received.filter((m) => m?.type === 'lysark:source').map((m) => Object.keys(m.files)))
    check(
      sent.some((keys) => keys.includes('slides.md') && keys.includes('scenes/agilus.yaml')),
      `saving a scene file sends the lecture's files again: ${JSON.stringify(sent)}`,
    )
  }

  const start = await editorTop()
  await saveView(frame, 'V')
  const afterV = await editorTop()
  check(changedLines(start, afterV).length === 1, `V wrote the view into slides.md: ${JSON.stringify(changedLines(start, afterV))}`)
  frame = (await panelFrame()) ?? frame

  if (protocol >= 3) {
    await saveView(frame, 'actions')
    const afterActions = await editorTop()
    check(changedLines(afterV, afterActions).length === 1, `Scene Actions… wrote the view: ${JSON.stringify(changedLines(afterV, afterActions))}`)
    frame = (await panelFrame()) ?? frame
    const before = await camera(frame)
    await editorTop() // focus slides.md
    await page.keyboard.press('Control+Z')
    await page.waitForTimeout(4000)
    frame = (await panelFrame()) ?? frame
    const after = await camera(frame)
    check(before !== after, `undoing the saved view reached the panel: ${before} → ${after}`)

    if (!namedViews) lines.push('(named views not checked: this editor has none)')
    else {
      // the demo's slides 'pid-control' and 'control-loop', one after the other, name the
      // view 'overview' and the first the pose 'reach' (lectures/demo/scenes/arm.yaml); the
      // first pendulum slide's scene has no scene file; the KUKA slide's scene file has no poses
      const overview = demoSlide('pid-control')
      const pendulum = demoSlide('pendulum-cut')
      const kuka = demoSlide('agilus-joint')
      await frame.evaluate((n) => {
        location.hash = `#${n + 1}`
      }, overview)
      const settled = await frame
        .waitForFunction((n) => {
          const L = window.__lysark
          return L.engine.currentIndex === n && !L.sceneManager.busy && !L.cameraCtl.active
        }, overview, { timeout: 20_000 })
        .then(() => true, () => false)
      check(settled, `the panel went to slide ${overview + 1}, which names a view`)
      const cameras = () =>
        frame.evaluate((n) => window.__lysark.engine.opts.slides.slice(n, n + 2).map((s) => JSON.stringify(s.effective.camera)), overview)
      const old = await cameras()
      await saveView(frame, 'V')
      frame = (await panelFrame()) ?? frame
      const now = await cameras()
      check(
        now[0] !== old[0] && now[0] === now[1],
        `V on a slide that names a view saved it in scenes/arm.yaml, and both slides that name it took it: ${now[0]}`,
      )

      // Shift+V, Save view as… a new view on the demo's first pendulum slide,
      // whose scene has no scene file: one edit to slides.md that also creates
      // scenes/pendulum.yaml; undoing it takes both back
      if (!saveAs) {
        lines.push('(Save view as… not checked: this editor has none)')
        return ok
      }
      await frame.evaluate((n) => {
        window.__received = []
        window.addEventListener('message', (e) => window.__received.push(e.data))
        location.hash = `#${n + 1}`
      }, pendulum)
      const onPendulum = await frame
        .waitForFunction((n) => {
          const L = window.__lysark
          return L.engine.currentIndex === n && !L.sceneManager.busy && !L.cameraCtl.active && L.sceneManager.activeSceneId === 'pendulum'
        }, pendulum, { timeout: 20_000 })
        .then(() => true, () => false)
      check(onPendulum, `the panel went to slide ${pendulum + 1}, whose scene has no scene file`)
      await frame.evaluate(() => {
        window.__lysark.sceneLayer.camera.position.x += 0.3
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', shiftKey: true }))
      })
      const dialogInput = await frame
        .waitForSelector('[role="dialog"] input', { timeout: 10_000 })
        .then(() => true, () => false)
      check(dialogInput, 'Shift+V opened the Save view as… dialog')
      await frame.evaluate(() => {
        const input = document.querySelector('[role="dialog"] input')
        input.value = 'checked'
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      await page.waitForTimeout(3500)
      frame = (await panelFrame()) ?? frame
      const saved = await frame.evaluate((n) => ({
        camera: JSON.stringify(window.__lysark.engine.opts.slides[n].effective.camera),
        files: (window.__received ?? []).filter((m) => m?.type === 'lysark:source').map((m) => Object.keys(m.files)),
      }), pendulum)
      // the new file in the Explorer (its scenes/ folder is open from the step above)
      const pendulumFile = () => page.locator('.explorer-folders-view .monaco-list-row', { hasText: 'pendulum.yaml' }).count()
      check(
        saved.files.some((keys) => keys.includes('scenes/pendulum.yaml')) && saved.camera !== undefined && (await pendulumFile()) > 0,
        `a new view saved by Shift+V created scenes/pendulum.yaml with slides.md, updating the panel in place; slide ${pendulum + 1} flies to it: ${saved.camera}`,
      )

      // undo it in slides.md: VS Code may ask whether to undo in both files
      await tab('slides.md').click()
      await page.waitForTimeout(400)
      await page.keyboard.press('Control+Z')
      const dialog = page.locator('.monaco-dialog-box')
      const asked = await dialog.isVisible({ timeout: 4000 }).catch(() => false)
      const question = asked ? ((await dialog.textContent()) ?? '').replace(/\s+/g, ' ').trim() : ''
      if (asked) await page.locator('.monaco-dialog-box .monaco-button').first().click()
      await page.waitForTimeout(4000)
      frame = (await panelFrame()) ?? frame
      const undoneCamera = await frame.evaluate((n) => JSON.stringify(window.__lysark.engine.opts.slides[n].effective.camera), pendulum)
      const fileLeft = await pendulumFile()
      check(
        undoneCamera !== saved.camera && fileLeft === 0,
        `undoing it in slides.md took both back: slide ${pendulum + 1}'s camera ${undoneCamera}, scenes/pendulum.yaml ${fileLeft === 0 ? 'gone' : 'still there'}` +
          (asked ? `; VS Code asked "${question.slice(0, 160)}" (first button taken)` : '; VS Code asked nothing'),
      )

      // J and P on the demo's slide 'pid-control', which names the pose 'reach'
      // (lectures/demo/scenes/arm.yaml): the slider moves the arm at once, and P
      // changes the pose in the scene file, which the panel takes in place
      if (!posePanel) {
        lines.push('(the joint sliders and P not checked: this editor has none)')
        return ok
      }
      await frame.evaluate((n) => {
        window.__received = []
        window.addEventListener('message', (e) => window.__received.push(e.data))
        location.hash = `#${n + 1}`
      }, overview)
      const onArm = await frame
        .waitForFunction((n) => {
          const L = window.__lysark
          return L.engine.currentIndex === n && !L.sceneManager.busy && L.sceneManager.activeSceneId === 'arm'
        }, overview, { timeout: 20_000 })
        .then(() => true, () => false)
      const jogged = await frame.evaluate(() => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', bubbles: true }))
        const input = document.querySelector('[aria-label="Joint sliders"] input[aria-label="joint2"]')
        if (!input) return null
        input.focus() // as a drag does; P then goes to the slider
        input.value = '0.5'
        input.dispatchEvent(new Event('input', { bubbles: true }))
        return window.__lysark.sceneManager.active.channels.joint2.x
      })
      check(onArm && jogged === 0.5, `on slide ${overview + 1}, J showed the joint sliders and joint2's moved the arm at once: ${jogged}`)
      await frame.evaluate(() => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true })))
      await page.waitForTimeout(3500)
      const posed = await frame
        .evaluate((n) => ({
          // a panel loaded afresh would have lost what this page recorded
          inPlace: Array.isArray(window.__received),
          joints: window.__lysark.engine.opts.slides.slice(n, n + 2).map((s) => s.effective.joints.joint2),
          arm: (window.__received ?? []).filter((m) => m?.type === 'lysark:source').map((m) => m.files['scenes/arm.yaml']).pop() ?? '',
        }), overview)
        .catch(() => ({ inPlace: false, joints: [], arm: '' }))
      check(
        posed.inPlace && /reach: \[0\.9, 0\.5, -1\.5\]/.test(posed.arm) && posed.joints.every((q) => q === 0.5),
        `P changed the pose 'reach' in scenes/arm.yaml, in place; slides ${overview + 1} and ${overview + 2} take joint2 ${JSON.stringify(posed.joints)}`,
      )

      // Shift+P on the demo's KUKA slide 'agilus-joint': a new pose in scenes/agilus.yaml,
      // which has no poses yet, named on the slide; one edit to both files
      if (!savePoseAs) {
        lines.push('(Save pose as… not checked: this editor has none)')
        return ok
      }
      await frame.evaluate((n) => {
        window.__received = []
        location.hash = `#${n + 1}`
      }, kuka)
      const onKuka = await frame
        .waitForFunction((n) => {
          const L = window.__lysark
          return L.engine.currentIndex === n && !L.sceneManager.busy && L.sceneManager.activeSceneId === 'agilus'
        }, kuka, { timeout: 30_000 })
        .then(() => true, () => false)
      await frame.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'P', shiftKey: true, bubbles: true })))
      const poseDialog = await frame
        .waitForSelector('[role="dialog"] input', { timeout: 10_000 })
        .then(() => true, () => false)
      check(onKuka && poseDialog, `on slide ${kuka + 1}, Shift+P opened the Save pose as… dialog`)
      await frame.evaluate(() => {
        const input = document.querySelector('[role="dialog"] input')
        input.focus()
        input.value = 'grip'
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      await page.waitForTimeout(3500)
      const gripped = await frame
        .evaluate((n) => ({
          inPlace: Array.isArray(window.__received),
          joints: JSON.stringify(window.__lysark.engine.opts.slides[n].effective.joints),
          agilus: (window.__received ?? []).filter((m) => m?.type === 'lysark:source').map((m) => m.files['scenes/agilus.yaml']).pop() ?? '',
        }), kuka)
        .catch(() => ({ inPlace: false, joints: '', agilus: '' }))
      check(
        gripped.inPlace && /\n {2}grip: \[/.test(gripped.agilus) && /"joint_6"/.test(gripped.joints),
        `Shift+P saved a new pose 'grip' in scenes/agilus.yaml, in place; slide ${kuka + 1}'s joints ${gripped.joints}`,
      )

      // M on the demo's slide 'objects': dragging the table's ring writes its
      // new at into scenes/arm.yaml, and the panel takes it in place
      if (!objectHandles) {
        lines.push('(moving objects not checked: this editor has no M)')
        return ok
      }
      const objects = demoSlide('objects')
      await frame.evaluate((n) => {
        window.__received = []
        location.hash = `#${n + 1}`
      }, objects)
      const onObjects = await frame
        .waitForFunction((n) => {
          const L = window.__lysark
          return L.engine.currentIndex === n && !L.sceneManager.busy && L.sceneManager.activeSceneId === 'arm' && !L.cameraCtl.active
        }, objects, { timeout: 30_000 })
        .then(() => true, () => false)
      await frame.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', bubbles: true })))
      const ring = await frame
        .waitForFunction(() => {
          const el = document.querySelector('.lysark-object-handle[data-object="table"]')
          if (!el || el.style.display === 'none') return null
          const r = el.getBoundingClientRect()
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }, null, { timeout: 10_000 })
        .then((handle) => handle.jsonValue(), () => null)
      check(onObjects && ring !== null, `on slide ${objects + 1}, M showed a ring on the table`)
      if (ring) {
        // as a mouse drags it (the page can't capture a pointer it made up: the window hears the moves)
        await frame.evaluate((p) => {
          const event = (type, x, y) =>
            new PointerEvent(type, { button: 0, buttons: type === 'pointerup' ? 0 : 1, pointerType: 'mouse', pointerId: 5, clientX: x, clientY: y, bubbles: true })
          document.querySelector('.lysark-object-handle[data-object="table"]').dispatchEvent(event('pointerdown', p.x, p.y))
          for (let k = 1; k <= 6; k++) window.dispatchEvent(event('pointermove', p.x - 7 * k, p.y + 2 * k))
          window.dispatchEvent(event('pointerup', p.x - 42, p.y + 12))
        }, ring)
        await page.waitForTimeout(3500)
      }
      const moved = await frame
        .evaluate(() => {
          const table = window.__lysark.sceneManager.active.anchors.table.position
          return {
            inPlace: Array.isArray(window.__received),
            node: [table.x, table.y, table.z],
            arm: (window.__received ?? []).filter((m) => m?.type === 'lysark:source').map((m) => m.files['scenes/arm.yaml']).pop() ?? '',
          }
        })
        .catch(() => ({ inPlace: false, node: [], arm: '' }))
      const written = moved.arm ? parseYaml(moved.arm).objects?.table?.at : undefined
      check(
        moved.inPlace && Array.isArray(written) && written.every((v, k) => Math.abs(v - moved.node[k]) < 1e-9) && !/at: \[0\.62, 0, -0\.69\]/.test(moved.arm),
        `dragging the table wrote at ${JSON.stringify(written)} into scenes/arm.yaml, and the panel took it in place`,
      )
    }
  } else {
    await tab('Lysark').click()
    await page.waitForTimeout(500)
    await page.locator('[aria-label="Scene Actions…"]').first().click()
    await page.waitForTimeout(800)
    const status = (await page.locator('.statusbar').textContent()) ?? ''
    check(/engine v2\.4\.0 or later/.test(status), 'Scene Actions… with an engine on messages version 2 says to update the engine')
  }
  return ok
}

async function checkExtension(editorDir) {
  const html = readFileSync(join(editorDir, 'index.html'), 'utf8')
  const protocol = editorProtocol(html)
  const lines = []
  const site = await serveEditor(editorDir, 0, { wait: deckHold.wait })
  const namedViews = knowsNamedViews(editorDir)
  const poses = knowsPoses(editorDir)
  const objects = knowsObjects(editorDir)
  const models = knowsModels(editorDir)
  const textures = knowsTextures(editorDir)
  const course = makeCourse(`http://127.0.0.1:${site.address().port}${EDITOR_PREFIX}`, namedViews, poses, objects, models, textures)
  let stopTestWeb
  let browser
  let ok = false
  try {
    const port = await freePort()
    stopTestWeb = await startTestWeb(course, port)
    browser = await launchBrowser('chromium')
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } })
    await page.goto(`http://localhost:${port}/`)
    ok = await drive(
      page,
      protocol,
      namedViews,
      knowsSaveAs(editorDir),
      knowsPosePanel(editorDir),
      knowsSavePoseAs(editorDir),
      knowsObjectHandles(editorDir),
      models,
      textures,
      knowsModelSize(editorDir),
      course,
      lines,
    )
  } catch (err) {
    lines.push(`✗ check failed: ${String(err?.message ?? err).split('\n')[0]}`)
  } finally {
    // a step that threw while the hold was armed mustn't hold the next editor's first page
    deckHold.release()
    await browser?.close()
    stopTestWeb?.()
    stopServer(site)
    rmSync(course, { recursive: true, force: true })
  }
  return { ok, protocol, lines }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2)
  if (dirs.length === 0) {
    console.error('Usage: node scripts/check-extension.mjs <editor dir> [<editor dir> …]')
    process.exit(1)
  }
  // always the current extension source
  execSync('node build.mjs', { cwd: EXTENSION, stdio: 'ignore' })
  let allOk = true
  for (const dir of dirs) {
    const started = Date.now()
    const report = await checkExtension(resolve(dir))
    console.log(`${report.ok ? '✓' : '✗'} extension with the editor in ${dir} (messages version ${report.protocol}, ${Math.round((Date.now() - started) / 1000)} s)`)
    for (const line of report.lines) console.log(`   ${line}`)
    allOk &&= report.ok
  }
  process.exit(allOk ? 0 : 1)
}
