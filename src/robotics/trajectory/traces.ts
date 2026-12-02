import * as THREE from 'three'
import type { TrajectorySpec } from '../../engine/slide-types'
import { themeColor } from '../../theme'
import type { IkSolver } from '../ik'

/**
 * A trajectory's reference paths (PTP curve / Lin straight line), geometry
 * only, never text (§4.2). Their group lives in the world beside the scene
 * roots, so it outlives a scene swap; the trajectory draws them on each slide
 * and takes them away when the slide is left.
 */
export function createTraces(world: THREE.Object3D): { draw(spec: TrajectorySpec, ik: IkSolver | null): void; clear(): void } {
  const group = new THREE.Group()
  group.name = 'trace-layer'
  world.add(group)

  function clear(): void {
    for (const child of group.children) {
      const line = child as THREE.Line
      line.geometry.dispose()
      ;(line.material as THREE.Material).dispose()
    }
    group.clear()
  }

  function line(points: THREE.Vector3[], color: string): void {
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    // the theme's colour exactly, whatever the tone mapping (docs/render-settings.md)
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false })
    group.add(new THREE.Line(geometry, material))
  }

  /** draw the requested reference paths from the slide's q₀/q_f via the scene FK */
  function draw(spec: TrajectorySpec, ik: IkSolver | null): void {
    clear()
    if (!ik || spec.trace.length === 0) return
    const names = Object.keys(spec.from)
    if (spec.trace.includes('joint')) {
      // PTP: FK of the joint-space straight line → a curve in task space
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 48; i++) {
        const s = i / 48
        const q: Record<string, number> = {}
        for (const n of names) q[n] = spec.from[n] + s * (spec.to[n] - spec.from[n])
        pts.push(ik.fk(q))
      }
      line(pts, themeColor('--accent-2')) // gold curve
    }
    if (spec.trace.includes('task')) {
      // Lin: the straight line between the two tool poses
      line([ik.fk(spec.from), ik.fk(spec.to)], themeColor('--ghost')) // green straight line
    }
  }

  return { draw, clear }
}
