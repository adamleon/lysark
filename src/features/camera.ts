import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { mergeCameraSpec } from '../engine/camera-merge'
import type { Feature } from '../engine/features'
import type { MotionSystem } from '../engine/motion-system'
import type { CameraTargetSpec } from '../engine/slide-types'
import { CameraController } from '../scene/camera-controller'
import type { SceneLayer } from '../scene/scene-layer'

/**
 * The camera, a feature (src/engine/features.ts, docs/features.md): the orbit
 * controls the lecturer turns the view with, and the flight to each slide's
 * view. On a slide with a scene, the slide's `camera:` merged key by key over
 * the scene's defaults (§4.3) flies there, or cuts there across a scene
 * boundary (§4.1); a view that looks at an anchor follows it while the joints
 * move (for FOLLOW_SECONDS at most while a feature keeps them moving on
 * purpose). A click on the scene ends a flight. The camera is settling while it
 * flies: the loop keeps going, and labels wait.
 */
export interface Camera {
  feature: Feature
  controls: OrbitControls
  cameraCtl: CameraController
}

export interface CameraOptions {
  sceneLayer: SceneLayer
  motion: MotionSystem
  /** the active scene's anchors, which a view can look at by name */
  anchors(): Record<string, THREE.Object3D> | undefined
  /**
   * whether a feature moves channels on purpose (idle, a trajectory as it plays): an anchor may
   * then never stop, and a flight follows it for FOLLOW_SECONDS at most. Nothing does, unless given
   */
  moving?(): boolean
}

/**
 * How long a flight follows an anchor while a feature keeps the joints moving on purpose, in
 * seconds. A flight that follows an anchor ends once the camera has come to rest on it, which it
 * never does on an `idle:` slide: the camera would follow the sweep for good, the orbit controls
 * would stay off, and the slide's labels, which wait for the camera, would never show. After
 * this long the flight stops following, comes to rest where the anchor was, and hands the view
 * back. A slide whose joints only ring (a low `kd`) still comes to rest, and is followed to the end.
 */
export const FOLLOW_SECONDS = 2

export function createCamera({ sceneLayer, motion, anchors: activeAnchors, moving = () => false }: CameraOptions): Camera {
  const controls = new OrbitControls(sceneLayer.camera, sceneLayer.renderer.domElement)
  controls.target.set(0, 0.45, 0)
  controls.enableDamping = true

  const cameraCtl = new CameraController(sceneLayer.camera, motion, controls.target.clone())

  // flush frozen orbit damping so residual flick inertia can't replay after a
  // flight or over a boundary snap; the non-damping update applies and zeroes
  // it in one call
  function flushOrbitInertia(): void {
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = true
  }

  function flyTo(position: THREE.Vector3, look: THREE.Vector3): void {
    if (!cameraCtl.active) {
      // Skipped mid-flight: controls are already disabled and the flush's
      // update() would lookAt the stale pre-flight target, snapping the view.
      flushOrbitInertia()
      controls.enabled = false
    }
    cameraCtl.moveTo(position, look, controls.target)
  }

  // clicking the scene cancels an active flight instead of locking input out
  sceneLayer.renderer.domElement.addEventListener('pointerdown', () => {
    if (!cameraCtl.active) return
    cameraTrack = null
    cameraCtl.cancel()
    controls.target.copy(cameraCtl.lookTarget)
    controls.enabled = true
  })

  // ---------------------------------------------------------------------------
  // Camera spec resolution (anchors come from the ACTIVE scene)
  // ---------------------------------------------------------------------------

  interface CameraPose {
    position: THREE.Vector3
    look: THREE.Vector3
  }

  /**
   * seed replaces the live camera as the reference for position-less specs
   * (distance / lookAt-only) — on scene boundaries the live camera still holds
   * the OUTGOING scene's pose, which must not leak across (§4.1). quiet: an
   * anchor that isn't there isn't said, for a flight that follows one frame by
   * frame (its slide said so when it started, if its scene had none).
   */
  function resolveCameraPose(spec: CameraTargetSpec, seed?: CameraPose, quiet = false): CameraPose | null {
    let look: THREE.Vector3
    if (typeof spec.lookAt === 'string') {
      // own keys only: a name like 'constructor' must warn, not find Object's
      const anchors = activeAnchors()
      const anchor = anchors && Object.hasOwn(anchors, spec.lookAt) ? anchors[spec.lookAt] : undefined
      if (!anchor) {
        if (!quiet) console.warn(`camera lookAt: unknown anchor '${spec.lookAt}'`)
        return null
      }
      look = anchor.getWorldPosition(new THREE.Vector3())
    } else if (Array.isArray(spec.lookAt)) {
      look = new THREE.Vector3(...spec.lookAt)
    } else {
      look = seed?.look ?? cameraCtl.lookTarget
    }

    const reference = seed?.position ?? sceneLayer.camera.position
    let position: THREE.Vector3
    if (spec.offset) {
      position = look.clone().add(new THREE.Vector3(...spec.offset))
    } else if (spec.distance !== undefined) {
      const dir = reference.clone().sub(look)
      if (dir.lengthSq() < 1e-9) dir.set(1, 0.5, 1)
      position = look.clone().addScaledVector(dir.normalize(), spec.distance)
    } else {
      position = reference.clone()
    }
    return { position, look }
  }

  // anchor-based camera targets track the anchor while the flight is active —
  // a slide that moves both joints and camera must settle on where the anchor
  // ENDS UP, not where it was at slide entry
  let cameraTrack: CameraTargetSpec | null = null
  /** how long the flight has followed its anchor, in seconds (FOLLOW_SECONDS) */
  let followed = 0

  // spring gains reset to these on every slide camera application — mirrors the
  // defaultGains pattern for PID, keeping backward navigation reversible (§4.3)
  const springDefaults = { omega: cameraCtl.spring.omega, zeta: cameraCtl.spring.zeta }

  function applyCameraSpec(
    spec: CameraTargetSpec,
    { snap, sceneDefaults }: { snap: boolean; sceneDefaults?: CameraTargetSpec },
  ): void {
    cameraTrack = null // never leave a previous slide's anchor spec live
    cameraCtl.spring.omega = spec.spring?.omega ?? springDefaults.omega
    cameraCtl.spring.zeta = spec.spring?.zeta ?? springDefaults.zeta

    // boundary entries must not depend on the outgoing scene's pose (§4.1):
    // seed position-less specs from the scene's default framing
    let seed: CameraPose | undefined
    if (snap && !spec.offset && sceneDefaults?.offset) {
      seed = resolveCameraPose(sceneDefaults) ?? undefined
    }
    const pose = resolveCameraPose(spec, seed)
    if (!pose) {
      if (snap) {
        // content typo (unknown anchor): degrade to a warning, but still
        // complete the handback so the camera state machine stays sane
        cameraCtl.cancel()
        controls.target.copy(cameraCtl.lookTarget)
        controls.enabled = true
      }
      return
    }
    cameraTrack = typeof spec.lookAt === 'string' ? spec : null
    followed = 0
    if (snap) {
      // scene boundary: hard cut (§4.1), then — for anchor targets — a zero-
      // length flight so tracking follows the anchor while the robot settles
      flushOrbitInertia()
      cameraCtl.snapTo(pose.position, pose.look)
      controls.target.copy(pose.look)
      controls.enabled = true
      if (cameraTrack) {
        controls.enabled = false
        cameraCtl.moveTo(pose.position, pose.look, controls.target)
      }
      return
    }
    flyTo(pose.position, pose.look)
  }

  const feature: Feature = {
    name: 'camera',
    // on a slide with a scene: its view, merged over the scene's (as its joints are)
    start: ({ slide, scene, boundary }) => {
      if (!scene || !slide.scene) return
      const spec = mergeCameraSpec(scene.defaults.camera, slide.effective.camera)
      if (spec) applyCameraSpec(spec, { snap: boundary, sceneDefaults: scene.defaults.camera })
    },
    // after the motion (a view that looks at an anchor follows it), before the render
    afterMotion: (_now, dt) => {
      if (cameraCtl.active) {
        if (cameraTrack) {
          // a long frame (a scene built just before the slide, a tab back from the background)
          // counts as 0.1 s, as the trajectory's does: the follow lasts its time from the entry
          followed += Math.min(Math.max(dt, 0), 0.1)
          if (followed >= FOLLOW_SECONDS && moving()) {
            // a feature keeps the anchor moving (idle): stop following, and come to rest
            // where it was last aimed at, which hands the view back below
            cameraTrack = null
          } else {
            // follow the anchor while joints are still moving (mid-flight re-target);
            // when the next slide changes scenes, there's no scene for some frames,
            // and then another's, until its slide starts: the flight keeps its target
            const pose = resolveCameraPose(cameraTrack, undefined, true)
            if (pose) cameraCtl.moveTo(pose.position, pose.look, controls.target)
          }
        }
        if (cameraCtl.drive()) {
          // settled this frame — hand the pose back to the orbit camera
          cameraTrack = null
          controls.target.copy(cameraCtl.lookTarget)
          controls.enabled = true
        }
      } else {
        controls.update()
        cameraCtl.syncIdle(controls.target)
      }
    },
    settling: () => cameraCtl.active,
  }
  return { feature, controls, cameraCtl }
}
