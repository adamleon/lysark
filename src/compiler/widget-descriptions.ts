import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node, type Pair, type YAMLMap } from 'yaml'
import type { WidgetSpec } from '../engine/slide-types'
import { isFiniteNumber, isVec2 } from './checks'
import { closest } from './closest'
import type { WidgetChecker } from './widget-checkers'

/**
 * A widget's description (docs/widgets.md): the `.yaml` beside a widget's
 * builder (`src/overlay/widgets/plot.yaml` beside `plot.ts`), which says what
 * a slide may write in the widget: its parameters, each with its type. The
 * compiler checks a slide's widget against it (describedChecker), so a widget
 * described this way has no checking code of its own. Like the rest of the
 * compiler, this is given the text and never reads a file.
 */
export interface WidgetDescription {
  /** the name slides write in `type:`, the file's name without .yaml */
  type: string
  /** where the description is, from the engine's folder, or the course's for a course's widget: the builder is beside it, as .ts */
  path: string
  /** the parameters, in the order the compiled widget carries them */
  params: WidgetParam[]
  /** a course's own widget, in its `lysark/widgets/` (docs/course-widgets.md) */
  course?: true
}

/**
 * One parameter: `text` a string; `number` a number, above or at least a
 * bound, in a unit; `range` [min, max]; `channel` the name of a channel of the
 * scene, with an optional field from `fields` (`joint2.error`). A slide must
 * give a required one; one it leaves out takes the default, if there is one.
 */
export interface WidgetParam {
  name: string
  type: ParamType
  required?: true
  default?: unknown
  above?: number
  atLeast?: number
  unit?: string
  fields?: string[]
}

const PARAM_TYPES = ['text', 'number', 'range', 'channel'] as const
type ParamType = (typeof PARAM_TYPES)[number]

/** what each type of parameter may say besides its type */
const OPTIONS: Record<ParamType, string[]> = {
  text: ['type', 'required', 'default'],
  number: ['type', 'required', 'default', 'above', 'atLeast', 'unit'],
  range: ['type', 'required', 'default'],
  channel: ['type', 'required', 'fields'],
}

/** a widget's type: what a slide writes in `type:` */
const NAME = /^[a-z][a-z0-9-]*$/
/** a parameter's name, or a channel's field: a word */
const PART = /^[A-Za-z_][A-Za-z0-9_]*$/

/** one description, checked; throws `<path>, line N: …` */
export function readWidgetDescription(path: string, text: string): WidgetDescription {
  const file = path.split('/').pop()!
  const type = file.replace(/\.ya?ml$/i, '')
  if (!NAME.test(type)) {
    throw new Error(`${path}: a widget's type, its file's name, is lower-case letters, digits and dashes, starting with a letter`)
  }
  const { root, fail } = parseDescription(path, text)
  if (!isMap(root)) return fail(root, "a widget's description is a YAML mapping with 'params'")
  let paramsNode: Node | null = null
  for (const pair of (root as YAMLMap<Node, Node>).items) {
    const key = isScalar(pair.key) ? pair.key.value : undefined
    if (key !== 'params') {
      const guess = typeof key === 'string' ? closest(key, ['params']) : undefined
      fail(pair.key, `'${String(key)}' isn't part of a widget's description.${guess ? ` Did you mean '${guess}'?` : ''} It has: params`)
    }
    paramsNode = pair.value
  }

  const params = readParams(paramsNode, fail, {
    shape: "'params' is the widget's parameters by name, each with its type: bind: { type: channel }",
    reserved: 'type',
    why: "'type' is the widget's type, which every widget has: a parameter can't be named so",
  })
  return { type, path, params }
}

/**
 * A description's YAML, parsed: its root node, and `fail`, which throws `<path>, line N: …` at a
 * node's line; a YAML error is thrown at its own line. Shared with script-descriptions.ts
 */
export function parseDescription(path: string, text: string): { root: unknown; fail: (node: unknown, message: string) => never } {
  const lines = new LineCounter()
  const doc = parseDocument(text.replace(/^﻿/, ''), { lineCounter: lines })
  const lineOf = (node: unknown): number => {
    const range = (node as { range?: [number, number, number] } | null)?.range
    return range ? lines.linePos(range[0]).line : 1
  }
  if (doc.errors.length > 0) {
    const error = doc.errors[0]
    throw new Error(`${path}, line ${error.linePos?.[0].line ?? 1}: ${error.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')}`)
  }
  return {
    root: doc.contents,
    fail: (node, message) => {
      throw new Error(`${path}, line ${lineOf(node)}: ${message}`)
    },
  }
}

/**
 * A description's `params`, checked: each parameter's name, then its options. `reserved` is the
 * name the spec gives the thing itself (a widget's `type`, a script's `name`), which no parameter
 * may take; `shape` and `why` are the messages for a `params` that isn't a mapping and for a
 * parameter given that name. Shared by the widgets' descriptions and the scripts'
 * (script-descriptions.ts)
 */
export function readParams(
  paramsNode: Node | null,
  fail: (node: unknown, message: string) => never,
  words: { shape: string; reserved: string; why: string },
): WidgetParam[] {
  const params: WidgetParam[] = []
  if (!paramsNode || (isScalar(paramsNode) && paramsNode.value === null)) return params
  if (!isMap(paramsNode)) fail(paramsNode, words.shape)
  for (const pair of (paramsNode as YAMLMap<Node, Node>).items) {
    const name = isScalar(pair.key) ? pair.key.value : undefined
    if (typeof name !== 'string' || !PART.test(name)) fail(pair.key, `a parameter's name is a word of letters, digits and _ (got '${String(name)}')`)
    if (name === words.reserved) fail(pair.key, words.why)
    // the one name a spec can't hold as its own: setting it would set the object's prototype
    if (name === '__proto__') fail(pair.key, "a parameter can't be named '__proto__', a name JavaScript keeps for itself")
    if (params.some((p) => p.name === name)) fail(pair.key, `the parameter '${name as string}' is named twice`)
    params.push(readParam(name as string, pair, fail))
  }
  return params
}

/** one parameter's options, checked */
function readParam(name: string, pair: Pair<Node, Node>, fail: (node: unknown, message: string) => never): WidgetParam {
  const node = pair.value
  if (!isMap(node)) return fail(node ?? pair.key, `the parameter '${name}' needs its type: ${name}: { type: number }`)
  const options = new Map<string, Pair<Node, Node>>()
  for (const option of (node as YAMLMap<Node, Node>).items) {
    const key = isScalar(option.key) ? option.key.value : undefined
    options.set(String(key), option)
  }
  const value = (key: string): unknown => {
    const option = options.get(key)!.value
    return isScalar(option) ? option.value : option?.toJSON()
  }
  const at = (key: string): Node => options.get(key)!.value ?? options.get(key)!.key
  if (!options.has('type')) fail(node, `the parameter '${name}' needs its type (${PARAM_TYPES.join(', ')})`)
  const type = value('type')
  if (typeof type !== 'string' || !(PARAM_TYPES as readonly string[]).includes(type)) {
    const guess = typeof type === 'string' ? closest(type, [...PARAM_TYPES]) : undefined
    fail(at('type'), `the parameter '${name}' has no type '${String(type)}'.${guess ? ` Did you mean '${guess}'?` : ''} They are: ${PARAM_TYPES.join(', ')}`)
  }
  const param: WidgetParam = { name, type: type as ParamType }
  for (const [key, option] of options) {
    if (!OPTIONS[param.type].includes(key)) {
      fail(option.key, `a ${param.type} parameter says ${OPTIONS[param.type].join(', ')} (got '${key}' on '${name}')`)
    }
  }
  if (options.has('required')) {
    if (value('required') !== true && value('required') !== false) fail(at('required'), `'required' on '${name}' is true or false`)
    if (value('required') === true) param.required = true
  }
  for (const bound of ['above', 'atLeast'] as const) {
    if (!options.has(bound)) continue
    const n = value(bound)
    if (!isFiniteNumber(n)) fail(at(bound), `'${bound}' on '${name}' is a number (got '${String(n)}')`)
    param[bound] = n as number
  }
  if (param.above !== undefined && param.atLeast !== undefined) fail(node, `the parameter '${name}' has 'above' or 'atLeast', not both`)
  if (options.has('unit')) {
    const unit = value('unit')
    if (typeof unit !== 'string' || unit.length === 0) fail(at('unit'), `'unit' on '${name}' is a word (seconds, m)`)
    param.unit = unit as string
  }
  if (options.has('fields')) {
    const fields = options.get('fields')!.value
    const words = isSeq(fields) ? fields.items.map((item) => (isScalar(item) ? item.value : undefined)) : []
    if (!isSeq(fields) || words.length === 0 || words.some((w) => typeof w !== 'string' || !PART.test(w))) {
      fail(at('fields'), `'fields' on '${name}' is a list of words: fields: [measured, setpoint]`)
    }
    param.fields = words as string[]
  }
  if (options.has('default')) {
    if (param.required) fail(at('default'), `the parameter '${name}' is required, so it has no default`)
    const wrong = problem(param, value('default'))
    if (wrong) fail(at('default'), `the default of '${name}' ${wrong}`)
    param.default = value('default')
  }
  return param
}

/** the descriptions among `files` (by path, from the engine's folder), checked, by type */
export function readWidgetDescriptions(files: Record<string, string>): WidgetDescription[] {
  const out = new Map<string, WidgetDescription>()
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const description = readWidgetDescription(path, text)
    const twin = out.get(description.type)
    if (twin) throw new Error(`${twin.path} and ${path} are both the widget '${description.type}': a widget's type is its own`)
    out.set(description.type, description)
  }
  return [...out.values()]
}

/** a number parameter's bound and unit, as words: "a positive number of seconds" */
function numberWords(param: WidgetParam): string {
  const of = param.unit ? ` of ${param.unit}` : ''
  if (param.above === 0) return `a positive number${of}`
  if (param.atLeast === 0) return `a non-negative number${of}`
  if (param.above !== undefined) return `a number${of} above ${param.above}`
  if (param.atLeast !== undefined) return `a number${of}, at least ${param.atLeast}`
  return `a number${of}`
}

/** what is wrong with `value` as this parameter, as the end of a message ("must be text"), or null */
export function problem(param: WidgetParam, value: unknown): string | null {
  switch (param.type) {
    case 'text':
      return typeof value === 'string' ? null : 'must be text'
    case 'number': {
      const ok = isFiniteNumber(value) && (param.above === undefined || value > param.above) && (param.atLeast === undefined || value >= param.atLeast)
      return ok ? null : `must be ${numberWords(param)}`
    }
    case 'range':
      return isVec2(value) ? null : 'must be [min, max]'
    case 'channel': {
      if (typeof value !== 'string' || value.length === 0) return "must be a channel's name"
      const dot = value.indexOf('.')
      if (dot === -1) return null
      const field = value.slice(dot + 1)
      if (!param.fields) return `takes no field ('.${field}')`
      return param.fields.includes(field) ? null : `field '.${field}' must be one of ${param.fields.join(', ')}`
    }
  }
}

/**
 * The compiler's checker of a described widget (widget-checkers.ts): a
 * required parameter the slide leaves out, a key that isn't a parameter, or a
 * value of the wrong type is an error. The widget it gives carries its type,
 * then each parameter the slide gives or that has a default, in the
 * description's order.
 */
export function describedChecker(description: WidgetDescription): WidgetChecker {
  const { type, params } = description
  const keys = ['type', ...params.map((p) => p.name)]
  return {
    type,
    check(raw, slideNo, { channel }) {
      // what the slide wrote, never what every object has: a parameter may be named 'constructor'
      const given = (name: string) => (Object.hasOwn(raw, name) ? raw[name] : undefined)
      for (const param of params) {
        const value = given(param.name)
        const missing = param.type === 'channel' || param.type === 'text' ? typeof value !== 'string' || value.length === 0 : value === undefined
        if (param.required && missing) throw new Error(`slides: widget on slide ${slideNo} is missing '${param.name}'`)
      }
      for (const key of Object.keys(raw)) {
        if (!keys.includes(key)) throw new Error(`slides: slide ${slideNo} ${type} widget has unknown key '${key}'`)
      }
      const spec: Record<string, unknown> = { type }
      for (const param of params) {
        const value = given(param.name)
        if (value === undefined) {
          if (param.default !== undefined) spec[param.name] = param.default
          continue
        }
        const wrong = problem(param, value)
        if (wrong) throw new Error(`slides: slide ${slideNo} ${type} ${param.name} ${wrong}`)
        spec[param.name] = value
      }
      // then each channel's name, without the field after it ('joint2.setpoint'), is one the slide's scene has
      for (const param of params) {
        if (param.type === 'channel' && typeof spec[param.name] === 'string') channel((spec[param.name] as string).split('.')[0], param.name)
      }
      return spec as unknown as WidgetSpec
    },
  }
}

let described: { descriptions: WidgetDescription[]; checkers: WidgetChecker[] } = { descriptions: [], checkers: [] }

/**
 * the engine's described widgets (vite-plugin-scenes.ts reads them; the
 * editor runtime and the tests get them from `virtual:lysark-widget-descriptions`);
 * replaces the ones before
 */
export function useWidgetDescriptions(descriptions: WidgetDescription[]): void {
  described = { descriptions: [...descriptions], checkers: descriptions.map(describedChecker) }
}

/** the described widgets, in the order they were given */
export function widgetDescriptions(): WidgetDescription[] {
  return described.descriptions
}

/** their checkers, which the compiler takes after the engine's slider (compile-slides.ts) */
export function describedWidgetCheckers(): WidgetChecker[] {
  return described.checkers
}
