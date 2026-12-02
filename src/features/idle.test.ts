import { afterEach, describe, expect, it, vi } from 'vitest'
import { PidChannel } from '../engine/motion-system'
import { PID } from '../engine/pid'
import type { SceneInstance } from '../engine/scene-types'
import type { CompiledSlide } from '../engine/slide-types'
import { createIdle } from './idle'

const channel = (setpoint: number) => {
  const ch = new PidChannel({ x0: 0, pid: new PID({ kp: 12, ki: 0, kd: 2.5, outMin: -50, outMax: 50 }) })
  ch.setpoint = setpoint
  return ch
}
const scene = (channels: Record<string, PidChannel>) => ({ channels }) as unknown as SceneInstance
const slide = (idle?: CompiledSlide['idle']) => ({ id: 's', idle }) as unknown as CompiledSlide

afterEach(() => vi.restoreAllMocks())

describe('idle', () => {
  it("sweeps each channel around the setpoint the slide's joints gave it, or its center", () => {
    const idle = createIdle()
    const channels = { a: channel(0.4), b: channel(-1) }
    idle.start!({ slide: slide({ a: { amp: 0.5, freq: 0.25, phase: 0 }, b: { amp: 1, freq: 0.5, phase: Math.PI / 2, center: 2 } }), scene: scene(channels), boundary: false, now: 1000 })
    expect(idle.moving!()).toBe(true)
    idle.frame!(1000, 0) // t = 0
    expect(channels.a.setpoint).toBeCloseTo(0.4)
    expect(channels.b.setpoint).toBeCloseTo(3) // center 2 + 1·sin(π/2)
    idle.frame!(2000, 0) // t = 1 s: a at a quarter turn, b at half a turn past its phase
    expect(channels.a.setpoint).toBeCloseTo(0.9)
    expect(channels.b.setpoint).toBeCloseTo(1)
  })

  it('stops where it is, and restores nothing, when the slide is left', () => {
    const idle = createIdle()
    const channels = { a: channel(0) }
    idle.start!({ slide: slide({ a: { amp: 1, freq: 0.25, phase: 0 } }), scene: scene(channels), boundary: false, now: 0 })
    idle.frame!(1000, 0)
    idle.stop!()
    expect(idle.moving!()).toBe(false)
    idle.frame!(1500, 0)
    expect(channels.a.setpoint).toBeCloseTo(1)
  })

  it('does nothing on a slide without idle or without a scene, and warns about a channel the scene hasn\'t', () => {
    const idle = createIdle()
    idle.start!({ slide: slide(), scene: scene({ a: channel(0) }), boundary: false, now: 0 })
    expect(idle.moving!()).toBe(false)
    idle.start!({ slide: slide({ a: { amp: 1, freq: 1, phase: 0 } }), scene: null, boundary: false, now: 0 })
    expect(idle.moving!()).toBe(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    idle.start!({ slide: slide({ nope: { amp: 1, freq: 1, phase: 0 } }), scene: scene({ a: channel(0) }), boundary: false, now: 0 })
    expect(warn).toHaveBeenCalledWith("idle: unknown channel 'nope'")
    idle.frame!(500, 0) // and leaves it out
  })
})
