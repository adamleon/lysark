import * as THREE from 'three'

/**
 * The tool handle (docs/scene-files.md, step 5c): a ring over the robot's tool
 * while the joint sliders are open. Dragging it moves the tool in the plane
 * that faces the camera, through where the tool was when the drag began; the
 * module that knows the robot finds the joints (robotics, by the scene's
 * inverse kinematics: src/robotics/editor.ts), which the runtime sets as the
 * sliders do. To move the tool nearer or farther, turn the view and drag
 * again. DOM over the canvas, in the VS Code panel only.
 */

/** what the handle needs of the scene shown; null when there is no tool to drag */
export interface ToolGrip {
  /** the robot and slide: a drag ends when they change */
  key: string
  camera: THREE.Camera
  /** the canvas the scene is drawn in: where the view is on screen */
  canvas: HTMLElement
  /** where the tool is now (world) */
  tool(): THREE.Vector3
  /** a drag begins: what moves the view under it (a camera flight) stops */
  begin(): void
  /** move the tool toward `target` (world); how far from it the tool is then (m) */
  moveTo(target: THREE.Vector3): number
}

export interface ToolHandle {
  /** follow the tool every frame (while the joint sliders are open), or hide and stop */
  setActive(on: boolean): void
}

/** the tool is there (m) */
const THERE = 0.001
/** a frame that brings the tool less nearer than this (m) is the edge of reach */
const NO_NEARER = 0.0002
/** the most a release spends on settling the tool (ms) */
const RELEASE_MS = 8

export function createToolHandle(grip: () => ToolGrip | null): ToolHandle {
  const el = document.createElement('div')
  el.className = 'lysark-tool-handle'
  el.title = "Drag to move the robot's tool"
  // the joint sliders are the way with the keyboard
  el.setAttribute('aria-hidden', 'true')
  // above the joint sliders (it may be under them in a narrow panel), below the Save … as dialog
  el.style.cssText =
    'position:fixed;z-index:1002;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;box-sizing:border-box;' +
    'border:2px solid var(--accent);background:rgba(var(--accent-rgb),0.25);cursor:grab;touch-action:none;display:none'
  document.addEventListener('DOMContentLoaded', () => document.body.append(el))
  if (document.readyState !== 'loading') document.body.append(el)

  let active = false
  let frame = 0
  /**
   * the drag in progress: the pointer that holds it, the robot and slide, its
   * plane, the grab point's offset from the tool, the pointer not yet
   * followed, and the point the tool is going to and how far it was from it
   */
  let drag: {
    id: number
    key: string
    plane: THREE.Plane
    offset: THREE.Vector3
    pointer: { x: number; y: number } | null
    target: THREE.Vector3 | null
    left: number
  } | null = null

  /** where a world point is on screen; null behind the camera */
  function screenOf(g: ToolGrip, p: THREE.Vector3): { x: number; y: number } | null {
    const ndc = p.clone().project(g.camera)
    if (ndc.z < -1 || ndc.z > 1) return null
    const rect = g.canvas.getBoundingClientRect()
    return { x: rect.left + ((ndc.x + 1) / 2) * rect.width, y: rect.top + ((1 - ndc.y) / 2) * rect.height }
  }

  /** the world point under the screen point (x, y) on `plane`; null if the ray misses it */
  function pointOn(g: ToolGrip, x: number, y: number, plane: THREE.Plane): THREE.Vector3 | null {
    const rect = g.canvas.getBoundingClientRect()
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2)
    const raycaster = new THREE.Raycaster()
    raycaster.setFromCamera(ndc, g.camera)
    return raycaster.ray.intersectPlane(plane, new THREE.Vector3())
  }

  /** the tool after the pointer: its latest place, then on toward it while it gets nearer */
  function follow(g: ToolGrip): void {
    if (!drag) return
    if (drag.pointer) {
      const p = pointOn(g, drag.pointer.x, drag.pointer.y, drag.plane)
      if (p) {
        drag.target = p.add(drag.offset)
        drag.left = Infinity
      }
      drag.pointer = null
    }
    if (drag.target) {
      // a fast move takes a few frames; it stops where the tool gets no nearer (the edge of reach)
      const left = g.moveTo(drag.target)
      if (left < THERE || drag.left - left < NO_NEARER) drag.target = null
      else drag.left = left
    }
  }

  function tick(): void {
    frame = 0
    if (!active) return
    const g = grip()
    // another slide or robot, or the slides' overview opened: the drag ends there
    if (drag && (!g || g.key !== drag.key)) end(false)
    if (g && drag) follow(g)
    const onScreen = g ? screenOf(g, g.tool()) : null
    // a tool off the view (in the bars around the panel's 16:9 stage) has no ring, unless dragged
    const rect = g ? g.canvas.getBoundingClientRect() : null
    const at =
      onScreen && rect && (drag || (onScreen.x >= rect.left && onScreen.x <= rect.right && onScreen.y >= rect.top && onScreen.y <= rect.bottom))
        ? onScreen
        : null
    if (at) {
      el.style.display = 'block'
      el.style.left = `${at.x}px`
      el.style.top = `${at.y}px`
    } else el.style.display = 'none'
    frame = requestAnimationFrame(tick)
  }

  /**
   * The drag ends. `last`: a release; the tool still goes to where it was let
   * go (the pointer's last move, if no frame followed it yet), as near as it gets
   */
  function end(last: boolean): void {
    const g = last && drag ? grip() : null
    if (g && drag && g.key === drag.key) {
      // a few more steps toward where it was let go, within a few milliseconds (the page waits meanwhile)
      const until = performance.now() + RELEASE_MS
      follow(g)
      for (let k = 0; k < 20 && drag.target && performance.now() < until; k++) follow(g)
    }
    drag = null
    el.style.cursor = 'grab'
    window.removeEventListener('pointermove', onMove, true)
    window.removeEventListener('pointerup', onUp, true)
    window.removeEventListener('pointercancel', onUp, true)
  }

  // only the pointer that holds the ring moves it (a second finger turns the view)
  const onMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    // the button let go outside the page
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) return end(true)
    drag.pointer = { x: e.clientX, y: e.clientY }
  }
  const onUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    end(e.type === 'pointerup')
  }
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || drag) return
    const g = grip()
    if (!g) return
    // not a tap on the slide, nor the start of turning the view
    e.preventDefault()
    e.stopPropagation()
    g.begin()
    const tool = g.tool()
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(g.camera.getWorldDirection(new THREE.Vector3()), tool)
    const grabbed = pointOn(g, e.clientX, e.clientY, plane)
    drag = {
      id: e.pointerId,
      key: g.key,
      plane,
      offset: grabbed ? tool.clone().sub(grabbed) : new THREE.Vector3(),
      pointer: null,
      target: null,
      left: Infinity,
    }
    try {
      el.setPointerCapture(e.pointerId) // the drag goes on outside the ring
    } catch {
      // a pointer the page can't capture: the window still hears it
    }
    el.style.cursor = 'grabbing'
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
  })
  el.addEventListener('pointerup', (e) => e.stopPropagation())
  // capture lost without a release reaching the page
  el.addEventListener('lostpointercapture', (e) => {
    if (drag && e.pointerId === drag.id) end(false)
  })

  return {
    setActive(on: boolean) {
      active = on
      if (on && !frame) frame = requestAnimationFrame(tick)
      if (!on) {
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        end(false)
        el.style.display = 'none'
      }
    },
  }
}
