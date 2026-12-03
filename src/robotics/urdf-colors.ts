import { THREE } from '../api'

/**
 * Reads a URDF's material colours as the sRGB they are written in. A URDF's
 * `<color rgba="0.22 0.24 0.28 1"/>` is a colour as a colour picker gives it
 * and as RViz shows it, but urdf-loader sets it with `Color.setRGB`, which
 * three.js takes as linear light, so the arm drew much lighter than its file
 * says: its graphite (#383d47) as #818690. This converts each material's
 * colour from sRGB once, also a material that links share by name. Only for a
 * robot whose colours come from its URDF: a Collada mesh's colours are already
 * converted by three.js's loader (the KUKA's), and would turn darker again.
 */
export function urdfColorsFromSrgb(robot: THREE.Object3D): void {
  const done = new Set<THREE.Material>()
  robot.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    for (const material of [object.material].flat() as THREE.Material[]) {
      if (done.has(material)) continue
      done.add(material)
      const color = (material as THREE.Material & { color?: THREE.Color }).color
      if (color instanceof THREE.Color) THREE.ColorManagement.colorSpaceToWorking(color, THREE.SRGBColorSpace)
    }
  })
}
