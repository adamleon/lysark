import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PidChannel } from '../engine/motion-system'
import { PID } from '../engine/pid'
import type { SceneInstance } from '../engine/scene-types'
import type { Script, ScriptEntry } from '../engine/script-types'
import type { CompiledSlide } from '../engine/slide-types'
import { createScripts, ScriptError, type ScriptsOptions } from './scripts'

/** Node's process, which src/ has no types of: the tests here run in Node */
const node = (globalThis as unknown as { process: { on(event: string, listener: (reason: unknown) => void): void; off(event: string, listener: (reason: unknown) => void): void } }).process

const channel = (setpoint = 0) => {
  const ch = new PidChannel({ x0: 0, pid: new PID({ kp: 12, ki: 0, kd: 2.5, outMin: -50, outMax: 50 }) })
  ch.setpoint = setpoint
  return ch
}
const scene = () => ({ channels: { x: channel(0.1), y: channel(0.2) } }) as unknown as SceneInstance
const slide = (script?: CompiledSlide['script'], pieces = 1) =>
  ({ id: 's', effective: { joints: {} }, widgets: [], fragments: Array.from({ length: pieces }, () => 'x'), script }) as unknown as CompiledSlide

/** a script whose hooks record what they are given, in `log`, each doing `does[hook]` too */
function recorder(does: Partial<Record<'start' | 'reveal' | 'frame' | 'stop', (...args: unknown[]) => unknown>> = {}) {
  const log: string[] = []
  const entries: ScriptEntry[] = []
  const script: Script = {
    start: (entry) => {
      entries.push(entry)
      log.push(`start ${entry.step}/${entry.steps}${entry.printing ? ' printing' : ''}`)
      return does.start?.(entry) as void
    },
    reveal: (step, now) => {
      log.push(`reveal ${step} at ${now}`)
      return does.reveal?.(step, now) as void
    },
    frame: (now, dt) => {
      log.push(`frame ${now} ${dt}`)
      return does.frame?.(now, dt) as void
    },
    stop: () => {
      log.push('stop')
      return does.stop?.() as void
    },
  }
  return { script, log, entries }
}

/** a runner of these scripts, `shown` the scene shown; with what it said as uncaught errors */
function runner(scripts: ScriptsOptions['scripts'], options: Partial<ScriptsOptions> = {}) {
  let shown: SceneInstance | null = null
  let step = 0
  const said: unknown[] = []
  vi.stubGlobal('reportError', (error: unknown) => said.push(error))
  const run = createScripts({ scripts, printing: false, step: () => step, active: () => shown, ...options })
  /** enters a slide as the slide engine and Features do: the slide before's stop, then this one's start */
  const enter = (s: CompiledSlide, sc: SceneInstance | null, at = 0, now = 1000) => {
    run.feature.stop!()
    shown = sc
    step = at
    run.feature.start!({ slide: s, scene: sc, boundary: false, now })
  }
  return { run, said, enter, show: (sc: SceneInstance | null) => (shown = sc) }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("a course's script, run (docs/course-scripts.md)", () => {
  it("starts only on its slide, with the slide's entry, a copy of its settings, its step and last step", () => {
    const sway = recorder()
    const { run, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
    const robot = scene()
    const spec = { name: 'sway', amplitude: 0.3, range: [0, 1] }
    const theSlide = slide(spec, 3)
    enter(slide(), robot) // no script
    enter(slide(spec), null) // its scene couldn't be shown
    expect(sway.log).toEqual([])
    enter(theSlide, robot, 1, 500)
    expect(sway.log).toEqual(['start 1/2'])
    const [entry] = sway.entries
    expect(entry).toMatchObject({ slide: theSlide, scene: robot, boundary: false, now: 500, step: 1, steps: 2, printing: false })
    expect(entry.settings).toEqual(spec)
    // its own: what it does to them doesn't change the slide
    ;(entry.settings.range as number[]).push(2)
    expect(spec.range).toEqual([0, 1])
    expect(run.running).toBe('sway')
  })

  it("starts at a step within the slide's, whatever the slide engine says (before its first slide, -1)", () => {
    const sway = recorder()
    const { enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
    enter(slide({ name: 'sway' }, 2), scene(), -1)
    enter(slide({ name: 'sway' }, 2), scene(), 5)
    expect(sway.log.filter((line) => line.startsWith('start'))).toEqual(['start 0/1', 'start 1/1'])
  })

  it('in the PDF, starts at the slide\'s last step, and is never moving', () => {
    const sway = recorder()
    const { run, enter } = runner({ sway: { script: sway.script, drives: ['x'] } }, { printing: true })
    enter(slide({ name: 'sway' }, 3), scene(), 0)
    expect(sway.log).toEqual(['start 2/2 printing'])
    expect(run.feature.moving!()).toBe(false)
  })

  it("gets the frames and reveal steps only while its scene is the one shown, and moves its joints meanwhile", () => {
    const sway = recorder()
    const { run, enter, show } = runner({ sway: { script: sway.script, drives: ['x'] }, still: { script: {}, drives: [] } })
    const robot = scene()
    enter(slide({ name: 'sway' }, 2), robot)
    run.feature.frame!(16, 0.016)
    run.reveal(1, 20)
    expect(run.feature.moving!()).toBe(true)
    // between goTo and the next slide's entry its scene can be put away
    show(scene())
    run.feature.frame!(32, 0.016)
    run.reveal(0, 40)
    expect(run.feature.moving!()).toBe(false)
    expect(sway.log).toEqual(['start 0/1', 'frame 16 0.016', 'reveal 1 at 20'])
    // a script that drives no joints doesn't keep the motion from settling
    enter(slide({ name: 'still' }), robot)
    expect(run.feature.moving!()).toBe(false)
  })

  it("is stopped as its slide is left, and the joints and gains the next slide set stay; nothing plays back after it", () => {
    const robot = scene()
    const sway = recorder({
      frame: () => {
        robot.channels.x.playback = { x: 0.5, v: 0 }
        robot.channels.y.playback = { x: 0.6, v: 0 } // not one it drives: released too
      },
      // puts its joint back, and its gain: the next slide's stay
      stop: () => {
        robot.channels.x.setpoint = -1
        robot.channels.x.pid.kp = 99
      },
    })
    const { run, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
    enter(slide({ name: 'sway' }), robot)
    run.feature.frame!(16, 0.016)
    // the slide engine sets the next slide's joints, then the features stop and start
    robot.channels.x.setpoint = 0.7
    enter(slide(), robot)
    expect(sway.log.at(-1)).toBe('stop')
    expect(robot.channels.x.setpoint).toBe(0.7)
    expect(robot.channels.x.pid.kp).toBe(12)
    expect(robot.channels.x.playback).toBeNull()
    expect(robot.channels.y.playback).toBeNull()
    expect(run.running).toBeNull()
    expect(run.feature.moving!()).toBe(false)
    run.feature.frame!(32, 0.016)
    expect(sway.log.at(-1)).toBe('stop')
  })
})

describe("a course's script that fails (answer 6)", () => {
  // a promise no one waited for, which this must not leave behind
  let rejected: unknown[] = []
  const heard = (reason: unknown) => rejected.push(reason)
  beforeEach(() => {
    rejected = []
    node.on('unhandledRejection', heard)
  })
  afterEach(() => {
    node.off('unhandledRejection', heard)
  })

  const boom = () => {
    throw new Error('boom')
  }

  for (const [hook, when] of [
    ['start', 'as it was started'],
    ['frame', 'in a frame'],
    ['reveal', 'at a reveal step'],
  ] as const) {
    it(`throwing ${when}: is stopped at once, its slide stays, the error names it and its slide, said once and kept`, () => {
      const robot = scene()
      // it plays its joint back, then throws
      const fails = () => {
        robot.channels.x.playback = { x: 0.5, v: 0 }
        boom()
      }
      const sway = recorder({ [hook]: fails, stop: () => (robot.channels.x.setpoint = -1) })
      const { run, said, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
      const theSlide = slide({ name: 'sway' }, 2)
      enter(theSlide, robot)
      run.feature.frame!(16, 0.016)
      run.reveal(1, 20)
      run.feature.frame!(32, 0.016)
      run.reveal(0, 40)
      // nothing after its stop, which was called once, right after the throw
      expect(sway.log.at(-1)).toBe('stop')
      expect(sway.log.filter((line) => line === 'stop')).toHaveLength(1)
      expect(said).toHaveLength(1)
      const error = said[0] as ScriptError
      expect(error).toBeInstanceOf(ScriptError)
      expect(error.slide).toBe(theSlide)
      expect(error.message).toBe(`the script 'sway' failed ${when}: Error: boom`)
      expect(run.failure).toBe(error)
      expect(run.running).toBeNull()
      expect(run.feature.moving!()).toBe(false)
      // its stop() moved no joint of the slide's, and nothing plays back
      expect(robot.channels.x.setpoint).toBe(0.1)
      expect(robot.channels.x.playback).toBeNull()
      // leaving the slide doesn't stop it again; entering it again starts it afresh
      enter(slide(), robot)
      expect(sway.log.filter((line) => line === 'stop')).toHaveLength(1)
      enter(theSlide, robot)
      expect(sway.log.filter((line) => line.startsWith('start'))).toHaveLength(2)
    })
  }

  it('throwing as it was stopped: said with the slide left, the next slide\'s joints kept, its scene released', () => {
    const robot = scene()
    const sway = recorder({
      stop: () => {
        robot.channels.x.setpoint = -1
        boom()
      },
    })
    const { said, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
    const theSlide = slide({ name: 'sway' })
    enter(theSlide, robot)
    robot.channels.y.playback = { x: 0.5, v: 0 }
    robot.channels.x.setpoint = 0.7
    enter(slide(), robot)
    expect(said).toHaveLength(1)
    expect((said[0] as ScriptError).slide).toBe(theSlide)
    expect((said[0] as Error).message).toBe("the script 'sway' failed as it was stopped: Error: boom")
    expect(robot.channels.x.setpoint).toBe(0.7)
    expect(robot.channels.y.playback).toBeNull()
  })

  it("one error for a start that threw and the stop() that followed it: the first, with the second's message", () => {
    const sway = recorder({ start: boom, stop: () => boom() })
    const { said, enter } = runner({ sway: { script: sway.script, drives: [] } })
    enter(slide({ name: 'sway' }), scene())
    expect(said).toHaveLength(1)
    expect((said[0] as Error).message).toBe("the script 'sway' failed as it was started: Error: boom; its stop() threw too: Error: boom")
    expect((said[0] as Error).cause).toBeInstanceOf(Error)
  })

  it('keeps the first error of the deck, and says each', () => {
    const one = recorder({ start: boom })
    const two = recorder({ frame: boom })
    const { run, said, enter } = runner({ one: { script: one.script, drives: [] }, two: { script: two.script, drives: [] } })
    enter(slide({ name: 'one' }), scene())
    const first = run.failure
    const robot = scene()
    enter(slide({ name: 'two' }), robot)
    run.feature.frame!(16, 0.016)
    expect(said).toHaveLength(2)
    expect(run.failure).toBe(first)
    expect(first?.message).toMatch(/^the script 'one' failed as it was started/)
  })

  for (const [hook, when] of [
    ['start', 'as it was started'],
    ['frame', 'in a frame'],
    ['reveal', 'at a reveal step'],
    ['stop', 'as it was stopped'],
  ] as const) {
    it(`a ${hook} that gives back a promise fails ${when}, and its rejection is not said again`, async () => {
      const robot = scene()
      const sway = recorder({ [hook]: () => Promise.reject(new Error('later')) })
      const { run, said, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
      const theSlide = slide({ name: 'sway' }, 2)
      enter(theSlide, robot)
      run.feature.frame!(16, 0.016)
      run.reveal(1, 20)
      // the next slide's joints, set before the features stop
      robot.channels.x.setpoint = 0.7
      enter(slide(), robot)
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(said).toHaveLength(1)
      expect((said[0] as ScriptError).slide).toBe(theSlide)
      expect((said[0] as Error).message).toBe(
        `the script 'sway' failed ${when}: Error: it gave back a promise: a script's hooks do their work in the frame they are called in`,
      )
      expect(rejected).toEqual([])
      // stopped once, and the next slide's joint stays where it set it
      expect(sway.log.filter((line) => line === 'stop')).toHaveLength(1)
      expect(robot.channels.x.setpoint).toBe(0.7)
    })
  }

  it("one error for a start that threw and the stop() that followed it giving back a promise, and no rejection said", async () => {
    const sway = recorder({ start: boom, stop: () => Promise.reject(new Error('later')) })
    const { said, enter } = runner({ sway: { script: sway.script, drives: [] } })
    enter(slide({ name: 'sway' }), scene())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect((said as Error[]).map((error) => error.message)).toEqual([
      "the script 'sway' failed as it was started: Error: boom; its stop() gave back a promise too",
    ])
    expect(rejected).toEqual([])
  })

  it('reads its hooks once, as it is started: a getter that throws fails the script, not the slide', () => {
    let reads = 0
    const frames: number[] = []
    const getters = {
      get frame() {
        reads++
        return (now: number) => frames.push(now)
      },
    }
    const throws = {
      get frame(): () => void {
        throw new Error('not yet')
      },
    }
    const { run, said, enter } = runner({ getters: { script: getters, drives: [] }, throws: { script: throws, drives: [] } } as unknown as ScriptsOptions['scripts'])
    const robot = scene()
    enter(slide({ name: 'getters' }), robot)
    run.feature.frame!(16, 0.016)
    run.feature.frame!(32, 0.016)
    expect(frames).toEqual([16, 32])
    expect(reads).toBe(1)
    expect(() => enter(slide({ name: 'throws' }), robot)).not.toThrow()
    expect((said as Error[]).map((error) => error.message)).toEqual(["the script 'throws' failed as it was started: Error: not yet"])
    expect(run.running).toBeNull()
  })

  it("a hook's result whose then throws fails it, as the hook's own error", () => {
    const robot = scene()
    const sway = recorder({
      frame: () => ({
        get then() {
          throw new Error('then')
        },
      }),
    })
    const { run, said, enter } = runner({ sway: { script: sway.script, drives: ['x'] } })
    enter(slide({ name: 'sway' }), robot)
    expect(() => run.feature.frame!(16, 0.016)).not.toThrow()
    run.feature.frame!(32, 0.016)
    expect((said as Error[]).map((error) => error.message)).toEqual(["the script 'sway' failed in a frame: Error: then"])
    expect(sway.log.filter((line) => line.startsWith('frame'))).toHaveLength(1)
    expect(sway.log.at(-1)).toBe('stop')
  })

  it('calls its hooks on the script, so a class instance keeps its own state', () => {
    class Counter {
      count = 0
      start() {
        this.count = 10
      }
      frame() {
        this.count++
      }
      stop() {
        this.count = -1
      }
    }
    const counter = new Counter()
    const { run, said, enter } = runner({ counter: { script: counter as unknown as Script, drives: [] } })
    enter(slide({ name: 'counter' }), scene())
    run.feature.frame!(16, 0.016)
    expect(counter.count).toBe(11)
    enter(slide(), scene())
    expect(counter.count).toBe(-1)
    expect(said).toEqual([])
  })

  it("refuses an export that isn't a script, or an async hook, before calling any of it", () => {
    const calls: string[] = []
    const asyncStart = {
      async start() {
        calls.push('start')
      },
      stop: () => calls.push('stop'),
    }
    const generator = {
      start: () => calls.push('start'),
      *reveal() {
        calls.push('reveal')
      },
    }
    const scripts = {
      none: { script: null, drives: [] },
      text: { script: 'sway', drives: [] },
      frame: { script: { frame: 3 }, drives: [] },
      async: { script: asyncStart, drives: [] },
      generator: { script: generator, drives: [] },
    } as unknown as ScriptsOptions['scripts']
    const { said, enter } = runner(scripts)
    for (const name of ['none', 'text', 'frame', 'async', 'generator']) enter(slide({ name }), scene())
    expect(calls).toEqual([])
    expect((said as Error[]).map((error) => error.message)).toEqual([
      "the script 'none' failed as it was started: Error: its default export is null: a script is an object with start, reveal, frame and stop, each optional",
      "the script 'text' failed as it was started: Error: its default export is a string: a script is an object with start, reveal, frame and stop, each optional",
      "the script 'frame' failed as it was started: Error: its frame is a number, not a function",
      "the script 'async' failed as it was started: Error: its start is async: a script's hooks do their work in the frame they are called in, and give back nothing",
      "the script 'generator' failed as it was started: Error: its reveal is a generator: a script's hooks do their work in the frame they are called in, and give back nothing",
    ])
  })

  it("names a script the deck doesn't have, or one named as JavaScript's objects' own are, without calling anything", () => {
    const { said, enter } = runner({})
    enter(slide({ name: 'gone' }), scene())
    enter(slide({ name: 'constructor' }), scene())
    expect((said as Error[]).map((error) => error.message)).toEqual([
      "the script 'gone' failed as it was started: Error: the deck doesn't have it",
      "the script 'constructor' failed as it was started: Error: the deck doesn't have it",
    ])
  })
})
