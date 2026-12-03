import type { TimeScaling } from '../time-scaling'

/**
 * The timing of a trajectory's playback (docs/robotics.md), as plain functions
 * of their state so they can be tested on their own.
 */

/** `control: time`: the normalized time u ∈ [0, 1] the transport runs, its direction, and the dwell left at an end */
export interface TimeClock {
  time: number
  dir: 1 | -1
  dwell: number
}

/** ping-pong the normalized time u ∈ [0,1] with a dwell at each end (time mode) */
export function advanceTime(clock: TimeClock, dt: number, duration: number, dwell: number): void {
  if (clock.dwell > 0) {
    clock.dwell -= dt
    return
  }
  clock.time += (clock.dir * dt) / duration
  if (clock.time >= 1) {
    clock.time = 1
    clock.dir = -1
    clock.dwell = dwell
  } else if (clock.time <= 0) {
    clock.time = 0
    clock.dir = 1
    clock.dwell = dwell
  }
}

/** whether `c` falls in one of pingPong's dwells, where it holds an end and the joints rest */
export function inDwell(c: number, duration: number, dwell: number): boolean {
  return c < dwell || (c >= dwell + duration && c < 2 * dwell + duration)
}

/** pingPong's normalized time u ∈ [0, 1] along the leg at `c`: 0 and 1 in the dwells, from 1 back to 0 on the reverse leg */
export function legTime(c: number, duration: number, dwell: number): number {
  if (c < dwell) return 0
  if (c < dwell + duration) return (c - dwell) / duration
  if (c < 2 * dwell + duration) return 1
  return (2 * (dwell + duration) - c) / duration
}

/** ping-pong s(t) for one profile: hold q₀, forward leg, hold q_f, reverse leg */
export function pingPong(prof: TimeScaling, c: number, duration: number, dwell: number): { s: number; v: number } {
  if (c < dwell) return { s: 0, v: 0 }
  if (c < dwell + duration) {
    const smp = prof(c - dwell, duration)
    return { s: smp.s, v: smp.v }
  }
  if (c < 2 * dwell + duration) return { s: 1, v: 0 }
  const smp = prof(2 * (dwell + duration) - c, duration)
  return { s: smp.s, v: -smp.v }
}
