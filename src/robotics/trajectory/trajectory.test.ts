import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { PidChannel } from '../../engine/motion-system'
import { PID } from '../../engine/pid'
import type { SceneInstance } from '../../engine/scene-types'
import type { CompiledSlide } from '../../engine/slide-types'
import type { TrajectorySpec } from '../types'
import { createIkSolver } from '../ik'
import { armChain } from '../ik-test-chain'
import { PROFILES } from '../time-scaling'
import { createTrajectory } from './feature'
import { advanceTime, pingPong } from './playback'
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
  function setup(trajectory: TrajectorySpec, channels: Record<string, PidChannel>) {
    const world = new THREE.Group()
    const { feature, state } = createTrajectory(world)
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
