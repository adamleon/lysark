import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Features } from '../../engine/features'
import { MotionSystem, PidChannel } from '../../engine/motion-system'
import { PID } from '../../engine/pid'
import type { SceneInstance } from '../../engine/scene-types'
import type { CompiledSlide } from '../../engine/slide-types'
import type { TrajectorySpec } from '../types'
import { createIkSolver } from '../ik'
import { armChain } from '../ik-test-chain'
import { PROFILES } from '../time-scaling'
import { createTrajectory } from './feature'
import { advanceTime, inDwell, legTime, pingPong } from './playback'
import { computeJointSamples, jointLabel } from './samples'

vi.mock('../../theme', () => ({ themeColor: () => '#808080' }))

const channel = (x0 = 0) => new PidChannel({ x0, pid: new PID({ kp: 12, ki: 0, kd: 2.5, outMin: -50, outMax: 50 }) })
const spec = (over: Partial<TrajectorySpec> = {}): TrajectorySpec => ({
  from: { joint1: -1, joint2: 0.2 },
  to: { joint1: 1, joint2: 0.2 },
  control: 'auto',
  space: 'joint',
  trace: [],
  profile: 'cubic',
  duration: 1,
  dwell: 0.5,
  ...over,
})
const slide = (trajectory?: TrajectorySpec) => ({ id: 's', scene: 'arm', trajectory }) as unknown as CompiledSlide

describe('playback timing', () => {
  it('pingPong holds q₀, runs the profile, holds q_f, and runs it back', () => {
    const cubic = PROFILES.cubic
    expect(pingPong(cubic, 0.2, 1, 0.5)).toEqual({ s: 0, v: 0 })
    expect(pingPong(cubic, 1, 1, 0.5).s).toBeCloseTo(0.5) // halfway through the forward leg
    expect(pingPong(cubic, 1.7, 1, 0.5)).toEqual({ s: 1, v: 0 })
    const back = pingPong(cubic, 2.5, 1, 0.5) // halfway back
    expect(back.s).toBeCloseTo(0.5)
    expect(back.v).toBeLessThan(0)
    expect([0.2, 1, 1.7, 2.5].map((c) => inDwell(c, 1, 0.5))).toEqual([true, false, true, false])
    expect([0, 0.5, 1].map((c) => inDwell(c, 1, 0))).toEqual([false, false, false]) // no dwell: never
    expect([0.2, 0.75, 1.7, 2.75].map((c) => legTime(c, 1, 0.5))).toEqual([0, 0.25, 1, 0.25]) // at q₀, out, at q_f, back
    for (const c of [0.75, 2.75]) expect(cubic(legTime(c, 1, 0.5), 1).s).toBeCloseTo(pingPong(cubic, c, 1, 0.5).s) // s is the profile at that time
  })

  it('advanceTime runs u from 0 to 1 and back, dwelling at each end', () => {
    const clock = { time: 0, dir: 1 as 1 | -1, dwell: 0 }
    advanceTime(clock, 0.5, 2, 0.3)
    expect(clock).toEqual({ time: 0.25, dir: 1, dwell: 0 })
    advanceTime(clock, 2, 2, 0.3)
    expect(clock).toEqual({ time: 1, dir: -1, dwell: 0.3 })
    advanceTime(clock, 0.2, 2, 0.3) // dwelling
    expect(clock.time).toBe(1)
    expect(clock.dwell).toBeCloseTo(0.1)
  })
})

describe('joint samples', () => {
  const ik = () => createIkSolver(armChain('roll'), ['joint1', 'joint2', 'joint3', 'joint4'], 'tool')

  it('are straight lines in joint space, and leave out a joint that doesn\'t move', () => {
    const { s, series } = computeJointSamples(spec(), null)
    expect(s).toHaveLength(37)
    expect(series.map((x) => x.label)).toEqual(['q1'])
    expect(series[0].values[18]).toBeCloseTo(0)
    expect(jointLabel('joint_6')).toBe('q6')
    expect(jointLabel('swing')).toBe('swing')
  })

  it('follow the IK in task space, and leave the robot as they found it', () => {
    const solver = ik()
    solver.setJoints({ joint1: 0.3, joint2: 0.1, joint3: 0.2, joint4: 0 })
    const before = solver.getJoints()
    const task = spec({ space: 'task', from: { joint1: -0.5, joint2: 0.3, joint3: 0.6 }, to: { joint1: 0.5, joint2: 0.6, joint3: 0.2 } })
    const { series } = computeJointSamples(task, solver)
    expect(series.length).toBeGreaterThan(0)
    expect(solver.getJoints()).toEqual(before)
  })
})

describe('the trajectory feature', () => {
  function setup(trajectory: TrajectorySpec, channels: Record<string, PidChannel>, printing = false) {
    const world = new THREE.Group()
    const { feature, state } = createTrajectory(world, printing)
    const scene = { channels } as unknown as SceneInstance
    feature.start!({ slide: slide(trajectory), scene, boundary: false, now: 0 })
    return { feature, state, world }
  }

  it('eases to q₀ first, and plays once every joint is there, or after 3 s', () => {
    const channels = { joint1: channel(0), joint2: channel(0.2) }
    const { feature } = setup(spec(), channels)
    expect(channels.joint1.setpoint).toBe(-1) // eases to q₀ under PID
    feature.frame!(1000, 0)
    expect(channels.joint1.playback).toBeNull() // not there yet
    channels.joint1.x = -0.99
    channels.joint1.v = 0.01
    feature.frame!(1100, 0)
    expect(channels.joint1.playback).toEqual({ x: -1, v: 0 }) // armed: auto, in the dwell at q₀
    const late = { joint1: channel(0), joint2: channel(0.2) }
    const second = setup(spec(), late)
    second.feature.frame!(2999, 0)
    expect(late.joint1.playback).toBeNull()
    second.feature.frame!(3000, 0)
    expect(late.joint1.playback).not.toBeNull()
  })

  it('moves the joints along the profile (auto), with the path widget (slider), or with the transport (time)', () => {
    const channels = () => ({ joint1: channel(-1), joint2: channel(0.2) })
    const auto = channels()
    const a = setup(spec(), auto)
    a.feature.frame!(0, 0) // armed at once: the joints are at q₀
    a.feature.frame!(1000, 0) // 0.5 s into the forward leg of 1 s: s = 0.5
    expect(auto.joint1.playback!.x).toBeCloseTo(0)
    expect(a.state.s).toBeCloseTo(0.5)

    const slid = channels()
    const b = setup(spec({ control: 'slider' }), slid)
    b.state.s = 0.75
    b.feature.frame!(0, 0)
    expect(slid.joint1.playback).toEqual({ x: 0.5, v: 0 })

    const timed = { ...channels(), ghost_joint1: channel(-1), ghost_joint2: channel(0.2) }
    const c = setup(spec({ control: 'time', compare: 'quintic' }), timed)
    c.feature.frame!(0, 0) // armed: the time starts in the dwell at q₀
    expect(c.state.dwell).toBe(0.5)
    expect(timed.joint1.playback).toEqual({ x: -1, v: 0 })
    c.state.dwell = 0
    c.feature.frame!(100, 0) // dt 0.1 s of a 1 s leg
    expect(c.state.time).toBeCloseTo(0.1)
    expect(timed.ghost_joint1.playback).not.toBeNull()
    c.state.running = false
    c.feature.frame!(200, 0)
    expect(c.state.time).toBeCloseTo(0.1)
  })

  it("runs the leg's time under `auto` too, which the curve's and the comparison's markers show", () => {
    const channels = { joint1: channel(-1), joint2: channel(0.2) }
    const { feature, state } = setup(spec({ dwell: 0.5 }), channels) // auto, a 1 s leg
    const seen = [0, 200, 1250, 1700, 2750].map((now) => {
      feature.frame!(now, 0) // armed at once: the joints are at q₀
      return { time: state.time, s: state.s }
    })
    expect(seen.map((at) => at.time)).toEqual([0, 0, 0.75, 1, 0.25]) // at q₀, its dwell, out, at q_f, back
    for (const at of seen) expect(at.s).toBeCloseTo(PROFILES.cubic(at.time, 1).s) // the robot is at the profile's s of that time
    expect(state.s).not.toBeCloseTo(state.time) // and that isn't the time: a marker over time at s would lag it
  })

  it("gives the joints graph's marker the path parameter under `time` too", () => {
    const channels = { joint1: channel(-1), joint2: channel(0.2) }
    const { feature, state } = setup(spec({ control: 'time', dwell: 0 }), channels)
    for (const now of [0, 100, 200, 300]) feature.frame!(now, 0) // armed at q₀, then 0.3 s of a 1 s leg
    expect(state.time).toBeCloseTo(0.3)
    expect(state.s).toBeCloseTo(PROFILES.cubic(0.3, 1).s)
    expect(channels.joint1.playback!.x).toBeCloseTo(-1 + 2 * state.s)
    state.running = false
    state.time = 0.75 // the transport scrubbed
    feature.frame!(400, 0)
    expect(state.s).toBeCloseTo(PROFILES.cubic(0.75, 1).s)
  })

  it('is moving while it plays, and not while easing, in a dwell, on the path widget or paused', () => {
    const channels = () => ({ joint1: channel(-1), joint2: channel(0.2) })
    const auto = setup(spec(), channels())
    expect(auto.feature.moving!()).toBe(false)
    auto.feature.frame!(0, 0) // armed, in the dwell at q₀
    expect(auto.feature.moving!()).toBe(false)
    auto.feature.frame!(1000, 0) // half way through the leg
    expect(auto.feature.moving!()).toBe(true)
    auto.feature.frame!(1700, 0) // in the dwell at q_f
    expect(auto.feature.moving!()).toBe(false)
    auto.feature.frame!(2500, 0) // half way back
    expect(auto.feature.moving!()).toBe(true)
    auto.feature.stop!()
    expect(auto.feature.moving!()).toBe(false)

    const easing = setup(spec(), { joint1: channel(0), joint2: channel(0.2) })
    easing.feature.frame!(100, 0) // not at q₀ yet
    expect(easing.feature.moving!()).toBe(false)

    const slid = setup(spec({ control: 'slider' }), channels())
    slid.state.s = 0.5
    slid.feature.frame!(0, 0)
    expect(slid.feature.moving!()).toBe(false)

    const timed = setup(spec({ control: 'time', dwell: 0 }), channels())
    timed.feature.frame!(0, 0) // armed at q₀
    expect(timed.feature.moving!()).toBe(false)
    timed.feature.frame!(100, 0)
    expect(timed.feature.moving!()).toBe(true)
    timed.state.running = false // the transport paused
    timed.feature.frame!(200, 0)
    expect(timed.feature.moving!()).toBe(false)
  })

  it('holds the end of the leg in the PDF under `auto` and `time`, from the first frame, and leaves `slider` to the path widget', () => {
    for (const control of ['auto', 'time'] as const) {
      for (const dwell of [0, 0.5, 0.7]) {
        // not at q₀: in the PDF it doesn't ease there first
        const channels = { joint1: channel(0), joint2: channel(0.2), ghost_joint1: channel(0), ghost_joint2: channel(0.2) }
        const { feature, state } = setup(spec({ control, dwell, compare: 'quintic' }), channels, true)
        for (const now of [0, 700, 1234, 2600]) {
          feature.frame!(now, 0)
          const at = `${control}, dwell ${dwell}, at ${now} ms`
          expect(channels.joint1.playback, at).toEqual({ x: 1, v: 0 })
          expect(channels.ghost_joint1.playback, at).toEqual({ x: 1, v: 0 }) // both robots meet at the end
          expect(state.s, at).toBe(1)
          expect(state.time, at).toBe(1)
          expect(feature.moving!(), at).toBe(false)
        }
        // and leaving the slide releases the joints as on screen: their setpoints are still q₀
        expect(channels.joint1.setpoint).toBe(-1)
        feature.stop!()
        expect(channels.joint1.playback).toBeNull()
      }
    }
    const slid = { joint1: channel(-1), joint2: channel(0.2) }
    const b = setup(spec({ control: 'slider' }), slid, true)
    b.state.s = 0.25
    b.feature.frame!(0, 0)
    expect(slid.joint1.playback).toEqual({ x: -0.5, v: 0 })
    expect(b.state.time).toBe(0)
  })

  it('releases the joints and takes the traces away when the slide is left', () => {
    const channels = { joint1: channel(-1), joint2: channel(0.2) }
    const { feature, world, state } = setup(spec(), channels)
    feature.frame!(0, 0)
    expect(channels.joint1.playback).not.toBeNull()
    expect(state.samples).not.toBeNull()
    feature.stop!()
    expect(channels.joint1.playback).toBeNull()
    expect(state.samples).toBeNull()
    expect(world.getObjectByName('trace-layer')!.children).toHaveLength(0)
    feature.frame!(500, 0)
    expect(channels.joint1.playback).toBeNull()
  })

  it('draws both traces with the scene\'s IK, and does nothing on a slide without a trajectory', () => {
    const solver = createIkSolver(armChain('roll'), ['joint1', 'joint2', 'joint3', 'joint4'], 'tool')
    const channels = { joint1: channel(-1), joint2: channel(0.2) }
    const world = new THREE.Group()
    const { feature } = createTrajectory(world)
    const scene = { channels, ik: solver } as unknown as SceneInstance
    feature.start!({ slide: slide(spec({ trace: ['joint', 'task'] })), scene, boundary: false, now: 0 })
    expect(world.getObjectByName('trace-layer')!.children).toHaveLength(2)
    feature.stop!()
    feature.start!({ slide: slide(), scene, boundary: false, now: 0 })
    feature.frame!(0, 0)
    expect(channels.joint1.playback).toBeNull()
  })
})

describe("a trajectory slide's labels", () => {
  /**
   * A slide's 6 s at 60 frames a second, as src/main.ts runs them: the trajectory, the motion,
   * a camera that arrives after 0.3 s, and the labels. When (ms) the labels are first told the
   * view is still, and when the motion first settled, as the PDF export waits for it; null for never.
   */
  function run(trajectory: TrajectorySpec, paused = false, printing = false) {
    let now = 0
    const motion = new MotionSystem()
    const channels = { joint1: motion.add('joint1', channel(-1)), joint2: motion.add('joint2', channel(0.2)) }
    const features = new Features({ wake: () => undefined, now: () => now })
    const { feature, state } = createTrajectory(new THREE.Group(), printing)
    let still: number | null = null
    features.add({ name: 'camera', settling: () => now < 300 })
    features.add({ name: 'anchored', afterRender: (at, view) => void (view && still === null && (still = at)) })
    features.add(feature)
    features.enter(slide(trajectory), { channels } as unknown as SceneInstance, false)
    if (paused) state.running = false
    let settled: number | null = null
    for (; now <= 6000; now += 1000 / 60) {
      features.frame(now, 1 / 60)
      motion.step(1 / 60)
      if (motion.settled() && settled === null) settled = now
      features.afterRender(now, motion.settled())
    }
    return { still, settled }
  }

  it('show once the camera has arrived when the playback never rests, as on an idle slide', () => {
    for (const control of ['auto', 'time'] as const) {
      const { still, settled } = run(spec({ control, dwell: 0 }))
      expect(settled, control).toBeNull() // the motion never settles, and the PDF export waits its longest
      expect(still, control).toBeGreaterThanOrEqual(300)
      expect(still, control).toBeLessThan(350)
    }
  })

  it('show once the motion settles, as before, when it rests in a dwell or paused', () => {
    for (const { trajectory, paused } of [
      { trajectory: spec({ dwell: 0.5 }), paused: false },
      { trajectory: spec({ control: 'time', dwell: 0.5 }), paused: false },
      { trajectory: spec({ control: 'time', dwell: 0 }), paused: true },
      { trajectory: spec({ control: 'slider' }), paused: false },
    ]) {
      const { still, settled } = run(trajectory, paused)
      expect(settled, trajectory.control).not.toBeNull()
      expect(still, trajectory.control).toBe(settled)
    }
  })

  it('show in the PDF once the motion settles at the held end, also without a dwell', () => {
    for (const control of ['auto', 'time'] as const) {
      const { still, settled } = run(spec({ control, dwell: 0 }), false, true)
      expect(settled, control).not.toBeNull() // so the export doesn't wait its 4 s
      expect(settled!, control).toBeLessThan(500)
      expect(still, control).toBe(settled)
    }
  })
})
