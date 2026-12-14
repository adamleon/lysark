import type { WidgetSpec } from '../api'
import { type CompileModule, isFiniteNumber, isMapping, type SlideKeyContext } from '../api-internal'
import type { TrajectorySpec } from './types'
import { PROFILES, type ProfileName } from './time-scaling'

/**
 * Robotics' compile half (src/compiler/modules.ts, docs/robotics.md): a
 * slide's `trajectory:` and the six widgets that read it, as the compiler
 * reads them. It runs where slides compile (the build, the editor panel, the
 * tests), so it imports no three.js and no DOM; its page half is runtime.ts.
 */

// single source of truth for valid profile names: the profile registry
const PROFILE_NAMES = Object.keys(PROFILES)
const CURVE_SERIES = ['s', 'v', 'a']

/**
 * The keys a slide's `trajectory:` may have, and each of the six widgets, which docs/slides.md
 * lists and slides-doc.test.ts holds it to.
 */
export const TRAJECTORY_KEYS: readonly string[] = ['from', 'to', 'control', 'profile', 'duration', 'dwell', 'compare', 'space', 'trace']
export const WIDGET_KEYS: Readonly<Record<string, readonly string[]>> = {
  curve: ['type', 'profile', 'show', 'label'],
  path: ['type', 'label'],
  toggle: ['type', 'labels', 'label'],
  transport: ['type', 'label'],
  compare: ['type', 'profiles', 'labels', 'quantities', 'label'],
  jointgraph: ['type', 'label'],
}

/**
 * A widget's `label`, which it shows as its title or caption: text, as a plot's is
 * (src/overlay/widgets/plot.yaml). A number must be quoted (`label: "2024"`), and a list or a
 * mapping, which would show "[object Object]", is an error.
 */
function labelOf(w: Record<string, unknown>, type: string, slideNo: number): { label?: string } {
  if (w.label === undefined) return {}
  if (typeof w.label !== 'string') throw new Error(`slides: slide ${slideNo} ${type} label must be text`)
  return { label: w.label }
}

function validatePath(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.path.includes(key)) {
      throw new Error(`slides: slide ${slideNo} path widget has unknown key '${key}'`)
    }
  }
  return { type: 'path', ...labelOf(w, 'path', slideNo) }
}

function validateToggle(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.toggle.includes(key)) {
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
    ...labelOf(w, 'toggle', slideNo),
  }
}

function validateTransport(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.transport.includes(key)) {
      throw new Error(`slides: slide ${slideNo} transport widget has unknown key '${key}'`)
    }
  }
  return { type: 'transport', ...labelOf(w, 'transport', slideNo) }
}

function validateJointGraph(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.jointgraph.includes(key)) {
      throw new Error(`slides: slide ${slideNo} jointgraph widget has unknown key '${key}'`)
    }
  }
  return { type: 'jointgraph', ...labelOf(w, 'jointgraph', slideNo) }
}

function validateCompare(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.compare.includes(key)) {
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
    ...labelOf(w, 'compare', slideNo),
  }
}

function validateCurve(w: Record<string, unknown>, slideNo: number): WidgetSpec {
  for (const key of Object.keys(w)) {
    if (!WIDGET_KEYS.curve.includes(key)) {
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
    ...labelOf(w, 'curve', slideNo),
  }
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
    if (!TRAJECTORY_KEYS.includes(key)) {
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
function parseTrajectory(raw: unknown, { slideNo, lineOf, pose, channel, hasChannel }: SlideKeyContext): TrajectorySpec | undefined {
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
  const spec = validateTrajectory(raw, slideNo)
  if (!spec) return undefined
  // the joints it moves are the scene's (docs/scene-catalogue.md); both ends name the same ones.
  // An end that is a pose has no line of its own for a joint, and its name's line is given
  for (const name of Object.keys(spec.from)) channel(name, `trajectory.from.${name}`)
  if (spec.compare === undefined) return spec
  // a comparison moves the other robot's joints too, ghost_<joint> (agilus-duo), so its ends name
  // the first robot's: the second's would be driven by both of its tracks. A scene without a
  // description has every channel (ghost_ghost_… too), and the build says it is unknown instead
  const twin = Object.keys(spec.from).find(
    (name) => name.startsWith('ghost_') && hasChannel(name.slice('ghost_'.length)) && !hasChannel(`ghost_${name}`),
  )
  if (twin !== undefined) {
    throw new Error(
      `slides.md, line ${lineOf(`trajectory.from.${twin}`)}: slide ${slideNo}'s trajectory compares two robots, so its from: ` +
        `and to: name the first robot's joints. '${twin}' is the other robot's, which compare: moves itself, ` +
        `as the twin of '${twin.slice('ghost_'.length)}'.`,
    )
  }
  const lone = Object.keys(spec.from).find((name) => !hasChannel(`ghost_${name}`))
  if (lone !== undefined) {
    throw new Error(
      `slides.md, line ${lineOf('trajectory.compare')}: slide ${slideNo}'s trajectory compares two robots, but its scene has no ` +
        `second robot: no channel 'ghost_${lone}' to move as the other robot's ${lone}. The scene agilus-duo has two robots.`,
    )
  }
  return spec
}

const robotics: CompileModule = {
  name: 'robotics',
  slideKeys: [
    {
      name: 'trajectory',
      sceneOnly: true,
      nested: true,
      parse: parseTrajectory,
      // what the editor asks (src/editor/slide-motion.ts): the slide moves the robot, from its
      // start pose's joints, and its ends may be poses, which change with them
      moves: () => 'this slide moves the robot along its trajectory',
      drives: (value) => Object.keys((value as TrajectorySpec).from),
      inPlace: ['from', 'to'],
    },
  ],
  // in the order the unknown widget type's error lists them, after the engine's slider and plot
  widgets: [
    { type: 'curve', check: validateCurve },
    { type: 'path', check: validatePath },
    { type: 'toggle', check: validateToggle },
    { type: 'transport', check: validateTransport },
    { type: 'compare', check: validateCompare },
    { type: 'jointgraph', check: validateJointGraph },
  ],
}

export default robotics
