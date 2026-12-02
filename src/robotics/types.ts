import type { ProfileName } from './time-scaling'

/**
 * What robotics adds to a compiled slide (docs/registries.md): its six
 * widgets' specs, and a slide's `trajectory:`. Its compile half makes them
 * (compile.ts), its page half reads them (runtime.ts). They join the engine's
 * types by declaration merging (below), so general code has their exact types
 * without importing robotics.
 */

/**
 * A static plot of a time-scaling profile s(t) and its derivatives over the
 * normalized domain τ ∈ [0,1] (trajectory-planning lecture). Unlike the live
 * `plot` widget it binds to no channel — it draws the analytic curves so the
 * cubic's nonzero-endpoint acceleration and the quintic's zero-endpoint
 * acceleration are directly comparable. A marker tracks the robot's live phase.
 */
export interface CurveWidgetSpec {
  type: 'curve'
  /** which time-scaling to plot */
  profile: ProfileName
  /** which curves to draw: position s, velocity ṡ, acceleration s̈ (default all) */
  show: ('s' | 'v' | 'a')[]
  label?: string
}

/**
 * The manual path-parameter slider (trajectory-planning lecture): a slider s ∈
 * [0,1] that scrubs the whole robot along the slide's trajectory path q(s) =
 * q₀ + s·(q_f − q₀). Used on the "bane" slide to show a path as pure geometry —
 * no time. Requires a `trajectory` with `control: slider`.
 */
export interface PathWidgetSpec {
  type: 'path'
  label?: string
}

/**
 * A two-state toggle (trajectory-planning lecture): swaps which of the two
 * overlaid robots on a comparison slide is drawn solid vs. ghost. `labels` names
 * the two so the button can read "Fremhevet: <name>".
 */
export interface ToggleWidgetSpec {
  type: 'toggle'
  /** the two robots/profiles, in order (index 0 solid by default) */
  labels: [string, string]
  label?: string
}

/**
 * Transport control for a `control: time` trajectory: a Run/Pause button plus a
 * normalized-time slider. Running loops the motion; dragging the slider pauses
 * and scrubs. Both write the shared time the graph marker reads.
 */
export interface TransportWidgetSpec {
  type: 'transport'
  label?: string
}

/**
 * Comparison plot: one selectable quantity (position s, velocity ṡ, or
 * acceleration s̈) drawn for TWO time-scaling profiles at once, over normalized
 * time τ ∈ [0,1], on a shared scale. A marker tracks the robots' live time.
 */
export interface CompareWidgetSpec {
  type: 'compare'
  /** the two profiles to overlay */
  profiles: [ProfileName, ProfileName]
  /** legend names for the two profiles */
  labels: [string, string]
  /** selectable quantities (default all three) */
  quantities: ('s' | 'v' | 'a')[]
  label?: string
}

/**
 * Plot of the driven joints' values vs. the path parameter s (PTP/Lin slides).
 * The curves are computed from the trajectory: PTP (joint space) gives straight
 * lines; Lin (task space, IK) gives curved ones — the joint-space counterpart of
 * the traced tool paths. A marker tracks the live s.
 */
export interface JointGraphWidgetSpec {
  type: 'jointgraph'
  label?: string
}

/**
 * Kinematic path playback (trajectory-planning lecture): move the whole robot
 * from configuration q₀ (`from`) to q_f (`to`) along one shared path parameter
 * s, driving every listed joint by q(s) = from + s·(to − from). Each joint
 * replays the position EXACTLY (PidChannel.playback), so the robot's motion is
 * the geometry/curve on screen.
 *
 * `control: auto` advances s = s(t) along the time-scaling `profile`,
 * ping-ponging with a dwell at each end (the cubic/quintic slides).
 * `control: slider` leaves s to a manual `path` widget (the geometry-only
 * "bane" slide) — `profile`/`duration` are then unused.
 */
export interface TrajectorySpec {
  /** joint → value at s=0 (q₀); every key must also appear in `to` */
  from: Record<string, number>
  /** joint → value at s=1 (q_f) */
  to: Record<string, number>
  /**
   * `auto` loops s(t); `slider` exposes a manual path-parameter widget; `time`
   * exposes a transport (run/pause + normalized-time scrub) driving both robots
   * and the comparison graph on one clock.
   */
  control: 'auto' | 'slider' | 'time'
  /**
   * Where the straight line lives. `joint` (default) is PTP/MoveJ — linear in
   * joint space, so the tool traces a curve. `task` is Lin/MoveL — the tool goes
   * straight in task space, joints solved by IK each step (needs a scene with `ik`).
   */
  space: 'joint' | 'task'
  /**
   * Reference paths to draw for contrast: 'joint' = the curved PTP tool path,
   * 'task' = the straight Lin line. Both are computed from the scene's FK.
   */
  trace: ('joint' | 'task')[]
  profile: ProfileName
  /**
   * Second profile run simultaneously on a parallel "ghost" robot (agilus-duo
   * comparison slide). Drives channels `ghost_<joint>` on the same clock, so the
   * two robots share q₀/q_f but differ in timing. Undefined = single robot.
   */
  compare?: ProfileName
  /** seconds for one q₀→q_f leg (auto mode) */
  duration: number
  /** seconds held at each end before reversing (auto mode) */
  dwell: number
}

declare module '../engine/slide-types' {
  interface WidgetSpecs {
    curve: CurveWidgetSpec
    path: PathWidgetSpec
    toggle: ToggleWidgetSpec
    transport: TransportWidgetSpec
    compare: CompareWidgetSpec
    jointgraph: JointGraphWidgetSpec
  }

  interface CompiledSlide {
    /** kinematic path playback, the whole robot from one pose to another (docs/robotics.md); scene slides only */
    trajectory?: TrajectorySpec
  }
}
