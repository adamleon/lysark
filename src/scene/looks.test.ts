import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { LOOK_NAMES } from '../compiler/render-types'
import { LookSlot } from './look-slot'
import { LOOKS } from './looks'

describe('the named looks', () => {
  it('has an entry for every look the build knows by name, in the same order', () => {
    expect(LOOK_NAMES[0]).toBe('none')
    expect(LOOKS.map((entry) => entry.name)).toEqual(LOOK_NAMES.slice(1))
  })

  it('draws toon inside outline: the hulls on the originals, the twins on the meshes, and the hulls kept as they are', () => {
    const root = new THREE.Group()
    const material = new THREE.MeshStandardMaterial()
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material)
    const ghost = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.36 }))
    root.add(mesh, ghost)
    const slot = new LookSlot(LOOKS, () => '#000000')
    slot.want('toon outline')
    slot.show(root)
    let seen: { mesh: string; hull: string; ghost: string; ghostHulls: number } | undefined
    slot.render(() => {
      const hull = mesh.children.find((child) => child.name === 'look-outline') as THREE.Mesh
      seen = {
        mesh: (mesh.material as THREE.Material).type,
        hull: (hull.material as THREE.Material).type,
        ghost: (ghost.material as THREE.Material).type,
        ghostHulls: ghost.children.length,
      }
    })
    expect(seen).toEqual({ mesh: 'MeshToonMaterial', hull: 'ShaderMaterial', ghost: 'MeshToonMaterial', ghostHulls: 0 })
    expect(mesh.material).toBe(material)
    expect(mesh.children).toEqual([])
    slot.hide()
  })
})
