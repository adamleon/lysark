import { channelNamed, type Feature, type PidChannel, type SceneInstance, type SlideEntry, THREE } from '../../api'
import type { TrajectorySpec } from '../types'
import type { IkSolver } from '../ik'
import type { RobotScene } from '../robot-scene'
import { PROFILES, type ProfileName, type TimeScaling } from '../time-scaling'
import type { JointSeries } from '../widgets/joints-graph'
import { advanceTime, inDwell, legTime, pingPong, type TimeClock } from './playback'
import { computeJointSamples } from './samples'
import { createTraces } from './traces'

/**
 * A slide's `trajectory:`, a feature (src/engine/features.ts, docs/robotics.md):
 * kinematic path playback, moving the WHOLE robot from q₀ to q_f along one
 * shared path parameter s. Every listed joint replays q(s) = from + s·(to − from)
 * EXACTLY via PidChannel.playback (no PID lag), so the robot's motion is the
 * geometry/curve on screen. `auto` advances s = s(t) along the profile
 * (ping-pong + dwell); `slider` leaves s to the path widget; `time` runs a
 * normalized time the transport drives, through each profile. `space: task`
 * moves the tool along the straight line instead, by the scene's IK.
 *
 * On entering a slide the robot eases to q₀ under its PID first, and the
 * playback starts once it is there (or after 3 s). Leaving the slide releases
 * the joints and takes the traces away.
 *
 * It is `moving` while its playback moves the joints, between its dwells: the
 * motion doesn't settle then, so the labels show once the camera has arrived,
 * as on an idle slide. A trajectory without a dwell (`dwell: 0`) never rests,
 * and the motion never settles on it. In a dwell, on the path widget and while
 * the transport is paused it rests, and the labels wait for the motion to
 * settle, as everywhere else.
 *
 * In the PDF (`printing`, src/engine/modules.ts) `auto` and `time` hold the end
 * of the forward leg from the slide's first frame: s and the time at 1, every
 * track's joints at `to`, at rest. A looping playback would otherwise be
 * photographed wherever its loop happened to be, and the picture would change
 * from one export to the next. `slider` stays where the path widget puts it.
 */

/** what the trajectory's widgets read and drive (./widgets.ts) */
export interface TrajectoryState extends TimeClock {
  /** the path parameter s: the joints graph's marker shows it (its plot is over s); the playback sets it (`auto`, `time`), the path widget does (`slider`) */
  s: number
  /**
   * the normalized time u ∈ [0, 1] along the leg: the transport runs it under
   * `time`, the playback sets it under `auto`, and `slider` has none (it stays
   * at 0). The curve's and the comparison's markers show it (their plots are over time)
   */
  time: number
  /** which robot the comparison toggle shows solid; back to the first on entering any slide */
  solid: number
  /** `control: time`: whether the transport runs the time (`time` in TimeClock) */
  running: boolean
  /** precomputed joint-value curves q(s) for the joint-space graph (PTP/Lin) */
  samples: { s: number[]; series: JointSeries[] } | null
}

interface TrajJoint {
  ch: PidChannel
  name: string
  from: number
  to: number
}
// a track = one profile driving one set of channels; a comparison slide runs two
// (primary on `joint_*`, `compare` on `ghost_joint_*`, agilus-duo's two robots)
// on the same clock
interface TrajTrack {
  prof: TimeScaling
  joints: TrajJoint[]
}

function applyTrack(track: TrajTrack, s: number, sVel: number): void {
  for (const j of track.joints) {
    const span = j.to - j.from
    j.ch.playback = { x: j.from + s * span, v: sVel * span }
  }
}

function buildTrack(spec: TrajectorySpec, scene: SceneInstance, profileName: ProfileName, chanKey: (joint: string) => string): TrajTrack {
  const joints: TrajJoint[] = []
  for (const name of Object.keys(spec.from)) {
    const ch = channelNamed(scene.channels, chanKey(name))
    if (!ch) {
      console.warn(`trajectory: unknown channel '${chanKey(name)}'`)
      continue
    }
    joints.push({ ch, name, from: spec.from[name], to: spec.to[name] })
  }
  return { prof: PROFILES[profileName], joints }
}

export function createTrajectory(world: THREE.Object3D, printing = false): { feature: Feature; state: TrajectoryState } {
  const traces = createTraces(world)
  const state: TrajectoryState = { s: 0, solid: 0, time: 0, dir: 1, dwell: 0, running: true, samples: null }
  let spec: TrajectorySpec | null = null
  let tracks: TrajTrack[] = []
  let armed = false // engaged only after PID has eased the robot(s) to q₀
  let moves = false // the playback moves the joints this frame: not resting in a dwell or paused
  let armStart = 0
  let t0 = 0
  let lastNow = 0
  // task-space (Lin) driving: solve IK toward a point on the straight line each frame
  let ik: IkSolver | null = null
  const taskA = new THREE.Vector3()
  const taskB = new THREE.Vector3()

  /** Lin/MoveL: place the tool at fraction s along the straight line, joints via IK */
  function applyTaskIk(s: number): void {
    if (!ik) return
    const target = taskA.clone().lerp(taskB, s)
    const solution = ik.solve(target, { iterations: 15 })
    for (const track of tracks) {
      for (const j of track.joints) {
        j.ch.playback = { x: solution[j.name] ?? j.from + s * (j.to - j.from), v: 0 }
      }
    }
  }

  function start({ slide, scene, now }: SlideEntry): void {
    // the widgets' state starts afresh on every slide, also one without a
    // trajectory: a toggle or a path widget there doesn't start with what the
    // last trajectory slide left
    state.s = 0
    state.solid = 0
    state.running = true // `time` slides auto-play on entry; the transport can pause
    state.time = 0
    state.dir = 1
    state.dwell = 0
    // and a two-robot scene shows the first robot solid, the choice the toggle starts with,
    // also on a slide without a toggle
    ;(scene as RobotScene | null)?.setSolid?.(0)
    if (!slide.trajectory || !scene) return
    const next = slide.trajectory
    const built: TrajTrack[] = [buildTrack(next, scene, next.profile, (n) => n)]
    if (next.compare) built.push(buildTrack(next, scene, next.compare, (n) => `ghost_${n}`))
    spec = next
    tracks = built

    // task-space (Lin): precompute the straight tool line xA→xB (world) via FK;
    // also used, with FK, to draw the reference paths
    const sceneIk = (scene as RobotScene).ik ?? null
    if (next.space === 'task') {
      if (sceneIk) {
        ik = sceneIk
        taskA.copy(sceneIk.fk(next.from))
        taskB.copy(sceneIk.fk(next.to))
      } else {
        console.warn(`trajectory space:task but scene '${slide.scene}' exposes no ik`)
      }
    }
    traces.draw(next, sceneIk)
    state.samples = computeJointSamples(next, sceneIk)

    // ease to q₀ under PID first (no teleport between poses); kinematic playback
    // engages only once the robot(s) have arrived (frame arms it)
    for (const t of tracks) for (const j of t.joints) j.ch.setpoint = j.from
    armStart = now
  }

  /** release whatever the slide was driving */
  function stop(): void {
    for (const t of tracks) for (const j of t.joints) j.ch.playback = null
    spec = null
    tracks = []
    armed = false
    moves = false
    ik = null
    state.samples = null
    traces.clear()
  }

  // before the motion is stepped: the playback is what the integrator replays this frame
  function frame(now: number): void {
    if (!spec) return
    if (printing && spec.control !== 'slider') {
      // the PDF: the end of the forward leg, held, without easing to q₀ first. In task space
      // too the joints are `to`: the tool line ends at fk(to), so no IK is needed for it
      moves = false
      state.time = 1
      state.s = 1
      for (const t of tracks) applyTrack(t, 1, 0)
      return
    }
    if (!armed) {
      // hold PID control until the robot(s) reach q₀ (or a 3 s fallback), so
      // entry is a smooth move, not a snap
      const atStart = tracks.every((t) => t.joints.every((j) => Math.abs(j.ch.x - j.from) < 0.02 && Math.abs(j.ch.v) < 0.05))
      if (!atStart && (now - armStart) / 1000 < 3) return
      armed = true
      t0 = now
      lastNow = now
    }
    const taskMode = spec.space === 'task' && ik !== null
    if (spec.control === 'slider') {
      // manual scrub: hold at fraction s; the path widget sets it. There is no
      // time here, so it stays at 0, and so do the time plots' markers, unless a
      // transport on the slide scrubs it
      moves = false
      if (taskMode) applyTaskIk(state.s)
      else for (const t of tracks) applyTrack(t, state.s, 0)
      return
    }
    if (spec.control === 'time') {
      // transport-driven: one normalized time u feeds every track through its own
      // profile, so the two robots (and the graph marker) stay in lockstep
      const dt = Math.min(Math.max((now - lastNow) / 1000, 0), 0.1)
      lastNow = now
      const dwelling = state.dwell > 0
      if (state.running) advanceTime(state, dt, spec.duration, spec.dwell)
      // it rests while paused, in a dwell, and at an end (where a dwell starts)
      moves = state.running && !dwelling && state.time > 0 && state.time < 1
      const tReal = state.time * spec.duration
      // the path parameter the joints graph's marker reads: the first track's,
      // as under auto (the curve's marker reads the time itself)
      state.s = tracks[0].prof(tReal, spec.duration).s
      if (taskMode) {
        // Lin: one profile maps u→s, then the tool follows the straight line via IK
        applyTaskIk(state.s)
      } else {
        for (const track of tracks) {
          const smp = track.prof(tReal, spec.duration)
          applyTrack(track, smp.s, state.running ? smp.v * state.dir : 0)
        }
      }
      return
    }
    // auto: each track maps the shared clock through its own profile, so the two
    // robots diverge mid-move and meet at the ends
    const { duration, dwell } = spec
    const cycle = 2 * (dwell + duration)
    const c = ((now - t0) / 1000) % cycle
    moves = !inDwell(c, duration, dwell)
    // the leg's time, for the markers of the plots over time; the transport's
    // clock (dir, dwell) stays unused under auto
    state.time = legTime(c, duration, dwell)
    tracks.forEach((track, i) => {
      const { s, v } = pingPong(track.prof, c, duration, dwell)
      if (i === 0) state.s = s
      applyTrack(track, s, v)
    })
  }

  return { feature: { name: 'trajectory', start, stop, frame, moving: () => moves }, state }
}
