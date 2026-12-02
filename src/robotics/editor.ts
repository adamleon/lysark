import type * as THREE from 'three'
import type { EditorModule, ToolDrag } from '../editor/modules'
import type { IkSolver } from './ik'

/**
 * Robotics in the editor's panel (docs/registries.md): the drag of the robot's
 * tool (src/editor/tool-handle.ts) for a scene with inverse kinematics, the
 * arm's and the KUKA's (robot-scene.ts). Each step turns the joints by
 * stepToward, below.
 */
const robotics: EditorModule = {
  name: 'robotics',
  toolDrag(scene) {
    const ik = (scene as { ik?: IkSolver }).ik
    if (!ik) return null
    return {
      tool: () => ik.eePosition(),
      joints: () => ik.getJoints(),
      step: (target, rest) => stepToward(ik, target, rest),
    } satisfies ToolDrag
  },
}

export default robotics

/** the farthest the tool aims in one step (m): a flick takes a few frames, each turning the joints a little */
const MAX_STEP = 0.03
/** a step that brings the tool less nearer than this (m) isn't taken */
const PROGRESS = 0.0001
/** the solve's own tolerance (m); nearer than twice this, there is no step to take */
const SOLVE_TOLERANCE = 0.0005
/** how near the elbow may come to straight (rad), from the side it is bent */
const BEND = 0.03
/** how far a joint is turned to try again from a straight arm (rad) */
const NUDGE = 0.05
/** how strongly the spare joints lean back toward the pose the drag began with, per iteration */
const REST_GAIN = 0.05

/**
 * One step of the tool toward `target` by inverse kinematics, from where the
 * robot is now: the joints the step takes it to, and how far the tool then is
 * from the target (m); null, the robot as it was, if no step gets nearer.
 *
 * Each step aims a few centimetres at most toward the pointer, so the joints
 * turn a little at a time, and the elbow is held bent the way it is (never
 * across straight, nor nearer straight than BEND): the solve may not turn it
 * past that. Past the edge of reach the solve can't take the tool outward, so
 * it takes it sideways, toward the pointer's direction: the tool slides along
 * the edge. An arm stretched straight can't tell which way to bend: from
 * there it tries again from each joint turned a little, the elbow first.
 *
 * A joint at its stop steps aside, and the others take the tool on. `rest`
 * (the pose before the author began dragging): the joints the tool doesn't
 * need, as the KUKA's wrist, lean back toward it, so dragging out and back
 * comes back to it; a few iterations without the lean finish each step.
 */
export function stepToward(
  ik: Pick<IkSolver, 'getJoints' | 'setJoints' | 'eePosition' | 'solve' | 'fk' | 'elbow'>,
  target: THREE.Vector3,
  rest?: Record<string, number>,
): { joints: Record<string, number>; left: number } | null {
  const before = ik.getJoints()
  const from = ik.eePosition()
  const was = from.distanceTo(target)
  // there; finer moves add up first (from below the solve's tolerance, a step could only come by
  // turning a joint off a straight arm, and creeping would walk a spare joint, as the KUKA's wrist)
  if (was <= 2 * SOLVE_TOLERANCE) return null
  const limits = elbowLimits(ik.elbow, before)
  const solve = (start: Record<string, number>, goal: THREE.Vector3) => {
    ik.setJoints(start)
    const aim = from.clone().add(goal.clone().sub(from).clampLength(0, MAX_STEP))
    const options = { tolerance: SOLVE_TOLERANCE, stopsAside: true, ...(limits ? { limits } : {}) }
    let joints = ik.solve(aim, { ...options, iterations: 12, ...(rest ? { rest, restGain: REST_GAIN } : {}) })
    // a few more without the lean, so it never leaves the tool short of the aim
    if (rest) joints = ik.solve(aim, { ...options, iterations: 4 })
    return { joints, at: ik.eePosition() }
  }
  let step: { joints: Record<string, number>; left: number } | null = null
  const first = solve(before, target)
  if (first.at.distanceTo(target) < was - PROGRESS) step = { joints: first.joints, left: first.at.distanceTo(target) }
  // a straight arm: from each joint turned a little, the elbow first, away from straight
  if (!step && first.at.distanceTo(from) < PROGRESS) {
    for (const [name, nudge] of nudges(before, ik.elbow)) {
      const start = { ...before, [name]: before[name] + nudge }
      if (ik.fk(start).distanceTo(from) < 1e-6) continue // a joint that doesn't move the tool
      const tried = solve(start, target)
      const left = tried.at.distanceTo(target)
      if (left < was - PROGRESS) {
        step = { joints: tried.joints, left }
        break
      }
    }
  }
  ik.setJoints(step ? step.joints : before)
  return step
}

/** the elbow's bounds for a solve: on the side it is bent, no nearer straight than BEND, or than it is */
function elbowLimits(elbow: IkSolver['elbow'], before: Record<string, number>): Record<string, [number, number]> | undefined {
  if (!elbow || before[elbow.joint] === undefined) return undefined
  const bent = before[elbow.joint] - elbow.straight
  if (Math.abs(bent) < 1e-9) return undefined
  const least = Math.min(BEND, Math.abs(bent))
  return { [elbow.joint]: bent > 0 ? [elbow.straight + least, Infinity] : [-Infinity, elbow.straight - least] }
}

/** the joints to turn a little to get off a straight arm: the elbow first, away from straight */
function nudges(before: Record<string, number>, elbow: IkSolver['elbow']): Array<[string, number]> {
  const out: Array<[string, number]> = []
  if (elbow && before[elbow.joint] !== undefined) {
    const bent = before[elbow.joint] - elbow.straight
    if (Math.abs(bent) > 1e-9) out.push([elbow.joint, Math.sign(bent) * NUDGE])
    else out.push([elbow.joint, NUDGE], [elbow.joint, -NUDGE])
  }
  for (const name of Object.keys(before)) if (name !== elbow?.joint) out.push([name, NUDGE], [name, -NUDGE])
  return out
}
