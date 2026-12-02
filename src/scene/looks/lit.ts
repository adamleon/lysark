import type * as THREE from 'three'

/** three.js's materials that the scene's lights shade: what the looks change or outline */
export type Lit = THREE.MeshStandardMaterial | THREE.MeshPhongMaterial | THREE.MeshLambertMaterial

/** a standard (or physical), Phong or Lambert material: the pendulum, the arm, the KUKA, objects, models */
export function isLit(material: THREE.Material): material is Lit {
  const m = material as Partial<Record<'isMeshStandardMaterial' | 'isMeshPhongMaterial' | 'isMeshLambertMaterial', boolean>>
  return m.isMeshStandardMaterial === true || m.isMeshPhongMaterial === true || m.isMeshLambertMaterial === true
}
