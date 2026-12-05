import { describe, expect, it } from 'vitest'
import { FrameLoop } from './frame-loop'
import { PRINT_FRAME_MS, PRINT_MAX_MS, PRINT_REST_MS, PrintClock } from './print-clock'

/** a clock whose frames the test runs one at a time, its content in place when `ready` says so */
function stepped(ready: () => boolean = () => true) {
  const queue: Array<() => void> = []
  const clock = new PrintClock({ ready, requestFrame: (callback) => queue.push(callback) })
  /** one frame: its time, and whether its motion stepped */
  const frame = (): { now: number; steps: boolean } => {
    let now = NaN
    clock.requestFrame((at) => (now = at))
    queue.shift()!()
    return { now, steps: clock.stepping }
  }
  return { clock, frame }
}

/** the clock's time after `frames` frames that stepped */
const at = (frames: number) => frames * PRINT_FRAME_MS

const REST_FRAMES = 9 // 0.15 s
const MAX_FRAMES = 240 // 4 s

describe('PrintClock', () => {
  it('counts 0.15 s and 4 s as 9 and 240 frames of 1/60 s', () => {
    expect(Math.round(PRINT_REST_MS / PRINT_FRAME_MS)).toBe(REST_FRAMES)
    expect(Math.round(PRINT_MAX_MS / PRINT_FRAME_MS)).toBe(MAX_FRAMES)
  })

  it('holds before the first slide, its time standing still', () => {
    const { clock, frame } = stepped()
    expect(clock.held).toBe(true)
    expect([frame(), frame()]).toEqual([
      { now: 0, steps: false },
      { now: 0, steps: false },
    ])
    expect(clock.now()).toBe(0)
  })

  it('steps a slide from when its content is in place, its time advancing 1/60 s a frame, and only then', () => {
    let ready = false
    const { clock, frame } = stepped(() => ready)
    clock.enter()
    expect(clock.held).toBe(false)
    // the slide before's content still fades: nothing steps, and no time passes
    expect([frame(), frame()]).toEqual([
      { now: 0, steps: false },
      { now: 0, steps: false },
    ])
    ready = true
    expect([frame(), frame(), frame()]).toEqual([
      { now: at(1), steps: true },
      { now: at(2), steps: true },
      { now: at(3), steps: true },
    ])
    expect(clock.slideMs).toBe(at(3))
    // once in place, it steps though the content changes again (a reveal step doesn't swap)
    ready = false
    expect(frame()).toEqual({ now: at(4), steps: true })
  })

  it('holds once the motion has been settled on the slide for 0.15 s, not before', () => {
    const { clock, frame } = stepped()
    clock.enter()
    for (let k = 1; k < REST_FRAMES; k++) {
      frame()
      clock.stepped(true)
      expect(clock.held, `frame ${k}`).toBe(false)
    }
    frame()
    clock.stepped(true)
    expect(clock.held).toBe(true)
    // and stays there, its time standing still, however many frames come
    expect([frame(), frame()]).toEqual([
      { now: at(REST_FRAMES), steps: false },
      { now: at(REST_FRAMES), steps: false },
    ])
    clock.stepped(true)
    expect(clock.held).toBe(true)
  })

  it('holds a slide that never settles after 4 s of its time, also one whose frames throw', () => {
    const { clock, frame } = stepped()
    clock.enter()
    for (let k = 1; k <= MAX_FRAMES; k++) {
      expect(frame().steps, `frame ${k}`).toBe(true)
      clock.stepped(false)
    }
    expect(clock.held).toBe(false)
    // the next frame doesn't step, nothing told after the frame before: no stepped() is needed for it
    expect(frame()).toEqual({ now: at(MAX_FRAMES), steps: false })
    expect(clock.held).toBe(true)
  })

  it('a slide entered starts again, waiting for its content, its own time from 0, the clock going on', () => {
    let ready = true
    const { clock, frame } = stepped(() => ready)
    clock.enter()
    for (let k = 0; k < 20; k++) frame()
    clock.stepped(true)
    expect(clock.held).toBe(true)
    ready = false
    clock.enter()
    expect(clock.held).toBe(false)
    expect(clock.slideMs).toBe(0)
    expect(frame()).toEqual({ now: at(20), steps: false })
    ready = true
    expect(frame()).toEqual({ now: at(21), steps: true })
    // settled from the slide before counts only once this slide's own 0.15 s has passed
    clock.stepped(true)
    expect(clock.held).toBe(false)
  })

  it("its slides' frames come at the same times however many frames each waited or held, so each dt is the same", () => {
    /**
     * Three slides, each waiting `waits[k]` frames for its content, settling after `settles[k]`
     * and then held for as many frames as the export waits; each stepping frame's time and dt,
     * as the frame loop works it out from two of the clock's times
     */
    const run = (waits: number[], settles: number[]) => {
      let ready = false
      const { clock, frame } = stepped(() => ready)
      // frames before the first slide, as the deck's first scene builds
      for (let k = 0; k < waits[0] * 7; k++) frame()
      const seen: Array<[number, number]> = []
      let last = clock.now()
      for (const [k, wait] of waits.entries()) {
        ready = false
        clock.enter()
        for (let w = 0; w < wait; w++) last = frame().now
        ready = true
        for (let f = 1; !clock.held; f++) {
          const { now, steps } = frame()
          if (steps) seen.push([now, (now - last) / 1000])
          last = now
          clock.stepped(f >= settles[k])
        }
        for (let h = 0; h < wait * 3; h++) last = frame().now
      }
      return seen
    }
    const one = run([1, 9, 2], [30, 2000, 12])
    expect(one.length).toBe(30 + MAX_FRAMES + 12)
    expect(run([40, 3, 117], [30, 2000, 12])).toEqual(one)
    for (const [, dt] of one) expect(dt).toBeCloseTo(1 / 60, 12)
  })

  it("drives a frame loop: dt is 1/60 s while the slide steps and 0 while it waits or holds, from the loop's start", () => {
    let ready = true
    const queue: Array<() => void> = []
    const clock = new PrintClock({ ready: () => ready, requestFrame: (callback) => queue.push(callback) })
    const dts: number[] = []
    const loop = new FrameLoop({ frame: (_now, dt) => dts.push(dt), more: () => true, requestFrame: clock.requestFrame, now: clock.now })
    loop.start()
    queue.shift()!() // held, before the first slide
    clock.enter()
    queue.shift()!()
    queue.shift()!()
    ready = false
    clock.enter()
    queue.shift()!()
    expect(dts).toEqual([0, at(1) / 1000, (at(2) - at(1)) / 1000, 0])
    for (const dt of dts.slice(1, 3)) expect(dt).toBeCloseTo(1 / 60, 12)
  })
})
