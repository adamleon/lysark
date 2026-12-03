import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { freeTransmissionTargets, watchTransmissionTargets } from './transmission-targets'

describe('the picture three.js draws a see-through material from (three.js 0.185 keeps it for the page)', () => {
  const camera = new THREE.PerspectiveCamera()
  const geometry = new THREE.BufferGeometry()
  /**
   * a renderer as far as the watch needs one: its renderBufferDirect, which
   * gives every material it draws the picture's texture, as three's gives a
   * see-through one (so the watch, not this, tells them apart), and its properties
   */
  const renderer = (target: THREE.WebGLRenderTarget) => {
    const properties = new WeakMap<object, Record<string, unknown>>()
    const get = (of: object) => {
      if (!properties.has(of)) properties.set(of, {})
      return properties.get(of)!
    }
    const drawn = vi.fn((...args: unknown[]) => {
      get(args[3] as object).uniforms = { transmissionSamplerMap: { value: target.texture } }
    })
    return { drawn, gl: { renderBufferDirect: drawn, properties: { get } } as unknown as THREE.WebGLRenderer }
  }
  const draw = (gl: THREE.WebGLRenderer, scene: THREE.Scene | null, material: THREE.Material) =>
    gl.renderBufferDirect(camera, scene as THREE.Scene, geometry, material, new THREE.Mesh(), null as unknown as THREE.GeometryGroup)
  const disposed = (target: THREE.RenderTarget) => {
    const freed = vi.fn()
    target.addEventListener('dispose', freed)
    return freed
  }

  it('is told to it as the renderer draws a see-through material, and freed before the sweep, once', () => {
    const target = new THREE.WebGLRenderTarget(4, 4)
    const freed = disposed(target)
    const { drawn, gl } = renderer(target)
    watchTransmissionTargets(gl)
    watchTransmissionTargets(gl)
    const glass = new THREE.MeshPhysicalMaterial({ transmission: 1 })
    draw(gl, new THREE.Scene(), glass)
    draw(gl, new THREE.Scene(), glass)
    // each draw is the renderer's own, once, as it was asked for
    expect(drawn).toHaveBeenCalledTimes(2)
    freeTransmissionTargets()
    expect(freed).toHaveBeenCalledOnce()
    // none since
    freeTransmissionTargets()
    expect(freed).toHaveBeenCalledOnce()
  })

  it("isn't told an opaque material's draw, nor a shadow's (no scene)", () => {
    const target = new THREE.WebGLRenderTarget(4, 4)
    const freed = disposed(target)
    const { gl } = renderer(target)
    watchTransmissionTargets(gl)
    draw(gl, new THREE.Scene(), new THREE.MeshPhysicalMaterial({ transmission: 0 }))
    draw(gl, new THREE.Scene(), new THREE.MeshStandardMaterial())
    draw(gl, null, new THREE.MeshPhysicalMaterial({ transmission: 1 }))
    freeTransmissionTargets()
    expect(freed).not.toHaveBeenCalled()
  })

  it('frees each though one throws, says the first, and is clear after', () => {
    const broken = new THREE.WebGLRenderTarget(4, 4)
    broken.dispose = () => {
      throw new Error('lost context')
    }
    const after = new THREE.WebGLRenderTarget(4, 4)
    const freed = disposed(after)
    const first = renderer(broken).gl
    const second = renderer(after).gl
    watchTransmissionTargets(first)
    watchTransmissionTargets(second)
    draw(first, new THREE.Scene(), new THREE.MeshPhysicalMaterial({ transmission: 1 }))
    draw(second, new THREE.Scene(), new THREE.MeshPhysicalMaterial({ transmission: 1 }))
    expect(() => freeTransmissionTargets()).toThrow('lost context')
    expect(freed).toHaveBeenCalledOnce()
    expect(() => freeTransmissionTargets()).not.toThrow()
  })
})
