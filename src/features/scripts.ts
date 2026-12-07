import { messageOf, reportUncaught } from '../engine/frame-loop'
import type { DeckScript } from '../engine/deck'
import type { Feature } from '../engine/features'
import type { SceneInstance } from '../engine/scene-types'
import type { Script, ScriptEntry } from '../engine/script-types'
import type { CompiledSlide } from '../engine/slide-types'

/**
 * A course's scripts (docs/course-scripts.md), run by one feature named
 * 'scripts' (src/engine/features.ts), added after the engine's own and the
 * modules', so the setpoints a script sets in a frame are written after idle's.
 * A slide with `script:` and its scene in place starts its script, with the
 * slide's settings, reveal step and whether the page is the PDF; the frames go
 * to it only while its scene is the one shown, and reveal steps come from the
 * slide engine (src/main.ts). Leaving the slide stops it: the joints and gains
 * the next slide set are put back after its `stop()`, and no joint of its scene
 * is left playing back what the script set (PidChannel.playback, which nothing
 * else clears), on the slides after and when the scene comes back.
 *
 * A script that throws, or gives back a promise, is stopped at once, as the
 * author asked (2026-12-04, answer 6): its `stop()` is called, its slide stays
 * shown, the deck goes on, and nothing more of it is called until its slide is
 * entered again, which starts it afresh. The error names the script and when
 * it came, with its slide, and is said once, as an uncaught one is (in the
 * console, to the editor panel, and lysark check fails on it); the deck's
 * first is kept, and the PDF export stops on it (scripts/export-pdf.mjs).
 */

/**
 * a script's error, named by the script and when it came, the error itself its cause, with the
 * slide that ran it: the editor panel's banner says it only while that slide is shown
 * (src/editor/runtime.ts), and the PDF export names the slide (scripts/export-pdf.mjs)
 */
export class ScriptError extends Error {
  constructor(
    readonly slide: CompiledSlide,
    name: string,
    when: string,
    cause: unknown,
    /** what went wrong as it was stopped after it failed: "; its stop() threw too: …" */
    also = '',
  ) {
    super(`the script '${name}' failed ${when}: ${messageOf(cause)}${also}`, { cause })
  }
}

export interface ScriptsOptions {
  /** the deck's scripts, by name, with the joints each drives (src/engine/deck.ts) */
  scripts: Record<string, DeckScript>
  /** the print theme's page, the PDF (src/main.ts): a script holds one still state, at its slide's last step */
  printing: boolean
  /** the slide's reveal step as it is entered, from 0 (SlideEngine.step) */
  step(): number
  /** the scene shown (SceneManager.active): a script's frames go to it only while its own is */
  active(): SceneInstance | null
}

export interface ScriptRunner {
  /** the feature, which main.ts adds after the modules' */
  feature: Feature
  /** the slide's reveal step changed (→ and ←), to `step`; never in the PDF (src/main.ts) */
  reveal(step: number, now: number): void
  /** the deck's first script error, or null: the PDF export stops on it, naming its slide */
  readonly failure: ScriptError | null
  /** the script started on the slide shown and not stopped, by name, or null (for the checks) */
  readonly running: string | null
}

/** what a hook gives back that is a promise: it would run on past the guard, and its errors with it */
const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  (typeof value === 'object' || typeof value === 'function') && value !== null && typeof (value as { then?: unknown }).then === 'function'

/** the hooks a script has (src/engine/script-types.ts) */
const HOOKS = ['start', 'reveal', 'frame', 'stop'] as const

/** a script's hooks, each read once from its default export, as it is started */
type Hooks = Pick<Script<{ name: string }>, (typeof HOOKS)[number]>

/**
 * A script's hooks, read from its default export once, or what is wrong with it: an object whose
 * hooks, each optional, are functions that work in the frame, not async ones or generators, which
 * would run on past the guard. Each is read once, here, under the guard of the call that starts
 * the script, so a hook that is a getter, or a Proxy's, is called nowhere else: one that throws
 * is the script's failure as it was started, not the slide's
 */
function hooksOf(script: unknown): { hooks: Hooks } | { wrong: string } {
  if (typeof script !== 'object' || script === null) {
    return { wrong: `its default export is ${script === null ? 'null' : `a ${typeof script}`}: a script is an object with start, reveal, frame and stop, each optional` }
  }
  const hooks: Hooks = {}
  for (const hook of HOOKS) {
    const value = (script as Record<string, unknown>)[hook]
    if (value === undefined) continue
    if (typeof value !== 'function') return { wrong: `its ${hook} is a ${value === null ? 'null' : typeof value}, not a function` }
    const kind = (value as { [Symbol.toStringTag]?: unknown })[Symbol.toStringTag]
    if (kind === 'AsyncFunction' || kind === 'AsyncGeneratorFunction' || kind === 'GeneratorFunction') {
      return {
        wrong: `its ${hook} is ${kind === 'AsyncFunction' ? 'async' : 'a generator'}: a script's hooks do their work in the frame they are called in, and give back nothing`,
      }
    }
    ;(hooks as Record<string, unknown>)[hook] = value
  }
  return { hooks }
}

/** the error a hook that gave back a promise fails with */
const PROMISE = "it gave back a promise: a script's hooks do their work in the frame they are called in"

/**
 * a copy of a slide's settings, the script's own for this entry: one that changed the slide's
 * would start differently when the slide is entered again, and in the editor the slide would no
 * longer be what its text compiles to, so the panel would load afresh at every edit
 * (editor-compile.ts, updateTargets)
 */
const settingsOf = (spec: Record<string, unknown>): Record<string, unknown> => structuredClone(spec)

/** a scene's joints and gains as they are, to put back after a script's stop() */
function saved(scene: SceneInstance): () => void {
  const held = Object.values(scene.channels).map((channel) => ({
    channel,
    setpoint: channel.setpoint,
    gains: { kp: channel.pid.kp, ki: channel.pid.ki, kd: channel.pid.kd },
  }))
  return () => {
    for (const { channel, setpoint, gains } of held) {
      channel.setpoint = setpoint
      channel.pid.kp = gains.kp
      channel.pid.ki = gains.ki
      channel.pid.kd = gains.kd
    }
  }
}

/** no joint of the scene plays back what the script set (a trajectory sets its own in each frame, after every stop) */
function release(scene: SceneInstance): void {
  for (const channel of Object.values(scene.channels)) channel.playback = null
}

interface Running {
  name: string
  /** its default export, which its hooks are called on (`this`) */
  script: Script<{ name: string }>
  /** its hooks, read once as it was started (hooksOf); none until then */
  hooks: Hooks
  drives: readonly string[]
  slide: CompiledSlide
  scene: SceneInstance
  /** it failed, and was stopped: nothing more of it is called on this entry */
  failed: boolean
}

export function createScripts(opts: ScriptsOptions): ScriptRunner {
  let current: Running | null = null
  let first: ScriptError | null = null

  /** a script failed: said once, as an uncaught error, and kept if it is the deck's first */
  const note = (error: ScriptError): void => {
    first ??= error
    reportUncaught(error)
  }

  /**
   * a hook threw, or gave back a promise: the script is stopped at once (its stop(), unless it was
   * stop that failed), its joints and gains put back as they were before that stop() and its
   * scene's playback released, and one error said, with what its stop() did wrong too. The slide
   * stays shown
   */
  const fail = (running: Running, when: string, cause: unknown, stopped = false): void => {
    running.failed = true
    let also = ''
    const stop = running.hooks.stop
    if (!stopped && stop) {
      const putBack = saved(running.scene)
      try {
        const result = stop.call(running.script)
        if (isThenable(result)) {
          result.then(undefined, () => {})
          also = '; its stop() gave back a promise too'
        }
      } catch (error) {
        also = `; its stop() threw too: ${messageOf(error)}`
      }
      putBack()
    }
    release(running.scene)
    note(new ScriptError(running.slide, running.name, when, cause, also))
  }

  /**
   * calls a hook of the running script, guarded: false if it failed. What it gives back is looked
   * at under the guard too, as a `then` that throws is the script's
   */
  const call = (running: Running, when: string, hook: () => unknown): boolean => {
    try {
      const result = hook()
      if (isThenable(result)) {
        // counted as its failure, and said once: not again as an unhandled rejection
        result.then(undefined, () => {})
        throw new Error(PROMISE)
      }
      return true
    } catch (error) {
      fail(running, when, error)
      return false
    }
  }

  /** the running script, if it may be called now: not failed, and its scene the one shown */
  const callable = (): Running | null => (current && !current.failed && opts.active() === current.scene ? current : null)

  const feature: Feature = {
    name: 'scripts',
    start: (entry) => {
      const spec = entry.slide.script
      const scene = entry.scene
      // only on a slide with its scene in place: one whose scene couldn't be shown runs none
      if (!spec || !scene) return
      const given = Object.hasOwn(opts.scripts, spec.name) ? opts.scripts[spec.name] : undefined
      const running: Running = {
        name: spec.name,
        script: (given?.script ?? {}) as Script<{ name: string }>,
        hooks: {},
        drives: given?.drives ?? [],
        slide: entry.slide,
        scene,
        failed: false,
      }
      current = running
      // its hooks, read under the guard: a getter that throws fails the script, not the slide's entry.
      // Nothing of it was called if this fails, so there is nothing to stop
      let read: ReturnType<typeof hooksOf>
      try {
        read = given ? hooksOf(given.script) : { wrong: "the deck doesn't have it" }
      } catch (error) {
        fail(running, 'as it was started', error, true)
        return
      }
      if ('wrong' in read) {
        fail(running, 'as it was started', new Error(read.wrong), true)
        return
      }
      running.hooks = read.hooks
      const steps = entry.slide.fragments.length - 1
      // in the PDF every page shows the slide's every step; in the classroom, the step it was entered at
      const step = opts.printing ? steps : Math.min(Math.max(opts.step(), 0), steps)
      const started: ScriptEntry<{ name: string }> = {
        ...entry,
        scene,
        settings: settingsOf(spec) as { name: string },
        step,
        steps,
        printing: opts.printing,
      }
      call(running, 'as it was started', () => running.hooks.start?.call(running.script, started))
    },
    stop: () => {
      const running = current
      current = null
      // a failed one was stopped as it failed
      if (!running || running.failed) return
      // the next slide's joints and gains are set already (SlideEngine.applyTargets): put back after its stop()
      const putBack = saved(running.scene)
      let failed = false
      let cause: unknown
      try {
        const result = running.hooks.stop?.call(running.script)
        if (isThenable(result)) {
          result.then(undefined, () => {})
          failed = true
          cause = new Error(PROMISE)
        }
      } catch (error) {
        failed = true
        cause = error
      }
      putBack()
      if (failed) fail(running, 'as it was stopped', cause, true)
      else release(running.scene)
    },
    // before the motion is stepped, after idle's and a trajectory's (in the PDF only while the slide's motion steps)
    frame: (now, dt) => {
      const running = callable()
      if (running) call(running, 'in a frame', () => running.hooks.frame?.call(running.script, now, dt))
    },
    // a script that drives joints moves them on purpose, as idle does, so the motion doesn't settle while it runs:
    // labels show once the camera has arrived, and the camera stops following an anchor after a while
    // (src/features/camera.ts). Never in the PDF, where the script holds one still state
    moving: () => {
      const running = callable()
      return !opts.printing && running !== null && running.drives.length > 0
    },
  }

  return {
    feature,
    reveal: (step, now) => {
      const running = callable()
      if (running) call(running, 'at a reveal step', () => running.hooks.reveal?.call(running.script, step, now))
    },
    get failure() {
      return first
    },
    get running() {
      return current && !current.failed ? current.name : null
    },
  }
}
