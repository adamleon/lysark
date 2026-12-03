import { isMap, isScalar, isSeq, LineCounter, parseDocument, type Node, type Pair, type YAMLMap } from 'yaml'
import { closest } from './closest'

/**
 * A scene's description (docs/scene-catalogue.md): the `.yaml` beside each
 * scene's code (`src/robotics/scenes/arm.yaml` beside `arm.ts`), which says what
 * a lecture can name in the scene: its joints, in order, with their limits, its
 * other channels, and its anchors. The compiler and the editor check a lecture's
 * scene files and slides against it (a list pose's joints and limits, an
 * object's name and parent, the channels and anchors a slide names), and
 * `lysark check` checks it against the scene as it runs. Like the rest of the
 * compiler, this is given the text and never reads a file.
 */
export interface JointInfo {
  name: string
  min: number
  max: number
}

export interface SceneDescription {
  /** the name slides use in `scene:`, the file's name without .yaml */
  name: string
  /** where the description is, from the engine's (or the course's) folder: the scene's code is beside it, as .ts */
  path: string
  /** a course's own scene, in its `lysark/scenes/` (docs/course-scenes.md): its path is from the course's folder */
  course?: true
  /** the joints, in order: a pose written as a list sets them in this order */
  joints: JointInfo[]
  /**
   * the scene's channels besides its joints, which a slide can name too (`joints:`, `bind:`,
   * `idle:`) but a pose doesn't set and the editor doesn't pose: agilus-duo's ghost joints
   */
  channels: string[]
  /** the points slides can look at and label by name */
  anchors: string[]
  /** the anchors an object in a scene file can hang on (all of them unless the description says) */
  parents: string[]
}

const KEYS = ['joints', 'channels', 'anchors', 'parents']
const LIMIT_KEYS = ['min', 'max']
/** a scene's name: what a slide writes in `scene:` */
const NAME = /^[a-z][a-z0-9-]*$/
/** a joint's or an anchor's name: a word, as a channel's name is */
const PART = /^[A-Za-z_][A-Za-z0-9_]*$/

/** one description, checked; throws `<path>, line N: …` */
export function readSceneDescription(path: string, text: string): SceneDescription {
  const file = path.split('/').pop()!
  const name = file.replace(/\.ya?ml$/i, '')
  if (!NAME.test(name)) {
    throw new Error(`${path}: a scene's name, its file's name, is lower-case letters, digits and dashes, starting with a letter`)
  }
  const lines = new LineCounter()
  const doc = parseDocument(text.replace(/^﻿/, ''), { lineCounter: lines })
  const lineOf = (node: unknown): number => {
    const range = (node as { range?: [number, number, number] } | null)?.range
    return range ? lines.linePos(range[0]).line : 1
  }
  const fail = (node: unknown, message: string): never => {
    throw new Error(`${path}, line ${lineOf(node)}: ${message}`)
  }
  if (doc.errors.length > 0) {
    const error = doc.errors[0]
    throw new Error(`${path}, line ${error.linePos?.[0].line ?? 1}: ${error.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')}`)
  }
  const root = doc.contents
  if (!isMap(root)) return fail(root, "a scene's description is a YAML mapping with 'joints' and 'anchors'")
  const pairs = new Map<string, Pair<Node, Node>>()
  for (const pair of (root as YAMLMap<Node, Node>).items) {
    const key = isScalar(pair.key) ? pair.key.value : undefined
    if (typeof key !== 'string' || !KEYS.includes(key)) {
      const guess = typeof key === 'string' ? closest(key, KEYS) : undefined
      fail(pair.key, `'${String(key)}' isn't part of a scene's description.${guess ? ` Did you mean '${guess}'?` : ''} They are: ${KEYS.join(', ')}`)
    }
    pairs.set(key as string, pair)
  }

  const joints: JointInfo[] = []
  const jointsNode = pairs.get('joints')?.value
  if (jointsNode && !(isScalar(jointsNode) && jointsNode.value === null)) {
    if (!isMap(jointsNode)) fail(jointsNode, "'joints' is the scene's joints by name, each with its limits: joint1: { min: -3.14, max: 3.14 }")
    for (const pair of (jointsNode as YAMLMap<Node, Node>).items) {
      const joint = isScalar(pair.key) ? pair.key.value : undefined
      if (typeof joint !== 'string' || !PART.test(joint)) fail(pair.key, `a joint's name is a word of letters, digits and _ (got '${String(joint)}')`)
      if (joints.some((j) => j.name === joint)) fail(pair.key, `the joint '${joint as string}' is named twice`)
      const limits = pair.value
      if (!isMap(limits)) fail(limits ?? pair.key, `the joint '${joint as string}' needs its limits: ${joint as string}: { min: -3.14, max: 3.14 }`)
      const value: Partial<Record<'min' | 'max', number>> = {}
      for (const lp of (limits as YAMLMap<Node, Node>).items) {
        const key = isScalar(lp.key) ? lp.key.value : undefined
        if (typeof key !== 'string' || !LIMIT_KEYS.includes(key)) fail(lp.key, `a joint's limits are min and max (got '${String(key)}')`)
        const n = isScalar(lp.value) ? lp.value.value : undefined
        if (typeof n !== 'number' || !Number.isFinite(n)) fail(lp.value ?? lp.key, `the joint '${joint as string}''s ${key as string} is a number (got '${String(n)}')`)
        value[key as 'min' | 'max'] = n as number
      }
      if (value.min === undefined || value.max === undefined) fail(limits, `the joint '${joint as string}' needs both min and max`)
      if (value.min! > value.max!) fail(limits, `the joint '${joint as string}''s min (${value.min}) is above its max (${value.max})`)
      joints.push({ name: joint as string, min: value.min!, max: value.max! })
    }
  }

  const names = (key: 'channels' | 'anchors' | 'parents'): string[] | undefined => {
    const pair = pairs.get(key)
    if (!pair || (isScalar(pair.value) && pair.value.value === null)) return undefined
    const example = key === 'channels' ? 'channels: [ghost_joint_1, ghost_joint_2]' : `${key}: [base, tool0]`
    if (!isSeq(pair.value)) return fail(pair.value ?? pair.key, `'${key}' is a list of names: ${example}`)
    const what = key === 'channels' ? "a channel's" : "an anchor's"
    return pair.value.items.map((item) => {
      const value = isScalar(item) ? item.value : undefined
      if (typeof value !== 'string' || !PART.test(value)) fail(item, `${what} name is a word of letters, digits and _ (got '${String(value)}')`)
      return value as string
    })
  }
  const channels = names('channels') ?? []
  for (const [i, channel] of channels.entries()) {
    const node = (pairs.get('channels')!.value as { items: Node[] }).items[i]
    if (joints.some((j) => j.name === channel)) fail(node, `'${channel}' is one of the joints already: 'channels' are the scene's other channels`)
    if (channels.indexOf(channel) !== i) fail(node, `the channel '${channel}' is named twice`)
  }
  const anchors = names('anchors') ?? []
  const parents = names('parents') ?? anchors
  for (const [i, parent] of parents.entries()) {
    if (!anchors.includes(parent)) {
      const node = (pairs.get('parents')!.value as { items: Node[] }).items[i]
      fail(node, `'${parent}' in parents isn't one of the scene's anchors (${anchors.join(', ') || 'none'})`)
    }
  }
  return { name, path, joints, channels, anchors, parents }
}

/** the descriptions among `files` (by path, from the engine's or course's folder), checked, by name */
export function readSceneDescriptions(files: Record<string, string>): SceneDescription[] {
  const out = new Map<string, SceneDescription>()
  for (const [path, text] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const description = readSceneDescription(path, text)
    const twin = out.get(description.name)
    if (twin) throw new Error(`${twin.path} and ${path} are both the scene '${description.name}': a scene's name is its own`)
    out.set(description.name, description)
  }
  return [...out.values()]
}
