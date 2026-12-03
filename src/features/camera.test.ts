import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MotionSystem } from '../engine/motion-system'
import type { SlideEntry } from '../engine/features'
import type { SceneLayer } from '../scene/scene-layer'
import { createCamera } from './camera'

/** an element as much as the orbit controls use one */
function element() {
  const listens = { addEventListener: () => undefined, removeEventListener: () => undefined }
  return { ...listens, style: {}, getRootNode: () => listens, ownerDocument: listens }
}

/** the camera feature over a scene whose anchors the test changes; `moving`: whether a feature moves joints on purpose */
function camera({ moving }: { moving?: () => boolean } = {}) {
  const sceneLayer = { camera: new THREE.PerspectiveCamera(), renderer: { domElement: element() } } as unknown as SceneLayer
  const tool = new THREE.Object3D()
  tool.position.set(0.5, 0.6, 0)
  let anchors: Record<string, THREE.Object3D> | undefined = { tool0: tool }
  const motion = new MotionSystem()
  const { feature, cameraCtl, controls } = createCamera({ sceneLayer, motion, anchors: () => anchors, moving })
  let t = 0
  /** a frame of the page's loop, `dt` seconds after the last, the tool where `at` puts it at that time (in seconds) */
  const frame = (at: (t: number) => [number, number, number], dt = 1 / 60) => {
    t += dt
    tool.position.set(...at(t))
    motion.step(dt)
    feature.afterMotion!(t * 1000, dt)
  }
  /** enters a slide of the scene that looks at this anchor */
  const enter = (lookAt: string) =>
    feature.start!({
      slide: { scene: 'agilus', effective: { camera: { lookAt, offset: [1.5, 0.7, 1.5] } } },
      scene: { defaults: {} },
      boundary: false,
      now: 0,
    } as unknown as SlideEntry)
  return { feature, cameraCtl, controls, enter, tool, frame, setAnchors: (next: typeof anchors) => (anchors = next) }
}

/** the tool as idle sweeps it: it never stops */
const sweeping = (t: number): [number, number, number] => [0.5 + 0.2 * Math.sin(2 * t), 0.6, 0.1 * Math.cos(2 * t)]

afterEach(() => vi.restoreAllMocks())

describe('the camera feature (src/features/camera.ts)', () => {
  it('says once when a slide looks at an anchor its scene has not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    camera().enter('tool9')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith("camera lookAt: unknown anchor 'tool9'")
  })

  it('follows the anchor while it flies, and keeps its target, saying nothing, while the scene changes under it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { feature, cameraCtl, enter, setAnchors, tool } = camera()
    const moveTo = vi.spyOn(cameraCtl, 'moveTo')
    enter('tool0')
    expect(cameraCtl.active).toBe(true)
    // the robot moves the tool while the camera is on its way: each frame aims at where it is
    tool.position.set(0.2, 0.9, 0.1)
    moveTo.mockClear()
    feature.afterMotion!(0, 1 / 60)
    expect(moveTo).toHaveBeenCalledTimes(1)
    const [position, look] = moveTo.mock.calls[0]
    expect(look.toArray()).toEqual([0.2, 0.9, 0.1])
    expect(position.toArray().map((x) => +x.toFixed(9))).toEqual([1.7, 1.6, 1.6])
    // the next slide is another scene's: the old one is put away while the new one is built,
    // with the flight still on its way, and frames go on
    moveTo.mockClear()
    setAnchors(undefined)
    for (let i = 0; i < 5; i++) feature.afterMotion!(0, 1 / 60)
    setAnchors({})
    feature.afterMotion!(0, 1 / 60)
    expect(moveTo).not.toHaveBeenCalled()
    expect(cameraCtl.active).toBe(true)
    expect(warn).not.toHaveBeenCalled()
  })

  it('follows an anchor a feature keeps moving (idle) for two seconds, then comes to rest and hands the view back', () => {
    const { cameraCtl, controls, enter, frame } = camera({ moving: () => true })
    const moveTo = vi.spyOn(cameraCtl, 'moveTo')
    enter('tool0')
    moveTo.mockClear()
    // each frame of the first two seconds aims at where the tool is, and none after
    for (let i = 0; i < 180; i++) frame(sweeping)
    expect(moveTo.mock.calls.length).toBeGreaterThanOrEqual(119)
    expect(moveTo.mock.calls.length).toBeLessThanOrEqual(120)
    // the flight comes to rest where it last aimed, though the tool sweeps on, and the
    // orbit controls get the view back: the slide's labels, which wait for it, can show
    let frames = 0
    while (cameraCtl.active && frames++ < 600) frame(sweeping)
    expect(cameraCtl.active).toBe(false)
    expect(controls.enabled).toBe(true)
    expect(frames).toBeLessThan(600)
  })

  it('follows for two seconds from the entry though its first frame is long (a scene built just before it)', () => {
    const { cameraCtl, enter, frame } = camera({ moving: () => true })
    const moveTo = vi.spyOn(cameraCtl, 'moveTo')
    enter('tool0')
    moveTo.mockClear()
    // the first frame comes a second late, as after a robot's build: it counts as a tenth of one
    frame(sweeping, 1)
    for (let i = 0; i < 180; i++) frame(sweeping)
    expect(moveTo.mock.calls.length).toBeGreaterThanOrEqual(114)
    expect(moveTo.mock.calls.length).toBeLessThanOrEqual(116)
  })

  it('follows an anchor to the end while nothing moves it on purpose: joints that ring come to rest', () => {
    const { cameraCtl, controls, enter, frame } = camera({ moving: () => false })
    enter('tool0')
    // the tool swings for four seconds, as a joint with a low kd rings, then stops
    const ringing = (t: number): [number, number, number] =>
      t < 4 ? [0.5 + 0.3 * Math.exp(-t) * Math.sin(6 * t), 0.6, 0] : [0.5, 0.6, 0]
    for (let i = 0; i < 240; i++) frame(ringing)
    expect(cameraCtl.active).toBe(true)
    let frames = 0
    while (cameraCtl.active && frames++ < 1200) frame(ringing)
    expect(cameraCtl.active).toBe(false)
    expect(controls.enabled).toBe(true)
    // it came to rest on where the tool ended up
    expect(cameraCtl.lookTarget.toArray().map((x) => +x.toFixed(2))).toEqual([0.5, 0.6, 0])
  })
})
