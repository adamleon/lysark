import { isMap, isScalar, isSeq, type Node, type YAMLMap } from 'yaml'
import type { ScriptSpec } from '../engine/script-types'
import { isMapping } from './checks'
import { closest } from './closest'
import type { SlideKey, SlideKeyContext } from './slide-keys'
import { parseDescription, problem, readParams, type WidgetParam } from './widget-descriptions'

/**
 * A course's script's description (docs/course-scripts.md): the `.yaml` beside a script's code
 * (`lysark/scripts/sway.yaml` beside `sway.ts`), which says the joints the script drives and the
 * settings a slide may give it, each with its type, as a widget's description says its
 * parameters (widget-descriptions.ts). The compiler checks a slide's `script:` against it. Like
 * the rest of the compiler, this is given the text and never reads a file.
 */
export interface ScriptDescription {
  /** the name slides write in `script:`, the file's name without .yaml */
  name: string
  /** where the description is, from the course's folder: the code is beside it, as .ts */
  path: string
  /** the joints the script moves: a slide that runs it can't set them in `joints:` */
  drives: string[]
  /** its settings, in the order the compiled slide carries them */
  params: WidgetParam[]
}

/** a script's name: what a slide writes in `script:` */
const NAME = /^[a-z][a-z0-9-]*$/

/** one description, checked; throws `<path>, line N: …` */
export function readScriptDescription(path: string, text: string): ScriptDescription {
  const file = path.split('/').pop()!
  const name = file.replace(/\.ya?ml$/i, '')
  if (!NAME.test(name)) {
    throw new Error(`${path}: a script's name, its file's name, is lower-case letters, digits and dashes, starting with a letter`)
  }
  const { root, fail } = parseDescription(path, text)
  let drivesNode: Node | null = null
  let paramsNode: Node | null = null
  // an empty file is a script that drives no joints and has no settings
  if (root !== null && !(isScalar(root) && root.value === null)) {
    if (!isMap(root)) fail(root, "a script's description is a YAML mapping with 'drives' and 'params'")
    for (const pair of (root as YAMLMap<Node, Node>).items) {
      const key = isScalar(pair.key) ? pair.key.value : undefined
      if (key === 'drives') drivesNode = pair.value
      else if (key === 'params') paramsNode = pair.value
      else {
        const guess = typeof key === 'string' ? closest(key, ['drives', 'params']) : undefined
        fail(pair.key, `'${String(key)}' isn't part of a script's description.${guess ? ` Did you mean '${guess}'?` : ''} It has: drives, params`)
      }
    }
  }

  const drives: string[] = []
  if (drivesNode && !(isScalar(drivesNode) && drivesNode.value === null)) {
    const shape = "'drives' is the list of the joints the script moves: drives: [x]"
    if (!isSeq(drivesNode)) fail(drivesNode, shape)
    for (const item of (drivesNode as { items: unknown[] }).items) {
      const joint = isScalar(item) ? item.value : undefined
      if (typeof joint !== 'string' || joint.length === 0) fail(item, shape)
      if (drives.includes(joint as string)) fail(item, `the joint '${joint as string}' is in 'drives' twice`)
      drives.push(joint as string)
    }
  }

  const params = readParams(paramsNode, fail, {
    shape: "'params' is the script's settings by name, each with its type: amplitude: { type: number }",
    reserved: 'name',
    why: "'name' is the script's name, which a slide writes in script: { name: … }: a setting can't be named so",
  })
  return { name, path, drives, params }
}

/** the descriptions among `files` (by path, from the course's folder), checked, by name */
export function readScriptDescriptions(files: Record<string, string>): ScriptDescription[] {
  const out = new Map<string, ScriptDescription>()
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const description = readScriptDescription(path, text)
    const twin = out.get(description.name)
    if (twin) throw new Error(`${twin.path} and ${path} are both the script '${description.name}': a script's name is its own`)
    out.set(description.name, description)
  }
  return [...out.values()]
}

let described: ScriptDescription[] = []

/**
 * the course's scripts (vite-plugin-scenes.ts reads them; the editor runtime and the tests get
 * them from `virtual:lysark-script-descriptions`); replaces the ones before
 */
export function useScriptDescriptions(descriptions: ScriptDescription[]): void {
  described = [...descriptions]
}

/** the course's scripts, in the order they were given */
export function scriptDescriptions(): ScriptDescription[] {
  return described
}

/** the joints a list names, as words: "x", "x and y", "x, y and z" */
function joined(names: readonly string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
}

/** the script a slide's `script:` value names, if the course has it: the editor asks with the compiled value */
function describedAs(value: unknown): ScriptDescription | undefined {
  const name = (value as { name?: unknown } | null)?.name
  return described.find((d) => d.name === name)
}

/**
 * The slide key `script:` (docs/course-scripts.md): the one script a slide runs, by name, or by
 * name with its settings, which are checked against its description. Only on a slide with a
 * scene. A joint the script drives is one the slide's scene has, and one the slide doesn't set
 * itself in `joints:` (the author's answer 4, 2026-12-04); what the slides before set, carried
 * over, is the pose it starts from. The compiled slide carries `{ name, ...settings }`, the
 * settings in the description's order, defaults filled in.
 */
export const SCRIPT_KEY: SlideKey = {
  name: 'script',
  sceneOnly: true,
  nested: true,
  parse: (raw, ctx) => checkScript(raw, ctx),
  // the panel's questions (src/editor/slide-motion.ts): the script's joints are its own, so their
  // sliders are off, P never writes them, and Save pose as offers no pose that sets one; the others
  // stay posable. `joints`: those of them the panel has sliders for
  drives: (value) => describedAs(value)?.drives ?? [],
  drivesNote: (value, joints) =>
    `The script '${describedAs(value)?.name ?? ''}' drives ${joined(joints)}, so ${joints.length === 1 ? 'it' : 'they'} can't be posed here.`,
}

function checkScript(raw: unknown, ctx: SlideKeyContext): ScriptSpec {
  const { slideNo, lineOf } = ctx
  /** an error at the line of `key`; `text` goes on from "slide N" ("'s script …" or " runs …") */
  const at = (key: string, text: string): never => {
    throw new Error(`slides.md, line ${lineOf(key)}: slide ${slideNo}${text}`)
  }
  const one = ' runs one script: script: sway, or script: { name: sway, amplitude: 0.3 }'
  let given: Record<string, unknown>
  if (typeof raw === 'string') given = { name: raw }
  else if (isMapping(raw)) given = raw
  else return at('script', one)
  const own = (key: string): unknown => (Object.hasOwn(given, key) ? given[key] : undefined)
  const name = own('name')
  if (typeof name !== 'string' || name.length === 0) return at(Object.hasOwn(given, 'name') ? 'script.name' : 'script', one)

  const nameLine = typeof raw === 'string' ? 'script' : 'script.name'
  const names = described.map((d) => d.name)
  const description = described.find((d) => d.name === name)
  if (!description) {
    if (names.length === 0) {
      return at(nameLine, ` runs the script '${name}', but the course has no scripts: a script is lysark/scripts/${name}.ts, with ${name}.yaml beside it (docs/course-scripts.md).`)
    }
    const guess = closest(name, names)
    return at(nameLine, ` runs the script '${name}', which the course doesn't have. ${guess ? `Did you mean '${guess}'? ` : ''}Its scripts are: ${names.join(', ')}.`)
  }
  const its = `'s script '${name}'`

  // the settings: each one the slide gives is one of the script's, of its type; a required one is there
  const settingNames = description.params.map((p) => p.name)
  for (const key of Object.keys(given)) {
    if (key === 'name' || settingNames.includes(key)) continue
    const guess = closest(key, settingNames)
    at(
      `script.${key}`,
      `${its} has no setting '${key}'. ` +
        (guess ? `Did you mean '${guess}'? ` : '') +
        (settingNames.length > 0 ? `Its settings are: ${settingNames.join(', ')} (${description.path}).` : `It has no settings (${description.path}).`),
    )
  }
  const spec: ScriptSpec = { name }
  for (const param of description.params) {
    const value = own(param.name)
    const missing = param.type === 'channel' || param.type === 'text' ? typeof value !== 'string' || value.length === 0 : value === undefined
    if (param.required && missing) at('script', `${its} needs the setting '${param.name}' (${description.path})`)
    if (value === undefined) {
      if (param.default !== undefined) spec[param.name] = param.default
      continue
    }
    const wrong = problem(param, value)
    if (wrong) at(`script.${param.name}`, `${its} ${param.name} ${wrong}`)
    spec[param.name] = value
  }
  // a channel a setting names, without the field after it ('x.error'), is one the slide's scene has
  for (const param of description.params) {
    if (param.type === 'channel' && typeof spec[param.name] === 'string') ctx.channel((spec[param.name] as string).split('.')[0], `script.${param.name}`)
  }

  // the joints it drives: the slide's scene has them, and the slide doesn't set them itself
  for (const joint of description.drives) ctx.channel(joint, 'script', `script '${name}' (${description.path}, drives:)`)
  for (const joint of description.drives) {
    if (!ctx.ownJoints.names.includes(joint)) continue
    if (ctx.ownJoints.pose !== undefined) {
      at(
        'joints',
        ` has joints: ${ctx.ownJoints.pose}, and the pose '${ctx.ownJoints.pose}' sets the joint '${joint}', which its script '${name}' drives (${description.path}). ` +
          'A pose the panel saves sets every joint: name it on the slide before, as the script starts from the joints the slides before set.',
      )
    }
    at(
      `joints.${joint}`,
      ` sets the joint '${joint}' in joints:, which its script '${name}' drives (${description.path}). ` +
        'Leave it to the script, or set it on the slide before: the script starts from the joints the slides before set.',
    )
  }
  return spec
}
