import type { TrajectorySpec } from '../../engine/slide-types'
import type { IkSolver } from '../ik'
import type { JointSeries } from '../widgets/joints-graph'

/** a joint whose values span less than this (rad) is left out of the graph: it doesn't move */
export const JOINT_MOVE_EPS = 0.05

/** joint_3 → q3 */
export function jointLabel(name: string): string {
  const m = /(\d+)$/.exec(name)
  return m ? `q${m[1]}` : name
}

/** sample the joint-value curves q(s): PTP analytic (straight), Lin via IK (curved) */
export function computeJointSamples(spec: TrajectorySpec, ik: IkSolver | null): { s: number[]; series: JointSeries[] } {
  const names = Object.keys(spec.from)
  const STEPS = 36
  const sArr: number[] = []
  const raw: Record<string, number[]> = {}
  for (const n of names) raw[n] = []

  if (spec.space === 'task' && ik) {
    const xA = ik.fk(spec.from)
    const xB = ik.fk(spec.to)
    const live = ik.getJoints()
    ik.setJoints(spec.from) // warm-start the sweep at q₀
    for (let i = 0; i <= STEPS; i++) {
      const s = i / STEPS
      sArr.push(s)
      const q = ik.solve(xA.clone().lerp(xB, s), { iterations: 20 })
      // own keys: a name that is no joint (misspelled, or one every JavaScript object has, as
      // constructor) has no values, a gap in the graph, and the other joints are still drawn
      for (const n of names) raw[n].push((Object.hasOwn(q, n) ? q[n] : undefined) as number)
    }
    ik.setJoints(live) // leave the robot as we found it
  } else {
    for (let i = 0; i <= STEPS; i++) {
      const s = i / STEPS
      sArr.push(s)
      for (const n of names) raw[n].push(spec.from[n] + s * (spec.to[n] - spec.from[n]))
    }
  }

  // only the joints that actually move (drop the constant ones)
  const series: JointSeries[] = []
  for (const n of names) {
    const vals = raw[n]
    if (Math.max(...vals) - Math.min(...vals) < JOINT_MOVE_EPS) continue
    series.push({ label: jointLabel(n), values: vals })
  }
  return { s: sArr, series }
}
