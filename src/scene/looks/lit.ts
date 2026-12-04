import type * as THREE from 'three'

/** three.js's materials that the scene's lights shade: what the looks change or outline */
export type Lit = THREE.MeshStandardMaterial | THREE.MeshPhongMaterial | THREE.MeshLambertMaterial

/** a standard (or physical), Phong or Lambert material: the pendulum, the arm, the KUKA, objects, models */
export function isLit(material: THREE.Material): material is Lit {
  const m = material as Partial<Record<'isMeshStandardMaterial' | 'isMeshPhongMaterial' | 'isMeshLambertMaterial', boolean>>
  return m.isMeshStandardMaterial === true || m.isMeshPhongMaterial === true || m.isMeshLambertMaterial === true
}

/**
 * a see-through material of the kind three.js draws from a picture of the
 * stage behind it (transmission above 0: a physical material's, a model's
 * KHR_materials_transmission), glass, say: the looks leave it as it is, as a
 * toon twin has no transmission, and three draws an outline's hull, which is
 * opaque, into that picture
 */
export function seeThrough(material: THREE.Material): boolean {
  return ((material as Partial<THREE.MeshPhysicalMaterial>).transmission ?? 0) > 0
}
