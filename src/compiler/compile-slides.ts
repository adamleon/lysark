import MarkdownIt from 'markdown-it'
import katex from 'katex'
import { isMap, isScalar, LineCounter, parseDocument, parse as parseYaml, type Pair } from 'yaml'
import { mergeCameraSpec } from '../engine/camera-merge'
import { layoutNamed, layoutNames } from '../engine/layouts'
import { sceneJoints, sceneNames } from '../scenes/catalogue'
import type { SceneObject } from '../engine/object-types'
import { closest } from './closest'
import { extensionOf, MEDIA_ATTR, MEDIA_EXTENSIONS, mediaKindOf, mediaType, type MediaKind } from './media-types'
import type { ModelRef } from './model-types'
import { lectureObjects, readSceneFiles, type SceneFile } from './scene-files'
import { slideRanges, splitLines } from './slide-ranges'
import { allSlideKeys, BUILT_IN_KEYS, SCENE_ONLY_BUILT_INS, type SlideKey, type SlideKeyContext } from './slide-keys'
import { allWidgetCheckers, type WidgetChecker } from './widget-checkers'
import { PROFILES, type ProfileName } from '../robotics/time-scaling'
import type {
  AnchoredSpec,
  CameraTargetSpec,
  CompiledSlide,
  IdleOsc,
  SlideTargets,
  TrajectorySpec,
  WidgetSpec,
} from '../engine/slide-types'

// single source of truth for valid profile names: the engine's profile registry
const PROFILE_NAMES = Object.keys(PROFILES)
const CURVE_SERIES = ['s', 'v', 'a']

/**
 * Build-time slide compiler (spec §8): markdown + YAML frontmatter →
 * CompiledSlide[]. Runs in the Vite plugin and in tests — never in the
 * browser, so markdown-it/yaml/katex stay out of the runtime bundle.
 *
 * Authoring rules enforced here:
 * - Slides are separated by frontmatter blocks (`---` fences). `---` inside
 *   fenced code blocks is fine; use `***` for a horizontal rule in prose.
 * - `<!-- pause -->` on its own line (outside code fences) splits the body
 *   into fragments (§4.3).
 * - `$…$` / `$$…$$` are KaTeX, pre-rendered here. `$` inside code spans and
 *   fenced blocks is left alone. For a literal `$` in prose, escape as `\$`.
 * - A scene spans one contiguous slide range (§3): non-contiguous reuse of a
 *   scene id is a compile error, effective targets reset at every scene
 *   boundary (§4.3), and scene-less slides carry overlay content only.
 */

const md = new MarkdownIt({ html: true })

const FENCE = /^(?:`{3,}|~{3,})/
const PAUSE_LINE = /^<!--\s*pause\s*-->\s*$/
/** starts the next column of a slide (docs/layouts.md); text before the first one spans the slide */
const COLUMN_LINE = /^<!--\s*column\s*-->\s*$/

interface RawSlide {
  frontmatter: Record<string, unknown>
  body: string
  /** the line in slides.md (1-based) where a top-level frontmatter key is written */
  lineOf: (key: string) => number
}

/** `nested`: the keys whose own keys get their lines too (slide-keys.ts) */
function splitSlides(source: string, nested: string[]): RawSlide[] {
  // fences tolerate trailing whitespace (the classic invisible authoring error)
  // and are ignored inside code fences; slide-ranges.ts holds the rules
  const lines = splitLines(source)
  return slideRanges(source).map((r, k) => {
    const yaml = lines.slice(r.yamlStart, r.yamlEnd)
    const frontmatter = parseYaml(yaml.join('\n')) ?? {}
    if (typeof frontmatter !== 'object' || Array.isArray(frontmatter)) {
      throw new Error(`slides: frontmatter of slide ${k + 1} must be a YAML mapping`)
    }
    // where each top-level key is written, found by the YAML parser (quoted or indented keys too)
    const counter = new LineCounter()
    const doc = parseDocument(yaml.join('\n'), { lineCounter: counter })
    const keyLines = new Map<string, number>()
    if (isMap(doc.contents)) {
      for (const item of doc.contents.items as Pair[]) {
        const key = item.key as { value?: unknown; range?: [number, number, number] } | null
        if (isScalar(key) && key.range) keyLines.set(String(key.value), counter.linePos(key.range[0]).line)
        // a nested key's own keys (a trajectory's from: and to:, which may name poses): their errors point at their own lines
        if (isScalar(key) && nested.includes(String(key.value)) && isMap(item.value)) {
          for (const inner of item.value.items as Pair[]) {
            const k = inner.key as { value?: unknown; range?: [number, number, number] } | null
            if (isScalar(k) && k.range) keyLines.set(`${String(key.value)}.${String(k.value)}`, counter.linePos(k.range[0]).line)
          }
        }
      }
    }
    // a nested key not written (or not found) falls back to its top-level key's line
    const lineOf = (key: string) => r.yamlStart + (keyLines.get(key) ?? keyLines.get(key.split('.')[0]) ?? 1)
    return { frontmatter: frontmatter as Record<string, unknown>, body: lines.slice(r.bodyStart, r.bodyEnd).join('\n'), lineOf }
  })
}

/**
 * Plaintext title from the slide's first markdown heading, for the presenter
 * overview (§11). Strips emphasis/code/math markers so it is safe as text
 * content (never rendered as markup). Headings inside code fences are ignored.
 */
function extractTitle(body: string, fallback: string): string {
  let inFence = false
  for (const line of body.split('\n')) {
    if (FENCE.test(line.trimStart())) inFence = !inFence
    if (inFence) continue
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)
    if (m) {
      const text = m[1].replace(/[*_`$]/g, '').replace(/\s+/g, ' ').trim()
      if (text) return text
    }
  }
  return fallback
}

/** fragment split on <!-- pause --> lines, ignoring markers inside code fences */
function splitFragments(body: string): string[] {
  const chunks: string[][] = [[]]
  let inFence = false
  for (const line of body.split('\n')) {
    if (FENCE.test(line.trimStart())) inFence = !inFence
    if (!inFence && PAUSE_LINE.test(line)) {
      chunks.push([])
      continue
    }
    chunks[chunks.length - 1].push(line)
  }
  return chunks.map((c) => c.join('\n'))
}

/** a slide's text cut at its <!-- column --> lines: column 0 spans the slide, 1… are the columns */
interface ColumnPiece {
  column: number
  text: string
}

/**
 * The reveal steps of a slide with columns: a <!-- pause --> line starts the
 * next step, a <!-- column --> line the next column, so steps run in reading
 * order (down a column, then the next). Markers inside code fences don't
 * count. null when the slide has no column line.
 */
function splitColumns(body: string): { steps: ColumnPiece[][]; columns: number } | null {
  const steps: ColumnPiece[][] = [[{ column: 0, text: '' }]]
  let column = 0
  let inFence = false
  const lines: string[] = []
  const flush = () => {
    const step = steps[steps.length - 1]
    step[step.length - 1].text = lines.splice(0).join('\n')
  }
  for (const line of body.split('\n')) {
    if (FENCE.test(line.trimStart())) inFence = !inFence
    if (!inFence && PAUSE_LINE.test(line)) {
      flush()
      steps.push([{ column, text: '' }])
      continue
    }
    if (!inFence && COLUMN_LINE.test(line)) {
      flush()
      column++
      steps[steps.length - 1].push({ column, text: '' })
      continue
    }
    lines.push(line)
  }
  flush()
  return column === 0 ? null : { steps, columns: column }
}

/**
 * Render markdown with pre-rendered KaTeX. Code spans/fences are masked out
 * first so `$` and markdown inside them stay literal. `block: false` renders
 * inline (no wrapping `<p>`) for anchored labels (§4.2).
 */
function renderChunk(text: string, block: boolean): string {
  const code: string[] = []
  const maskCode = (s: string): string => {
    code.push(s)
    return `%%CODE_${code.length - 1}%%`
  }
  text = text.replace(/^(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?\1[ \t]*$/gm, maskCode)
  text = text.replace(/`[^`\n]+`/g, maskCode)

  const rendered: string[] = []
  const stash = (tex: string, displayMode: boolean): string => {
    rendered.push(katex.renderToString(tex, { displayMode, throwOnError: false }))
    return `%%MATH_${rendered.length - 1}%%`
  }
  text = text
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) => stash(tex, true))
    .replace(/(?<!\\)\$([^$\n]+?)\$/g, (_, tex: string) => stash(tex, false))
    .replace(/\\\$/g, '$')
  // restore code before markdown render so it renders as normal code
  text = text.replace(/%%CODE_(\d+)%%/g, (_, n: string) => code[Number(n)])
  const html = block ? md.render(text) : md.renderInline(text)
  return html.replace(/%%MATH_(\d+)%%/g, (_, n: string) => rendered[Number(n)])
}

// ---------------------------------------------------------------------------
// Frontmatter validation — the schema is the contract (spec §8), so values
// that pass YAML but break the schema fail loudly at build time.
// ---------------------------------------------------------------------------

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

function isVec3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length === 3 && v.every(isFiniteNumber)
}

function isVec2(v: unknown): v is [number, number] {
  return Array.isArray(v) && v.length === 2 && v.every(isFiniteNumber)
}

function isMapping(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function validateJoints(raw: unknown, slideNo: number): Record<string, number> {
  if (raw === undefined) return {}
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} 'joints' must be a mapping of joint → number`)
  }
  for (const [name, value] of Object.entries(raw)) {
    if (!isFiniteNumber(value)) {
      throw new Error(`slides: slide ${slideNo} joint '${name}' must be a finite number, got ${JSON.stringify(value)}`)
    }
  }
  return raw as Record<string, number>
}

function validateCamera(raw: unknown, slideNo: number): CameraTargetSpec | undefined {
  if (raw === undefined) return undefined
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} 'camera' must be a mapping`)
  }
  const cam = raw
  for (const key of Object.keys(cam)) {
    if (!['lookAt', 'offset', 'distance', 'spring'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} camera has unknown key '${key}'`)
    }
  }
  if (cam.lookAt !== undefined && typeof cam.lookAt !== 'string' && !isVec3(cam.lookAt)) {
    throw new Error(`slides: slide ${slideNo} camera.lookAt must be an anchor name or [x, y, z]`)
  }
  if (cam.offset !== undefined && !isVec3(cam.offset)) {
    throw new Error(`slides: slide ${slideNo} camera.offset must be [x, y, z] finite numbers`)
  }
  if (cam.distance !== undefined && (!isFiniteNumber(cam.distance) || cam.distance <= 0)) {
    throw new Error(`slides: slide ${slideNo} camera.distance must be a positive number`)
  }
  if (cam.offset !== undefined && cam.distance !== undefined) {
    throw new Error(`slides: slide ${slideNo} camera declares both offset and distance — they are alternative framings, pick one`)
  }
  if (cam.spring !== undefined) {
    if (!isMapping(cam.spring)) {
      throw new Error(`slides: slide ${slideNo} camera.spring must be a mapping`)
    }
    for (const [key, value] of Object.entries(cam.spring)) {
      if (!['omega', 'zeta'].includes(key) || !isFiniteNumber(value) || value <= 0) {
        throw new Error(`slides: slide ${slideNo} camera.spring.${key} must be a positive number`)
      }
    }
  }
  return cam as CameraTargetSpec
}

/**
 * What a slide's name stands for: a camera view, or a pose, from the lecture's
 * scene file for the slide's scene; or an error that says what to do.
 */
function named<T>(
  kind: 'view' | 'pose',
  name: string,
  sceneName: string,
  file: SceneFile | undefined,
  scenes: Map<string, SceneFile>,
  slideNo: number,
  line: number,
): T {
  const where = `slides.md, line ${line}: slide ${slideNo}`
  const what = kind === 'view' ? `the camera view '${name}'` : `the pose '${name}'`
  if (!file && !sceneNames().includes(sceneName)) {
    // not a scene at all: most likely a typo in `scene:`
    const names = [...new Set<string>([...scenes.keys(), ...sceneNames()])]
    const guess = closest(sceneName, names)
    throw new Error(
      `${where} names ${what} in scene '${sceneName}', which is neither one of the lecture's scene files ` +
        `nor an engine scene. ` +
        (guess ? `Did you mean '${guess}'? ` : '') +
        `Scenes: ${names.join(', ')}.`,
    )
  }
  if (!file) {
    const others = [...scenes.values()].map((f) => `${f.path} (scene: ${f.name})`)
    const joints = sceneJoints(sceneName)
    const example =
      kind === 'view'
        ? `views:\n  ${name}:\n    lookAt: [0, 0.5, 0]\n    offset: [1.5, 1, 1.5]`
        : `poses:\n  ${name}: [${joints.map(() => '0').join(', ')}]   # ${joints.map((j) => j.name).join(', ')}`
    throw new Error(
      `${where} names ${what}, but the lecture has no scenes/${sceneName}.yaml to find it in. ` +
        `Create scenes/${sceneName}.yaml in the lecture folder with:\nbase: ${sceneName}\n${example}` +
        (others.length > 0 ? `\n(The lecture's scene files: ${others.join(', ')}.)` : ''),
    )
  }
  const map: Map<string, unknown> = kind === 'view' ? file.views : file.poses
  const found = map.get(name) as { camera?: unknown; joints?: unknown } | undefined
  if (!found) {
    const names = [...map.keys()]
    const guess = closest(name, names)
    const list = kind === 'view' ? 'views' : 'poses'
    throw new Error(
      `${where} names ${what}, which ${file.path} doesn't have. ` +
        (guess ? `Did you mean '${guess}'? ` : '') +
        (names.length > 0 ? `Its ${list}: ${names.join(', ')}.` : `It has no ${list} yet; add them under '${list}:'.`),
    )
  }
  return (kind === 'view' ? found.camera : found.joints) as T
}

const PLOT_FIELDS = ['measured', 'setpoint', 'error']

/** each widget by its type's checker (widget-checkers.ts) */
function validateWidgets(raw: unknown, slideNo: number, checkers: WidgetChecker[]): WidgetSpec[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`slides: slide ${slideNo} 'widgets' must be a list`)
  return (raw as unknown[]).map((entry) => {
    if (!isMapping(entry)) {
      throw new Error(`slides: slide ${slideNo} each widget must be a mapping`)
    }
    const checker = checkers.find((c) => c.type === entry.type)
    if (!checker) {
      throw new Error(
        `slides: unknown widget type '${String(entry.type)}' on slide ${slideNo} (supports: ${checkers.map((c) => c.type).join(', ')})`,
      )
    }
    return checker.check(entry, slideNo)
  })
}

/** slider and plot show a channel: either without one is an error */
function needsBind(w: Record<string, unknown>, slideNo: number): void {
  if (typeof w.bind !== 'string' || w.bind.length === 0) {
    throw new Error(`slides: widget on slide ${slideNo} is missing 'bind'`)
  }
}

/**
 * The engine's widget checkers (widget-checkers.ts), in the order the unknown
 * type's error lists them; the trajectory's six until robotics' compile half
 * takes them
 */
const ENGINE_WIDGETS: WidgetChecker[] = [
  { type: 'slider', check: (w, slideNo) => (needsBind(w, slideNo), validateSlider(w, slideNo)) },
  { type: 'plot', check: (w, slideNo) => (needsBind(w, slideNo), validatePlot(w, slideNo)) },
  { type: 'curve', check: validateCurve },
  { type: 'path', check: validatePath },
  { type: 'toggle', check: validateToggle },
  { type: 'transport', check: validateTransport },
  { type: 'compare', check: validateCompare },
  { type: 'jointgraph', check: validateJointGraph },
]

function validatePath(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} path widget has unknown key '${key}'`)
    }
  }
  return { type: 'path', ...(w.label !== undefined ? { label: w.label as string } : {}) }
}

function validateToggle(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'labels', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} toggle widget has unknown key '${key}'`)
    }
  }
  if (
    !Array.isArray(w.labels) ||
    w.labels.length !== 2 ||
    !w.labels.every((l) => typeof l === 'string' && l.length > 0)
  ) {
    throw new Error(`slides: slide ${slideNo} toggle 'labels' must be a list of exactly two names`)
  }
  return {
    type: 'toggle',
    labels: w.labels as [string, string],
    ...(w.label !== undefined ? { label: w.label as string } : {}),
  }
}

function validateTransport(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} transport widget has unknown key '${key}'`)
    }
  }
  return { type: 'transport', ...(w.label !== undefined ? { label: w.label as string } : {}) }
}

function validateJointGraph(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} jointgraph widget has unknown key '${key}'`)
    }
  }
  return { type: 'jointgraph', ...(w.label !== undefined ? { label: w.label as string } : {}) }
}

function validateCompare(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'profiles', 'labels', 'quantities', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} compare widget has unknown key '${key}'`)
    }
  }
  if (
    !Array.isArray(w.profiles) ||
    w.profiles.length !== 2 ||
    !w.profiles.every((p) => typeof p === 'string' && PROFILE_NAMES.includes(p))
  ) {
    throw new Error(`slides: slide ${slideNo} compare 'profiles' must be two of ${PROFILE_NAMES.join(', ')}`)
  }
  if (
    !Array.isArray(w.labels) ||
    w.labels.length !== 2 ||
    !w.labels.every((l) => typeof l === 'string' && l.length > 0)
  ) {
    throw new Error(`slides: slide ${slideNo} compare 'labels' must be two names`)
  }
  let quantities = ['s', 'v', 'a']
  if (w.quantities !== undefined) {
    if (!Array.isArray(w.quantities) || w.quantities.length === 0 || !w.quantities.every((q) => CURVE_SERIES.includes(q as string))) {
      throw new Error(`slides: slide ${slideNo} compare 'quantities' must be a non-empty list of ${CURVE_SERIES.join(', ')}`)
    }
    quantities = w.quantities as string[]
  }
  return {
    type: 'compare',
    profiles: w.profiles as [ProfileName, ProfileName],
    labels: w.labels as [string, string],
    quantities: quantities as ('s' | 'v' | 'a')[],
    ...(w.label !== undefined ? { label: w.label as string } : {}),
  }
}

function validateCurve(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'profile', 'show', 'label'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} curve widget has unknown key '${key}'`)
    }
  }
  if (typeof w.profile !== 'string' || !PROFILE_NAMES.includes(w.profile)) {
    throw new Error(`slides: slide ${slideNo} curve profile must be one of ${PROFILE_NAMES.join(', ')}`)
  }
  let show = ['s', 'v', 'a']
  if (w.show !== undefined) {
    if (!Array.isArray(w.show) || w.show.length === 0 || !w.show.every((s) => CURVE_SERIES.includes(s as string))) {
      throw new Error(`slides: slide ${slideNo} curve 'show' must be a non-empty list of ${CURVE_SERIES.join(', ')}`)
    }
    show = w.show as string[]
  }
  return {
    type: 'curve',
    profile: w.profile as ProfileName,
    show: show as ('s' | 'v' | 'a')[],
    ...(w.label !== undefined ? { label: w.label as string } : {}),
  }
}

function validateSlider(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'bind', 'label', 'range', 'pid'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} slider widget has unknown key '${key}'`)
    }
  }
  if (w.range !== undefined && !isVec2(w.range)) {
    throw new Error(`slides: slide ${slideNo} widget range must be [min, max]`)
  }
  if (w.pid !== undefined) {
    if (!isMapping(w.pid)) throw new Error(`slides: slide ${slideNo} widget pid must be a mapping`)
    for (const [key, value] of Object.entries(w.pid)) {
      if (!['kp', 'ki', 'kd'].includes(key) || !isFiniteNumber(value) || value < 0) {
        throw new Error(`slides: slide ${slideNo} widget pid.${key} must be a non-negative number`)
      }
    }
  }
  return w as unknown as WidgetSpec
}

function validatePlot(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!['type', 'bind', 'label', 'range', 'window'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} plot widget has unknown key '${key}'`)
    }
  }
  const dot = (w.bind as string).indexOf('.')
  if (dot !== -1) {
    const field = (w.bind as string).slice(dot + 1)
    if (!PLOT_FIELDS.includes(field)) {
      throw new Error(`slides: slide ${slideNo} plot bind field '.${field}' must be one of ${PLOT_FIELDS.join(', ')}`)
    }
  }
  if (w.range !== undefined && !isVec2(w.range)) {
    throw new Error(`slides: slide ${slideNo} plot range must be [min, max]`)
  }
  if (w.window !== undefined && (!isFiniteNumber(w.window) || w.window <= 0)) {
    throw new Error(`slides: slide ${slideNo} plot window must be a positive number of seconds`)
  }
  return {
    type: 'plot',
    bind: w.bind as string,
    ...(w.label !== undefined ? { label: w.label as string } : {}),
    ...(w.range !== undefined ? { range: w.range as [number, number] } : {}),
    window: (w.window as number | undefined) ?? 6,
  }
}

function validateAnchored(raw: unknown, slideNo: number): AnchoredSpec[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw)) throw new Error(`slides: slide ${slideNo} 'anchored' must be a list`)
  return (raw as unknown[]).map((entry): AnchoredSpec => {
    if (!isMapping(entry)) {
      throw new Error(`slides: slide ${slideNo} each anchored element must be a mapping`)
    }
    for (const key of Object.keys(entry)) {
      if (!['anchor', 'offset', 'content', 'vector'].includes(key)) {
        throw new Error(`slides: slide ${slideNo} anchored element has unknown key '${key}'`)
      }
    }
    if (typeof entry.anchor !== 'string' || entry.anchor.length === 0) {
      throw new Error(`slides: slide ${slideNo} anchored element needs an 'anchor' node name`)
    }
    let offset: [number, number] = [0, 0]
    if (entry.offset !== undefined) {
      if (!isVec2(entry.offset)) {
        throw new Error(`slides: slide ${slideNo} anchored offset must be [dx, dy] pixels`)
      }
      offset = entry.offset
    }
    if ((entry.content !== undefined) === (entry.vector !== undefined)) {
      throw new Error(
        `slides: slide ${slideNo} anchored element '${entry.anchor}' must declare exactly one of 'content' or 'vector'`,
      )
    }
    if (entry.content !== undefined) {
      if (typeof entry.content !== 'string' || entry.content.length === 0) {
        throw new Error(`slides: slide ${slideNo} anchored element '${entry.anchor}' needs 'content'`)
      }
      return { kind: 'label', anchor: entry.anchor, offset, html: renderChunk(entry.content, false) }
    }
    return { ...validateAnchoredVector(entry.vector, entry.anchor, slideNo), anchor: entry.anchor, offset }
  })
}

function validateAnchoredVector(
  raw: unknown,
  anchor: string,
  slideNo: number,
): { kind: 'vector'; symbolHtml: string; channels: string[]; digits: number } {
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} anchored '${anchor}' vector must be a mapping`)
  }
  for (const key of Object.keys(raw)) {
    if (!['symbol', 'joints', 'digits'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} anchored '${anchor}' vector has unknown key '${key}'`)
    }
  }
  const symbol = raw.symbol === undefined ? 'q' : raw.symbol
  if (typeof symbol !== 'string' || symbol.length === 0) {
    throw new Error(`slides: slide ${slideNo} anchored '${anchor}' vector symbol must be a non-empty string`)
  }
  if (
    !Array.isArray(raw.joints) ||
    raw.joints.length === 0 ||
    !raw.joints.every((j) => typeof j === 'string' && j.length > 0)
  ) {
    throw new Error(`slides: slide ${slideNo} anchored '${anchor}' vector needs a non-empty 'joints' list of channel names`)
  }
  let digits = 2
  if (raw.digits !== undefined) {
    if (!isFiniteNumber(raw.digits) || raw.digits < 0 || !Number.isInteger(raw.digits)) {
      throw new Error(`slides: slide ${slideNo} anchored '${anchor}' vector digits must be a non-negative integer`)
    }
    digits = raw.digits
  }
  // `$symbol =$` gives the leading term the same KaTeX typography as body math
  return { kind: 'vector', symbolHtml: renderChunk(`$${symbol} =$`, false), channels: raw.joints as string[], digits }
}

function validateIdle(raw: unknown, slideNo: number): Record<string, IdleOsc> | undefined {
  if (raw === undefined) return undefined
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} 'idle' must be a mapping of channel → { amp, freq }`)
  }
  const out: Record<string, IdleOsc> = {}
  for (const [name, spec] of Object.entries(raw)) {
    if (!isMapping(spec)) {
      throw new Error(`slides: slide ${slideNo} idle channel '${name}' must be a mapping`)
    }
    for (const key of Object.keys(spec)) {
      if (!['amp', 'freq', 'phase', 'center'].includes(key)) {
        throw new Error(`slides: slide ${slideNo} idle channel '${name}' has unknown key '${key}'`)
      }
    }
    if (!isFiniteNumber(spec.amp) || spec.amp < 0) {
      throw new Error(`slides: slide ${slideNo} idle '${name}' amp must be a non-negative number`)
    }
    if (!isFiniteNumber(spec.freq) || spec.freq <= 0) {
      throw new Error(`slides: slide ${slideNo} idle '${name}' freq must be a positive number`)
    }
    if (spec.phase !== undefined && !isFiniteNumber(spec.phase)) {
      throw new Error(`slides: slide ${slideNo} idle '${name}' phase must be a number`)
    }
    if (spec.center !== undefined && !isFiniteNumber(spec.center)) {
      throw new Error(`slides: slide ${slideNo} idle '${name}' center must be a number`)
    }
    out[name] = {
      amp: spec.amp,
      freq: spec.freq,
      phase: (spec.phase as number | undefined) ?? 0,
      ...(spec.center !== undefined ? { center: spec.center as number } : {}),
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function validatePose(raw: unknown, slideNo: number, which: string): Record<string, number> {
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} trajectory '${which}' must be a mapping of joint → number`)
  }
  const keys = Object.keys(raw)
  if (keys.length === 0) {
    throw new Error(`slides: slide ${slideNo} trajectory '${which}' needs at least one joint`)
  }
  for (const [name, value] of Object.entries(raw)) {
    if (!isFiniteNumber(value)) {
      throw new Error(`slides: slide ${slideNo} trajectory ${which}.${name} must be a finite number`)
    }
  }
  return raw as Record<string, number>
}

function validateTrajectory(raw: unknown, slideNo: number): TrajectorySpec | undefined {
  if (raw === undefined) return undefined
  if (!isMapping(raw)) {
    throw new Error(`slides: slide ${slideNo} 'trajectory' must be a mapping`)
  }
  for (const key of Object.keys(raw)) {
    if (!['from', 'to', 'control', 'profile', 'compare', 'space', 'trace', 'duration', 'dwell'].includes(key)) {
      throw new Error(`slides: slide ${slideNo} trajectory has unknown key '${key}'`)
    }
  }
  const from = validatePose(raw.from, slideNo, 'from')
  const to = validatePose(raw.to, slideNo, 'to')
  // every q₀ joint must have a q_f value and vice versa — a partial pose is a typo
  // (own keys: 'constructor' in { j1: 1 } is true through Object.prototype)
  for (const name of Object.keys(from)) {
    if (!Object.hasOwn(to, name)) throw new Error(`slides: slide ${slideNo} trajectory joint '${name}' is in 'from' but not 'to'`)
  }
  for (const name of Object.keys(to)) {
    if (!Object.hasOwn(from, name)) throw new Error(`slides: slide ${slideNo} trajectory joint '${name}' is in 'to' but not 'from'`)
  }

  const control = raw.control === undefined ? 'auto' : raw.control
  if (control !== 'auto' && control !== 'slider' && control !== 'time') {
    throw new Error(`slides: slide ${slideNo} trajectory control must be 'auto', 'slider' or 'time'`)
  }

  // profile/duration matter when time drives s (auto/time); defaulted for slider
  let profile = 'cubic'
  if (raw.profile !== undefined) {
    if (typeof raw.profile !== 'string' || !PROFILE_NAMES.includes(raw.profile)) {
      throw new Error(`slides: slide ${slideNo} trajectory profile must be one of ${PROFILE_NAMES.join(', ')}`)
    }
    profile = raw.profile
  } else if (control !== 'slider') {
    throw new Error(`slides: slide ${slideNo} ${control} trajectory needs a 'profile'`)
  }

  let duration = 1
  if (raw.duration !== undefined) {
    if (!isFiniteNumber(raw.duration) || raw.duration <= 0) {
      throw new Error(`slides: slide ${slideNo} trajectory 'duration' must be a positive number of seconds`)
    }
    duration = raw.duration
  } else if (control !== 'slider') {
    throw new Error(`slides: slide ${slideNo} ${control} trajectory needs a 'duration'`)
  }

  let dwell = 0.5
  if (raw.dwell !== undefined) {
    if (!isFiniteNumber(raw.dwell) || raw.dwell < 0) {
      throw new Error(`slides: slide ${slideNo} trajectory 'dwell' must be a non-negative number`)
    }
    dwell = raw.dwell
  }

  let compare: string | undefined
  if (raw.compare !== undefined) {
    if (typeof raw.compare !== 'string' || !PROFILE_NAMES.includes(raw.compare)) {
      throw new Error(`slides: slide ${slideNo} trajectory compare must be one of ${PROFILE_NAMES.join(', ')}`)
    }
    compare = raw.compare
  }

  const space = raw.space === undefined ? 'joint' : raw.space
  if (space !== 'joint' && space !== 'task') {
    throw new Error(`slides: slide ${slideNo} trajectory space must be 'joint' or 'task'`)
  }

  let trace: ('joint' | 'task')[] = []
  if (raw.trace !== undefined) {
    if (!Array.isArray(raw.trace) || !raw.trace.every((t) => t === 'joint' || t === 'task')) {
      throw new Error(`slides: slide ${slideNo} trajectory trace must be a list of 'joint' and/or 'task'`)
    }
    trace = raw.trace as ('joint' | 'task')[]
  }

  return {
    from,
    to,
    control,
    space,
    trace,
    profile: profile as ProfileName,
    ...(compare ? { compare: compare as ProfileName } : {}),
    duration,
    dwell,
  }
}

/** `trajectory:`: its `from:` and `to:` may name poses of the scene, as the joints they set */
function parseTrajectory(raw: unknown, { slideNo, lineOf, pose }: SlideKeyContext): TrajectorySpec | undefined {
  if (isMapping(raw)) {
    raw = { ...raw }
    const poseNames: Partial<Record<'from' | 'to', string>> = {}
    for (const end of ['from', 'to'] as const) {
      const value = (raw as Record<string, unknown>)[end]
      if (typeof value === 'string') {
        poseNames[end] = value
        ;(raw as Record<string, unknown>)[end] = { ...pose(value, lineOf(`trajectory.${end}`)) }
      }
    }
    // both ends must set the same joints; with a pose at either end, say which joints each sets
    const { from, to } = raw as Record<string, unknown>
    if ((poseNames.from !== undefined || poseNames.to !== undefined) && isMapping(from) && isMapping(to)) {
      const fromJoints = Object.keys(from)
      const toJoints = Object.keys(to)
      if (fromJoints.length !== toJoints.length || fromJoints.some((joint) => !Object.hasOwn(to, joint))) {
        const sets = (end: 'from' | 'to', joints: string[]) =>
          `'${end}'${poseNames[end] !== undefined ? ` (the pose '${poseNames[end]}')` : ''} sets ${joints.join(', ')}`
        throw new Error(
          `slides.md, line ${lineOf('trajectory')}: slide ${slideNo} trajectory ${sets('from', fromJoints)}, ` +
            `but ${sets('to', toJoints)}. Both ends must set the same joints: two list poses always do.`,
        )
      }
    }
  }
  return validateTrajectory(raw, slideNo)
}

/**
 * The engine's slide keys after the built-in ones (slide-keys.ts), in the
 * order they are read and carried: `idle:` sweeps channels around the slide's
 * pose; `trajectory:` plays a path between two poses
 */
const ENGINE_KEYS: SlideKey[] = [
  { name: 'idle', sceneOnly: true, parse: (raw, { slideNo }) => validateIdle(raw, slideNo) },
  { name: 'trajectory', sceneOnly: true, nested: true, parse: parseTrajectory },
]

// ---------------------------------------------------------------------------
// Images (lysark-v2.md step 2). The compiler never reads files (design rule in
// lysark-v2.md §5): it swaps each <img src> for a placeholder and reports the
// sources, and the caller reads the files and fills the placeholders in.

// the build and the panel take a lecture's models from here, as they take its images
export type { ModelRef } from './model-types'

/** an image a lecture uses, as written in its slides.md */
export interface ImageRef {
  /** the src as written (HTML entities decoded); relative to slides.md */
  src: string
  /** id of the first slide that uses it, for error messages */
  slide: string
}

/** a video or audio file a lecture uses (docs/media.md), as written in its slides.md */
export interface MediaRef {
  /** the src as written (HTML entities decoded); relative to slides.md */
  src: string
  kind: MediaKind
  /** id of the first slide that uses it, for error messages */
  slide: string
}

export interface CompiledLecture {
  slides: CompiledSlide[]
  /** images[n] fills every `${IMAGE_TOKEN}n` in the slides' HTML */
  images: ImageRef[]
  /**
   * media[n] is the file of every `<video>` or `<audio>` with
   * `${MEDIA_ATTR}="n"` in the slides' HTML, in place of its src; the build
   * stores the file in the lecture file, and the page gives it back (docs/media.md)
   */
  media: MediaRef[]
  /** the scene files' objects, by the base scene they are in (docs/scene-files.md) */
  objects: Record<string, SceneObject[]>
  /**
   * the model files the lecture shows, one for each model object, for the
   * caller to read and check: only those of scenes some slide runs, so a model
   * in a scene no slide uses is never read (docs/scene-files.md, "Models")
   */
  models: ModelRef[]
}

export const IMAGE_TOKEN = 'lysark-image:'
// the attribute a <video> or <audio> has in place of its src (src/compiler/media-types.ts)
export { MEDIA_ATTR }

// a whole <img> tag; a '>' inside a quoted attribute value doesn't end it
const IMG_TAG = /<img\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi
// a whole <video> or <audio> opening tag, the same way
const MEDIA_OPEN = /<(video|audio)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi
// one attribute in a tag: its name, and a value quoted either way or unquoted
const IMG_ATTR = /(\s)([^\s"'>/=]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s"'=<>`]+))?/g
// what a slide can't have: a <source> or <track> (a video's file goes in its src),
// and players of other pages or plug-ins
const MEDIA_TAG = /<(source|track|iframe|embed|object)\b/i
// other ways to reference a file, which the build can't inline: an SVG <image>, or a
// CSS url() that isn't inline data or an in-document #id (SVG markers and gradients)
const OTHER_IMAGE = /<image\b|<[^>]*\burl\((?!\s*['"]?\s*(?:data:|#))/i

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|lt|gt|apos);/gi, (whole, e: string) => {
    const lower = e.toLowerCase()
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16))
    if (lower.startsWith('#')) return String.fromCodePoint(Number(lower.slice(1)))
    return ({ amp: '&', quot: '"', lt: '<', gt: '>', apos: "'" } as Record<string, string>)[lower] ?? whole
  })
}

/** text for a quoted attribute value */
const escapeAttr = (s: string): string => s.replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`)

/** an attribute's value as written, without its quotes and with HTML entities decoded */
const attrValue = (value: string): string => decodeEntities(/^["']/.test(value) ? value.slice(1, -1) : value)

/** the files a lecture's media files are refused for, with what to do instead */
function mediaProblem(src: string, kind: MediaKind): string | undefined {
  // a web address; a Windows path (C:/…) is refused by the build, as an absolute path
  if ((/^[a-z][a-z0-9+.-]*:/i.test(src) && !/^[a-z]:(?:[\\/]|%5c)/i.test(src)) || src.startsWith('//')) {
    return kind === 'video'
      ? `the video '${src}' is a web address, which the downloaded lecture file can't play. Save the video into the lecture ` +
          `folder (for example videos/), or link to it with a thumbnail, as for a YouTube video (docs/links.md)`
      : `the audio '${src}' is a web address, which the downloaded lecture file can't play. Save it into the lecture folder (for example audio/)`
  }
  if (mediaType(src, kind)) return undefined
  if (extensionOf(src) === '.mp3') {
    return `'${src}' is an MP3, which isn't supported yet (it is to be tried in Firefox ESR first). Save it as .m4a or .webm`
  }
  const what = kind === 'video' ? ['a video file', 'a video is'] : ['an audio file', 'audio is']
  return `'${src}' isn't ${what[0]} the lecture can build in: ${what[1]} one of ${MEDIA_EXTENSIONS[kind].join(', ')}`
}

/** swap image and media sources for placeholders in one slide's HTML, collecting them */
function collectFiles(
  slide: CompiledSlide,
  slideNo: number,
  images: ImageRef[],
  index: Map<string, number>,
  media: MediaRef[],
  mediaIndex: Map<string, number>,
): void {
  const where = `slides: slide ${slideNo} ('${slide.id}')`
  /** the number of a media file, collected once by its src */
  const mediaNumber = (src: string, kind: MediaKind): number => {
    const problem = mediaProblem(src, kind)
    if (problem) throw new Error(`${where}: ${problem}`)
    let n = mediaIndex.get(src)
    if (n === undefined) {
      n = media.length
      media.push({ src, kind, slide: slide.id })
      mediaIndex.set(src, n)
    }
    return n
  }
  const rewrite = (html: string): string => {
    // comments never render: don't refuse or inline what's commented out. Code
    // blocks are safe here, since markdown-it has already escaped their `<!--`.
    html = html.replace(/<!--[\s\S]*?-->/g, '')
    const refused = MEDIA_TAG.exec(html)
    if (refused) {
      const tag = refused[1].toLowerCase()
      throw new Error(
        tag === 'source' || tag === 'track'
          ? `${where}: <${tag}> isn't supported: give the <video> or <audio> its one file in src, such as <video src="videos/x.mp4" controls></video>`
          : `${where}: <${tag}> can't be built into the lecture file; images, video and audio can (docs/media.md)`,
      )
    }
    if (OTHER_IMAGE.test(html)) {
      throw new Error(
        `${where}: only <img> and Markdown images are built into the lecture file; an SVG <image> or a CSS url() image would be missing offline`,
      )
    }
    // a <video> or <audio> as HTML: its src is the file, and a video's poster an image
    html = html.replace(MEDIA_OPEN, (tag, name: string) => {
      const kind = name.toLowerCase() as MediaKind
      // HTML has no self-closed <video />: it stays open, and what follows it
      // in the slide would be inside it, never shown
      if (/\/\s*>$/.test(tag)) {
        throw new Error(
          `${where}: write <${kind} src="…" controls></${kind}>, not <${kind} … />: a <${kind}> needs its end tag, or what follows it on the slide isn't shown`,
        )
      }
      let found = false
      const out = tag.replace(IMG_ATTR, (whole, space: string, attrName: string, eq?: string, value?: string) => {
        const attr = attrName.toLowerCase()
        if (attr === 'src' && value !== undefined) {
          found = true
          return `${space}${MEDIA_ATTR}="${mediaNumber(attrValue(value), kind)}"`
        }
        if (attr === 'poster' && value !== undefined && kind === 'video') {
          const src = attrValue(value)
          if (/^data:/i.test(src)) return whole
          let n = index.get(src)
          if (n === undefined) {
            n = images.length
            images.push({ src, slide: slide.id })
            index.set(src, n)
          }
          return `${space}${attrName}${eq}"${IMAGE_TOKEN}${n}"`
        }
        return whole
      })
      if (!found) {
        throw new Error(`${where}: a <${kind}> needs its file in src, such as <${kind} src="${kind === 'video' ? 'videos/x.mp4' : 'audio/x.m4a'}" controls></${kind}>`)
      }
      return out
    })
    // then a Markdown image of a video or audio file is that video or audio, with controls
    html = html.replace(IMG_TAG, (tag) => {
      const attrs = new Map([...tag.matchAll(IMG_ATTR)].map((m) => [m[2].toLowerCase(), m[4] === undefined ? '' : attrValue(m[4])]))
      const src = attrs.get('src')
      // an .mp3 or a .mov too, so its message is about video or audio rather than image types
      const kind = src === undefined || /^data:/i.test(src) ? undefined : mediaKindOf(src)
      if (!kind || src === undefined) return tag
      const label = attrs.get('alt') || attrs.get('title')
      const n = mediaNumber(src, kind)
      return `<${kind} ${MEDIA_ATTR}="${n}" controls${label ? ` aria-label="${escapeAttr(label)}"` : ''}></${kind}>`
    })
    return html.replace(IMG_TAG, (tag) =>
      tag.replace(IMG_ATTR, (whole, space: string, name: string, eq?: string, value?: string) => {
        const attr = name.toLowerCase()
        if (attr === 'srcset') {
          throw new Error(`${where}: an image uses srcset, which isn't supported; give it a single src`)
        }
        if (attr !== 'src' || value === undefined) return whole
        const src = decodeEntities(/^["']/.test(value) ? value.slice(1, -1) : value)
        if (/^data:/i.test(src)) return whole // already inline
        let n = index.get(src)
        if (n === undefined) {
          n = images.length
          images.push({ src, slide: slide.id })
          index.set(src, n)
        }
        return `${space}${name}${eq}"${IMAGE_TOKEN}${n}"`
      }),
    )
  }
  slide.fragments = slide.fragments.map(rewrite)
  for (const a of slide.anchored) {
    // a label in the scene can't be clicked or play anything: video and audio
    // go in the slide's text (docs/media.md)
    const before = media.length
    const html = rewrite(a.kind === 'label' ? a.html : a.symbolHtml)
    if (media.length > before || html.includes(`${MEDIA_ATTR}=`)) {
      throw new Error(`${where}: the anchored label at '${a.anchor}' has video or audio, which a label in the scene can't play; put it in the slide's text`)
    }
    if (a.kind === 'label') a.html = html
    else a.symbolHtml = html
  }
}

/** the slides alone; image placeholders stay in place (tests, scene lookup) */
export function compileSlides(source: string, sceneFiles: Record<string, string> = {}): CompiledSlide[] {
  return compileLecture(source, sceneFiles).slides
}

/**
 * Compile a lecture. `sceneFiles`: the text of the lecture's scene files, by
 * path (`scenes/agilus.yaml`; other paths are ignored). The compiler never
 * reads files: the caller passes them in (docs/scene-files.md).
 */
export function compileLecture(source: string, sceneFiles: Record<string, string> = {}): CompiledLecture {
  const scenes = readSceneFiles(sceneFiles)
  // the keys after the built-in ones, and every key a slide may have; any other is a typo the build reports (decision 8)
  const keys = allSlideKeys(ENGINE_KEYS)
  const widgetCheckers = allWidgetCheckers(ENGINE_WIDGETS)
  const keyNames = [...BUILT_IN_KEYS, ...keys.map((key) => key.name)]
  const sceneOnly = [...SCENE_ONLY_BUILT_INS, ...keys.filter((key) => key.sceneOnly).map((key) => key.name)]
  const raw = splitSlides(
    source,
    keys.filter((key) => key.nested).map((key) => key.name),
  )
  const out: CompiledSlide[] = []
  const images: ImageRef[] = []
  const imageIndex = new Map<string, number>()
  const media: MediaRef[] = []
  const mediaIndex = new Map<string, number>()
  // A scene may span more than one run as long as only scene-less slides sit
  // between the runs — the runtime suspends the scene on the way out and restores
  // its serialized state on re-entry (§4.1). What stays forbidden is interleaving
  // two DIFFERENT scenes: once another scene has run, the previous one is "sealed"
  // and may not reappear (§3), since that would demand two scenes' state be juggled
  // across the gap rather than one scene's suspend/restore.
  const sealedScenes = new Set<string>()
  /** for the error: the last slide of each real scene, and the slide (and scene, as written) that moved on from it */
  const lastSlideOf = new Map<string, number>()
  const movedOnAt = new Map<string, { slide: number; scene: string }>()
  /** each id, and the slide that has it */
  const idSlides = new Map<string, { slide: number; written: boolean; line: number }>()
  let lastRealScene: string | undefined
  let currentScene: string | undefined
  let inDeck = false
  let joints: Record<string, number> = {}
  let camera: CameraTargetSpec | undefined

  raw.forEach(({ frontmatter, body, lineOf }, index) => {
    const slideNo = index + 1
    for (const key of Object.keys(frontmatter)) {
      if (keyNames.includes(key)) continue
      const guess = closest(key, keyNames)
      throw new Error(
        `slides.md, line ${lineOf(key)}: slide ${slideNo} has the key '${key}', which a slide doesn't have. ` +
          (guess ? `Did you mean '${guess}'? ` : '') +
          `A slide's keys are: ${keyNames.join(', ')}.`,
      )
    }
    if (frontmatter.scene !== undefined && typeof frontmatter.scene !== 'string') {
      throw new Error(`slides: slide ${slideNo} 'scene' must be a string`)
    }
    if (frontmatter.id !== undefined && typeof frontmatter.id !== 'string') {
      throw new Error(`slides: slide ${slideNo} 'id' must be a string`)
    }
    // `scene: X` is the lecture's scenes/X.yaml if it has one, otherwise the engine scene X
    const sceneFile = typeof frontmatter.scene === 'string' ? scenes.get(frontmatter.scene) : undefined
    const scene = sceneFile ? sceneFile.base : (frontmatter.scene as string | undefined)

    if (!inDeck || scene !== currentScene) {
      // scene-run boundary (§3): targets never leak across it (§4.3, §4.1)
      if (scene !== undefined) {
        if (sealedScenes.has(scene)) {
          // name what the slide wrote: with a scene file, that isn't the engine scene that runs
          const written = frontmatter.scene as string
          const named = sceneFile ? `'${written}' (${sceneFile.path}, built on '${scene}')` : `'${scene}'`
          const last = lastSlideOf.get(scene)
          const next = movedOnAt.get(scene)!
          throw new Error(
            `slides.md, line ${lineOf('scene')}: slide ${slideNo} uses the scene ${named}, which last ran at slide ${last}, ` +
              `but slide ${next.slide} moved on to the scene '${next.scene}' since. A scene can come back after slides ` +
              `without a scene, but not after another scene. Move this slide up among the other ` +
              `'${written}' slides (before slide ${next.slide}), or give it another scene.`,
          )
        }
        // a different real scene starting here seals whichever real scene ran last
        if (lastRealScene !== undefined && lastRealScene !== scene) {
          sealedScenes.add(lastRealScene)
          movedOnAt.set(lastRealScene, { slide: slideNo, scene: frontmatter.scene as string })
        }
        lastRealScene = scene
      }
      joints = {}
      camera = undefined
      currentScene = scene
      inDeck = true
    }
    if (scene !== undefined) lastSlideOf.set(scene, slideNo)

    const widgets = validateWidgets(frontmatter.widgets, slideNo, widgetCheckers)

    let effective: SlideTargets = {}
    let anchored: AnchoredSpec[] = []
    /** what the keys after the built-in ones give, by name, in their order */
    const given: Record<string, unknown> = {}
    if (scene === undefined) {
      // scene-less slides carry overlay content only (spec §3); an empty widgets: list is no widget
      if (sceneOnly.some((key) => (key === 'widgets' ? widgets.length > 0 : frontmatter[key] !== undefined))) {
        throw new Error(
          `slides: scene-less slide ${slideNo} cannot declare ${sceneOnly.slice(0, -1).join(', ')}, or ${sceneOnly.at(-1)} (spec §3)`,
        )
      }
    } else {
      // a named pose sets the joints it lists, as a `joints:` block does (docs/scene-files.md)
      Object.assign(
        joints,
        typeof frontmatter.joints === 'string'
          ? named<Record<string, number>>('pose', frontmatter.joints, frontmatter.scene as string, sceneFile, scenes, slideNo, lineOf('joints'))
          : validateJoints(frontmatter.joints, slideNo),
      )
      if (typeof frontmatter.camera === 'string') {
        // a named view is the whole camera: it replaces what the slide carried (docs/scene-files.md)
        camera = structuredClone(
          named<CameraTargetSpec>('view', frontmatter.camera, frontmatter.scene as string, sceneFile, scenes, slideNo, lineOf('camera')),
        )
      } else {
        camera = mergeCameraSpec(camera, validateCamera(frontmatter.camera, slideNo))
      }
      effective = { joints: { ...joints } }
      if (camera) effective.camera = structuredClone(camera)
      anchored = validateAnchored(frontmatter.anchored, slideNo)
    }
    // the keys after the built-in ones, each on the slides it may be on
    const ctx: SlideKeyContext = {
      slideNo,
      lineOf,
      pose: (name, line) => named<Record<string, number>>('pose', name, frontmatter.scene as string, sceneFile, scenes, slideNo, line),
    }
    for (const key of keys) {
      if (frontmatter[key.name] === undefined || (key.sceneOnly && scene === undefined)) continue
      const value = key.parse(frontmatter[key.name], ctx)
      if (value !== undefined) given[key.name] = value
    }

    // a slide with columns: each step's pieces, each in a box that names its
    // column, which the overlay sorts into the columns (src/overlay/overlay.ts)
    const columned = splitColumns(body)
    const fragments = columned
      ? columned.steps
          .map((pieces) =>
            pieces
              .map((p) => ({ column: p.column, html: renderChunk(p.text.trim(), true) }))
              .filter((p) => p.html.length > 0)
              .map((p) => `<div class="slide-piece" data-column="${p.column}">${p.html}</div>`)
              .join(''),
          )
          .filter((html) => html.length > 0)
      : splitFragments(body)
          .map((chunk) => renderChunk(chunk.trim(), true))
          .filter((html) => html.length > 0)

    // the layouts (src/engine/layouts.ts); anything else in `layout:` is an error at its line
    if (frontmatter.layout !== undefined && (typeof frontmatter.layout !== 'string' || !layoutNamed(frontmatter.layout))) {
      const written = typeof frontmatter.layout === 'string' ? frontmatter.layout : JSON.stringify(frontmatter.layout)
      const guess = typeof frontmatter.layout === 'string' ? closest(frontmatter.layout, layoutNames()) : null
      throw new Error(
        `slides.md, line ${lineOf('layout')}: slide ${slideNo} has layout: ${written}, which isn't a layout. ` +
          (guess ? `Did you mean '${guess}'? ` : '') +
          `The layouts are: ${layoutNames().join(', ')}.`,
      )
    }

    const id = (frontmatter.id as string | undefined) ?? `slide-${slideNo}`
    // every slide's id differs: the editor and the slide links find slides by it
    const twin = idSlides.get(id)
    if (twin) {
      const written = frontmatter.id !== undefined
      const free = (k: number): string => (idSlides.has(`${id}-${k}`) ? free(k + 1) : `${id}-${k}`)
      throw new Error(
        written && twin.written
          ? `slides.md, line ${lineOf('id')}: slides ${twin.slide} and ${slideNo} both have id: ${id}. ` +
              `Every slide needs its own id: give this one another, for example id: ${free(2)}.`
          : `slides.md, line ${written ? lineOf('id') : twin.line}: slides ${twin.slide} and ${slideNo} both have the id '${id}' ` +
              `(a slide without an id: of its own is called slide-<its number>). Give the slide with id: ${id} another id.`,
      )
    }
    idSlides.set(id, { slide: slideNo, written: frontmatter.id !== undefined, line: lineOf('id') })
    const slide: CompiledSlide = {
      id,
      title: extractTitle(body, id),
      scene,
      layout: (frontmatter.layout as string | undefined) ?? layoutNames()[0],
      ...(columned ? { columns: columned.columns } : {}),
      effective,
      widgets,
      anchored,
      ...(given as Partial<CompiledSlide>),
      // the renderer's settings of the scene file it names, over the course's (docs/render-settings.md)
      ...(sceneFile && Object.keys(sceneFile.render).length > 0 ? { render: sceneFile.render } : {}),
      fragments: fragments.length > 0 ? fragments : [''],
    }
    collectFiles(slide, slideNo, images, imageIndex, media, mediaIndex)
    out.push(slide)
  })

  // a slide's scene is the base its scene file builds on, and a base's objects come
  // from the one file of that base that has any (readSceneFiles)
  const running = new Set(out.map((slide) => slide.scene))
  const models = [...scenes.values()].filter((file) => running.has(file.base)).flatMap((file) => file.models)
  return { slides: out, images, media, objects: lectureObjects(scenes), models }
}
