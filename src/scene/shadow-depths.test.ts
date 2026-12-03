import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { freeShadowDepths, watchShadowDepths } from './shadow-depths'

describe("the shadow map's own materials (three.js 0.185 keeps a scene's texture in them)", () => {
  const renderer = {} as THREE.WebGLRenderer
  const camera = new THREE.PerspectiveCamera()
  // as WebGLShadowMap calls it: the object drawn, and a group only for a mesh drawn in groups (@types/three says a scene and a group)
  const shadow = (object: THREE.Object3D, depth: THREE.Material) =>
    object.onBeforeShadow(renderer, object as THREE.Scene, camera, camera, new THREE.BufferGeometry(), depth, null as unknown as THREE.Group)

  it('are told to it as three draws a caster with one, and freed with no texture before the sweep', () => {
    watchShadowDepths()
    watchShadowDepths()
    const texture = new THREE.Texture()
    const depth = new THREE.MeshDepthMaterial({ map: texture })
    const distance = new THREE.MeshDistanceMaterial()
    const disposed = vi.fn()
    depth.addEventListener('dispose', disposed)
    distance.addEventListener('dispose', disposed)
    const caster = new THREE.Mesh()
    shadow(caster, depth)
    shadow(caster, depth)
    shadow(new THREE.Mesh(), distance)
    // an object with an onBeforeShadow of its own: its own runs, and that object alone tells nothing
    const own = vi.fn()
    const custom = new THREE.Mesh()
    custom.onBeforeShadow = own
    const unseen = new THREE.MeshDepthMaterial()
    shadow(custom, unseen)
    expect(own).toHaveBeenCalledOnce()

    freeShadowDepths()
    expect(disposed).toHaveBeenCalledTimes(2)
    expect(depth.map).toBeNull()
    // the texture is the scene's: the sweep frees it
    expect(texture.version).toBe(0)
    // each once: none since
    freeShadowDepths()
    expect(disposed).toHaveBeenCalledTimes(2)
  })
})
