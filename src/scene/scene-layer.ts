import * as THREE from 'three'
import { themeColor } from '../theme'

/**
 * Owns ONLY the persistent pieces (spec §4): the single WebGLRenderer +
 * canvas, the camera, and an empty Scene with a background color. All world
 * content — lights, ground, robots — belongs to scene modules (§7) so M4's
 * suspend/dispose contract can free every scene-owned GPU resource.
 *
 * The view is the size of `frame`, the stage (src/stage.ts), not the window's:
 * the same in the student file, where the stage fills the window, and the
 * stage's fixed 16:9 size where the editor panel sets one.
 */
export class SceneLayer {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  /** the view's size in CSS pixels, as last set (the stage's layout size) */
  width: number
  height: number
  /**
   * How far right of the middle the view's centre sits, as a fraction of its
   * width: the split layout centres the scene in the right half (0.25). The
   * view is shifted, not cropped, so the camera, the anchored labels and the
   * editor's handles all see the same picture. 0 = centred.
   */
  private viewShift = 0

  constructor(
    container: HTMLElement,
    private readonly frame: HTMLElement = container,
  ) {
    ;[this.width, this.height] = this.frameSize()
    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setPixelRatio(this.pixelRatio())
    this.renderer.setSize(this.width, this.height)
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    container.appendChild(this.renderer.domElement)

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(themeColor('--background'))

    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.01, 100)
    this.camera.position.set(1.4, 1.1, 1.4)

    // the stage changes size with the window, and in the panel when its 16:9
    // shape is switched; 'resize' also covers a new pixel ratio (the window
    // moved to another monitor, or the browser zoomed)
    window.addEventListener('resize', this.onResize)
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(this.onResize).observe(frame)
  }

  /** the stage's layout size; the window's while the stage has none yet */
  private frameSize(): [number, number] {
    const w = this.frame.clientWidth
    const h = this.frame.clientHeight
    return w > 0 && h > 0 ? [w, h] : [window.innerWidth, window.innerHeight]
  }

  /**
   * Device pixels per CSS pixel, at most 2. When the stage shows smaller than
   * its layout size (the panel's 16:9 shape, scaled to fit), the view renders
   * at the size it shows, not at 1600×900.
   */
  private pixelRatio(): number {
    const ratio = Math.min(window.devicePixelRatio, 2)
    const w = this.frame.clientWidth
    const shown = this.frame.getBoundingClientRect().width
    // a stage that fills the window shows at its own size, give or take rounding
    return w > 0 && shown > 0 && shown / w < 0.99 ? ratio * (shown / w) : ratio
  }

  private onResize = () => {
    ;[this.width, this.height] = this.frameSize()
    this.renderer.setPixelRatio(this.pixelRatio())
    this.camera.aspect = this.width / this.height
    this.camera.updateProjectionMatrix()
    this.applyViewShift()
    this.renderer.setSize(this.width, this.height)
  }

  /** where the view's centre sits: 0 in the middle, 0.25 in the middle of the right half */
  setViewShift(fraction: number): void {
    if (fraction === this.viewShift) return
    this.viewShift = fraction
    this.applyViewShift()
  }

  private applyViewShift(): void {
    if (this.viewShift !== 0) {
      this.camera.setViewOffset(this.width, this.height, -this.viewShift * this.width, 0, this.width, this.height)
    } else if (this.camera.view?.enabled) {
      this.camera.clearViewOffset()
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera)
  }
}
