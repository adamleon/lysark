import * as THREE from 'three'
import { sceneColor } from '../scene/scene-color'
import type { SceneLayer } from '../scene/scene-layer'
import { disposeSceneGraph } from '../scene/dispose'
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
 */
export class SceneManager {
  private activeId: string | undefined
  private activeInstance: SceneInstance | null = null
  private readonly instances = new Map<string, SceneInstance>()
  private readonly saved = new Map<string, unknown>()
  private queue: Promise<unknown> = Promise.resolve()
  private pending = 0
  private gen = 0
  private virgin = true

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
    // deep-linked boots (§6) need their onSceneChange side effects
    const first = this.virgin
    this.virgin = false
    if (!first && sceneId === this.activeId) {
      return { binding: this.activeInstance, boundary: false }
    }
    const canvas = this.layer.renderer.domElement
    const hadScene = this.activeInstance !== null

    if (hadScene && sceneId !== undefined) {
      // scene → scene, in §4.1's prescribed order: render one last frame,
      // capture, SHOW the snapshot, dispose the old scene, build the new one,
      // fade the snapshot out — so an async build never paints a bare gap
      this.layer.render()
      const snapshot = this.showSnapshot(canvas.toDataURL('image/jpeg', 0.92))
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
    return { binding: this.activeInstance, boundary: true }
  }

  private suspendActive(): void {
    if (!this.activeInstance || this.activeId === undefined) return
    this.saved.set(this.activeId, this.activeInstance.serialize())
    for (const name of Object.keys(this.activeInstance.channels)) {
      this.motion.remove(`${this.activeId}.${name}`)
    }
    this.layer.hide(this.activeInstance.root)
    // GPU-only sweep; the CPU graph is retained for near-instant re-entry (§4.1)
    disposeSceneGraph(this.activeInstance.root)
    this.activeInstance = null
    this.activeId = undefined
  }

  private async activate(sceneId: string): Promise<void> {
    const module = this.modules[sceneId]
    if (!module) throw new Error(`scene '${sceneId}' is not registered in the deck manifest`)
    let instance = this.instances.get(sceneId)
    if (!instance) {
      instance = await module.build()
      fillDefaults(instance)
      const objects = this.objects[sceneId] ?? []
      // models are parsed here, after suspendActive has swept the outgoing
      // scene, and parsing makes CPU data only: two scenes' GPU resources are
      // still never alive together. A model must never make this throw, or the
      // snapshot would stay on screen: the loader never rejects, and should one
      // anyway, the objects are built without their models
      const models = this.models
        ? await this.models.load(objects).catch((error: unknown) => {
            console.error(`scene '${sceneId}': its models couldn't be built:`, error)
            return undefined
          })
        : undefined
      // the lecture's objects (scene files) are part of the scene from now on,
      // kept and swept with it, and its anchors by their names
      addObjects(instance, objects, sceneColor, models)
      this.instances.set(sceneId, instance)
      if (!instance.defaults.camera?.lookAt || !instance.defaults.camera.offset) {
        console.warn(
          `scene '${sceneId}': defaults.camera should declare lookAt + offset — boundary camera resolution seeds from it (§4.1)`,
        )
      }
    } else {
      const saved = this.saved.get(sceneId)
      if (saved !== undefined) instance.restore(saved)
    }
    this.layer.show(instance.root)
    const background = this.layer.scene.background as THREE.Color
    background.set(sceneColor('--background'))
    for (const [name, channel] of Object.entries(instance.channels)) {
      this.motion.add(`${sceneId}.${name}`, channel)
    }
    this.activeId = sceneId
    this.activeInstance = instance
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
