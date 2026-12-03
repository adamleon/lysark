import * as THREE from 'three'
import { sceneColor } from '../scene/scene-color'
import type { SceneLayer } from '../scene/scene-layer'
import { disposeSceneGraph, freePointShadowDepths } from '../scene/dispose'
import { freeShadowDepths } from '../scene/shadow-depths'
import { freeTransmissionTargets } from '../scene/transmission-targets'
import { addObjects } from '../scene/objects'
import type { ModelLoader, SceneObject } from './object-types'
import type { MotionSystem } from './motion-system'
import type { SceneInstance, SceneModule } from './scene-types'

export interface TransitionResult {
  binding: SceneInstance | null
  /** true when the scene changed — camera cuts instead of flying (§4.1) */
  boundary: boolean
}

const SNAPSHOT_FADE_MS = 350
const CANVAS_FADE_MS = 280

/**
 * How long a scene's build may wait for something (a build may return a
 * promise, lysark/api) before the deck goes on without the scene: one that
 * never finishes would otherwise hold every slide after it. A build that works
 * without waiting (the engine's scenes) is never cut short, however long it takes.
 */
export const BUILD_TIMEOUT_MS = 20_000

/** the errors this made, which name their scene: one thrown in a transition otherwise is said with the scene's name too */
const failures = new WeakSet<Error>()

/**
 * A scene dropped, never to be shown: its build() gave it after the deck had
 * gone on without it, or it couldn't be set up (its defaults filled in, its
 * objects added), or its restore() threw as the deck came back to it. What
 * its build() or restore() started (a frame loop, a timer, a listener, an
 * element) stops as when the deck leaves a scene, with its serialize()
 * (docs/course-scenes.md, "What else a scene leaves"); nothing of it is on
 * the GPU, as it wasn't drawn since it was built or swept.
 */
function putAwayDropped(sceneId: string, instance: SceneInstance | undefined): void {
  if (typeof instance?.serialize !== 'function') return
  try {
    instance.serialize()
  } catch (error) {
    console.error(`scene '${sceneId}' couldn't be put away as it was dropped:`, error)
  }
}

/** an error that names the scene it is the error of: `scene 'cart' couldn't be built: …`, the error itself its cause */
function sceneFailure(scene: string, what: string, error: unknown): Error {
  let detail: string
  try {
    detail = error instanceof Error ? (error.name && error.name !== 'Error' ? `${error.name}: ${error.message}` : error.message) : String(error)
  } catch {
    detail = '(an error that has no message)'
  }
  const failure = new Error(`scene '${scene}' ${what}: ${detail}`, { cause: error })
  failures.add(failure)
  return failure
}

/**
 * Every channel gets a default, once, right after the scene is built (spec
 * §4.3): a joint the scene's `defaults.joints` leaves out defaults to the
 * setpoint it was built with, and a channel its `defaultGains` leaves out to
 * the gains it was built with; what the scene declares wins. Every slide in the
 * scene then sets every joint and every channel's gains when it is entered, so a
 * slide looks the same however it was reached: a joint no slide names doesn't
 * keep what an idle sweep, a slider, the debug panel or a jog left it at.
 */
export function fillDefaults(instance: SceneInstance): void {
  const channels = Object.entries(instance.channels)
  const joints = Object.fromEntries(channels.map(([name, ch]) => [name, ch.setpoint]))
  instance.defaults = { ...instance.defaults, joints: { ...joints, ...instance.defaults.joints } }
  const gains = Object.fromEntries(channels.map(([name, ch]) => [name, { kp: ch.pid.kp, ki: ch.pid.ki, kd: ch.pid.kd }]))
  instance.defaultGains = { ...gains, ...instance.defaultGains }
}

/**
 * Owns the scene lifecycle (spec §4.1): at most one scene's GPU resources
 * alive at a time. Within a range nothing reloads; across a boundary the
 * outgoing scene is serialized and GPU-swept (CPU graph retained for fast
 * re-entry), and the visual transition is a snapshot crossfade — the old
 * scene's last frame fades out as a DOM image over the live new scene, so
 * two scenes never hold GPU resources simultaneously.
 *
 * A scene that can't be brought in (its build throws, fails or takes longer
 * than BUILD_TIMEOUT_MS; restoring it throws) or put away (serializing it
 * throws) makes the transition reject with an error naming the scene. The
 * manager then shows no scene: the old one is swept, the picture of it and the
 * canvas are taken away, and the next transition crosses a boundary. A scene
 * that failed isn't tried again: it fails at once until the page loads again.
 */
export class SceneManager {
  private activeId: string | undefined
  private activeInstance: SceneInstance | null = null
  private readonly instances = new Map<string, SceneInstance>()
  private readonly saved = new Map<string, unknown>()
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0
  private gen = 0
  /** the next transition crosses a boundary whatever it is: the first, and the one after a failed one */
  private boundaryNext = true
  /** the scenes that couldn't be built or shown again, with why: they fail at once from then on */
  private readonly failed = new Map<string, Error>()

  constructor(
    private readonly layer: SceneLayer,
    private readonly motion: MotionSystem,
    private readonly modules: Record<string, SceneModule>,
    private readonly container: HTMLElement,
    /** the lecture's objects, by scene: added to each scene when it is first built */
    private readonly objects: Record<string, SceneObject[]> = {},
    /** builds the objects' models; a deck has one only when a scene it runs has a model (src/scene/models.ts) */
    private readonly models?: ModelLoader,
  ) {}

  get active(): SceneInstance | null {
    return this.activeInstance
  }

  get activeSceneId(): string | undefined {
    return this.activeId
  }

  /** true while a transition (including its fades) is in progress */
  get busy(): boolean {
    return this.pending > 0
  }

  /**
   * serialized: concurrent calls run in order, so rapid navigation is safe.
   * `prepare` runs just before the new scene is built or restored, after the
   * old one is put away: the renderer's settings of the slide it is for go in
   * there (docs/render-settings.md), so the new scene's shaders are made once,
   * with them, and not first with the previous slide's.
   */
  transitionTo(sceneId: string | undefined, prepare?: () => void): Promise<TransitionResult> {
    const myGen = ++this.gen
    this.pending++
    const run = this.queue.then(() => this.doTransition(sceneId, myGen, prepare))
    this.queue = run.catch(() => undefined).then(() => {
      this.pending--
    })
    return run
  }

  private async doTransition(sceneId: string | undefined, myGen: number, prepare?: () => void): Promise<TransitionResult> {
    // superseded while queued: skip entirely — the newest request transitions
    // from the true current state, so rapid navigation pays for one
    // suspend/activate and one snapshot, not a stacked chain of them
    if (myGen !== this.gen) {
      return { binding: this.activeInstance, boundary: false }
    }
    // the very first transition is always a boundary, even scene-less→scene-less:
    // deep-linked boots (§6) need their onSceneChange side effects; and so is
    // the one after a failed transition, which left no scene behind
    const first = this.boundaryNext
    this.boundaryNext = false
    if (!first && sceneId === this.activeId) {
      return { binding: this.activeInstance, boundary: false }
    }
    const canvas = this.layer.renderer.domElement
    const hadScene = this.activeInstance !== null
    const previous = this.activeId
    let snapshot = null as HTMLImageElement | null

    try {
      if (hadScene && sceneId !== undefined) {
        // scene → scene, in §4.1's prescribed order: render one last frame,
        // capture, SHOW the snapshot, dispose the old scene, build the new one,
        // fade the snapshot out — so an async build never paints a bare gap
        try {
          this.layer.render()
          snapshot = this.showSnapshot(canvas.toDataURL('image/jpeg', 0.92))
        } catch (error) {
          // the last frame is the scene before's: the error is its, not the next scene's
          throw sceneFailure(previous!, "couldn't be put away", error)
        }
        this.suspendActive()
        prepare?.()
        await this.activate(sceneId)
        this.layer.render()
        this.fadeOutSnapshot(snapshot)
      } else if (hadScene) {
        // scene → scene-less: fade the canvas out, never yank it (§3)
        await this.fadeCanvas(0)
        this.suspendActive()
        canvas.style.visibility = 'hidden'
      } else if (sceneId !== undefined) {
        // scene-less → scene, or first activation: build/restore, fade in
        canvas.style.opacity = '0'
        canvas.style.visibility = 'visible'
        prepare?.()
        await this.activate(sceneId)
        this.layer.render()
        void this.fadeCanvas(1)
      }
    } catch (error) {
      // a scene couldn't be brought in or put away: show none rather than the old
      // scene's last picture over an empty view, with nothing on the GPU (the
      // sweep, should it not have run), and cross a boundary next, which a
      // slide without a scene otherwise wouldn't (its debug panel, the view's shift)
      try {
        this.suspendActive()
      } catch {
        // swept as far as it goes, and none is active; the error to say is the first
      }
      snapshot?.remove()
      canvas.style.opacity = '0'
      canvas.style.visibility = 'hidden'
      this.boundaryNext = true
      const scene = sceneId ?? previous
      throw error instanceof Error && failures.has(error) ? error : sceneFailure(scene ?? '(none)', "couldn't be shown", error)
    }
    return { binding: this.activeInstance, boundary: true }
  }

  /**
   * puts the active scene away: none is active after it, whatever happens.
   * Throws, once the scene is put away as far as it goes, if serializing it or
   * sweeping it throws (a material of its own whose dispose() fails, say)
   */
  private suspendActive(): void {
    if (!this.activeInstance || this.activeId === undefined) return
    const id = this.activeId
    const instance = this.activeInstance
    // none active from here: a scene left active because its sweep throws would be
    // put away again by every transition after, and fail each of them
    this.activeInstance = null
    this.activeId = undefined
    let failure: Error | undefined
    const failed = (error: unknown) => (failure ??= sceneFailure(id, "couldn't be put away", error))
    try {
      this.saved.set(id, instance.serialize())
    } catch (error) {
      // it comes back as it was left, the next time a slide shows it
      this.saved.delete(id)
      failed(error)
    }
    try {
      for (const name of Object.keys(instance.channels)) {
        this.motion.remove(`${id}.${name}`)
      }
    } catch (error) {
      failed(error)
    }
    // out of the view, then a GPU-only sweep; the CPU graph is retained for near-instant
    // re-entry (§4.1), and first what three.js itself never frees (a point light's shadow
    // depth, the shadow map's own materials, which keep the scene's textures, and the picture
    // a see-through material is drawn from). Each step is taken though one before it throws,
    // so what can be freed is
    const steps = [
      () => this.layer.hide(instance.root),
      () => freePointShadowDepths(instance.root, this.layer.renderer),
      () => freeShadowDepths(),
      () => freeTransmissionTargets(),
      () => disposeSceneGraph(instance.root),
    ]
    for (const step of steps) {
      try {
        step()
      } catch (error) {
        failed(error)
      }
    }
    if (failure) throw failure
  }

  /**
   * a scene's build. One that returns its scene at once is never cut short; one
   * that waits (returns a promise) is given BUILD_TIMEOUT_MS from then, and a
   * scene it gives later is dropped, put away as it comes (putAwayDropped)
   */
  private build(module: SceneModule, sceneId: string): Promise<SceneInstance> {
    let built: SceneInstance | PromiseLike<SceneInstance>
    try {
      built = module.build()
    } catch (error) {
      return Promise.reject(error)
    }
    const waits = typeof (built as PromiseLike<SceneInstance> | null)?.then === 'function'
    if (!waits) return Promise.resolve(built)
    return new Promise((resolve, reject) => {
      let late = false
      const timer = setTimeout(() => {
        late = true
        reject(new Error(`it didn't finish within ${BUILD_TIMEOUT_MS / 1000} s`))
      }, BUILD_TIMEOUT_MS)
      Promise.resolve(built)
        .then(
          (instance) => {
            clearTimeout(timer)
            if (late) putAwayDropped(sceneId, instance)
            else resolve(instance)
          },
          (error: unknown) => {
            clearTimeout(timer)
            reject(error)
          },
        )
    })
  }

  private async activate(sceneId: string): Promise<void> {
    const module = this.modules[sceneId]
    if (!module) throw new Error(`scene '${sceneId}' is not registered in the deck manifest`)
    const failed = this.failed.get(sceneId)
    if (failed) throw failed
    let instance = this.instances.get(sceneId)
    if (!instance) {
      let built: SceneInstance | undefined
      try {
        instance = built = await this.build(module, sceneId)
        fillDefaults(instance)
        const objects = this.objects[sceneId] ?? []
        // models are parsed here, after suspendActive has swept the outgoing
        // scene, and parsing makes CPU data only: two scenes' GPU resources are
        // still never alive together. A model must never make this throw: the
        // loader never rejects, and should one anyway, the objects are built
        // without their models
        const models = this.models
          ? await this.models.load(objects).catch((error: unknown) => {
              console.error(`scene '${sceneId}': its models couldn't be built:`, error)
              return undefined
            })
          : undefined
        // the lecture's objects (scene files) are part of the scene from now on,
        // kept and swept with it, and its anchors by their names
        addObjects(instance, objects, sceneColor, models)
      } catch (error) {
        // not kept, and never shown, so nothing of it is on the GPU; but what its build()
        // started (a loop, a timer, a listener) stops, as when the deck leaves a scene
        putAwayDropped(sceneId, built)
        const failure = sceneFailure(sceneId, "couldn't be built", error)
        this.failed.set(sceneId, failure)
        throw failure
      }
      this.instances.set(sceneId, instance)
      if (!instance.defaults.camera?.lookAt || !instance.defaults.camera.offset) {
        console.warn(
          `scene '${sceneId}': defaults.camera should declare lookAt + offset — boundary camera resolution seeds from it (§4.1)`,
        )
      }
    } else {
      // given what serialize() returned as the deck left it, whatever that was: a scene
      // starts again here what it stopped there (docs/course-scenes.md, "What else a scene
      // leaves"). Not after a serialize() that threw: it comes back as it was left
      try {
        if (this.saved.has(sceneId)) instance.restore(this.saved.get(sceneId))
      } catch (error) {
        // never shown again: what restore() started before it threw stops
        putAwayDropped(sceneId, instance)
        const failure = sceneFailure(sceneId, "couldn't be shown again", error)
        this.failed.set(sceneId, failure)
        throw failure
      }
    }
    // active as soon as it is shown: should anything after throw, the transition's
    // clean-up puts it away again, and no scene is left in the view unswept
    this.layer.show(instance.root)
    this.activeId = sceneId
    this.activeInstance = instance
    const background = this.layer.scene.background as THREE.Color
    background.set(sceneColor('--background'))
    for (const [name, channel] of Object.entries(instance.channels)) {
      this.motion.add(`${sceneId}.${name}`, channel)
    }
  }

  private showSnapshot(url: string): HTMLImageElement {
    const img = document.createElement('img')
    img.className = 'scene-snapshot'
    img.src = url
    this.container.appendChild(img)
    return img
  }

  private fadeOutSnapshot(img: HTMLImageElement): void {
    void img.offsetWidth // force reflow so the opacity transition runs
    img.style.opacity = '0'
    window.setTimeout(() => img.remove(), SNAPSHOT_FADE_MS + 100)
  }

  private fadeCanvas(to: 0 | 1): Promise<void> {
    this.layer.renderer.domElement.style.opacity = String(to)
    return new Promise((resolve) => window.setTimeout(resolve, CANVAS_FADE_MS))
  }
}
