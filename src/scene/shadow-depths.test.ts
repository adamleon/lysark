import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { freeShadowDepths, watchShadowDepths } from './shadow-depths'

describe("the shadow map's own materials (three.js 0.185 keeps a scene's texture in them)", () => {
  /** a renderer as far as the watch needs one: its renderBufferDirect, which the shadow map draws every caster with */
  const renderer = () => {
    const drawn = vi.fn()
    return { drawn, renderer: { renderBufferDirect: drawn } as unknown as THREE.WebGLRenderer }
  }
  const camera = new THREE.PerspectiveCamera()
  const geometry = new THREE.BufferGeometry()
  // as WebGLShadowMap draws a caster: no scene (@types/three says a scene, and a geometry group)
  const shadow = (on: THREE.WebGLRenderer, object: THREE.Object3D, material: THREE.Material) =>
    on.renderBufferDirect(camera, null as unknown as THREE.Scene, geometry, material, object, null as unknown as THREE.GeometryGroup)
  const disposed = (material: THREE.Material) => {
    const freed = vi.fn()
    material.addEventListener('dispose', freed)
    return freed
  }

  it('are told to it as the renderer draws a shadow with one, whatever the caster, and freed with no texture before the sweep', () => {
    const { drawn, renderer: gl } = renderer()
    watchShadowDepths(gl)
    watchShadowDepths(gl)
    const texture = new THREE.Texture()
    const depth = new THREE.MeshDepthMaterial({ map: texture })
    const distance = new THREE.MeshDistanceMaterial()
    const freed = [disposed(depth), disposed(distance)]
    const caster = new THREE.Mesh()
    shadow(gl, caster, depth)
    shadow(gl, caster, depth)
    // a caster with an onBeforeShadow of its own, as three's BatchedMesh has, is drawn the same way
    const batched = new THREE.BatchedMesh(1, 3, 3)
    shadow(gl, batched, distance)
    // each draw is the renderer's own, once, as it was asked for
    expect(drawn).toHaveBeenCalledTimes(3)
    expect(drawn.mock.calls[2]).toEqual([camera, null, geometry, distance, batched, null])

    // not a caster's own depth material, which is the scene's and swept with it, nor what isn't a shadow's
    const own = new THREE.MeshDepthMaterial({ map: texture })
    const custom = new THREE.Mesh()
    custom.customDepthMaterial = own
    shadow(gl, custom, own)
    const blur = new THREE.ShaderMaterial()
    shadow(gl, new THREE.Mesh(), blur)
    const seen = new THREE.MeshDepthMaterial()
    gl.renderBufferDirect(camera, new THREE.Scene(), geometry, seen, new THREE.Mesh(), null as unknown as THREE.GeometryGroup)
    const untouched = [disposed(own), disposed(blur), disposed(seen)]

    freeShadowDepths()
    expect(freed.map((f) => f.mock.calls.length)).toEqual([1, 1])
    expect(depth.map).toBeNull()
    expect(untouched.map((f) => f.mock.calls.length)).toEqual([0, 0, 0])
    expect(own.map).toBe(texture)
    // the texture is the scene's: the sweep frees it
    expect(texture.version).toBe(0)
    // each once: none since
    freeShadowDepths()
    expect(freed.map((f) => f.mock.calls.length)).toEqual([1, 1])
  })

  it('frees each though one throws, says the first, and is clear after', () => {
    const { renderer: gl } = renderer()
    watchShadowDepths(gl)
    const broken = new THREE.MeshDepthMaterial()
    broken.dispose = () => {
      throw new Error('lost context')
    }
    const after = new THREE.MeshDistanceMaterial()
    const freed = disposed(after)
    shadow(gl, new THREE.Mesh(), broken)
    shadow(gl, new THREE.Mesh(), after)
    expect(() => freeShadowDepths()).toThrow('lost context')
    expect(freed).toHaveBeenCalledOnce()
    expect(() => freeShadowDepths()).not.toThrow()
  })
})
