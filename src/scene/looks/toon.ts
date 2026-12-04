import * as THREE from 'three'
import type { LookEntry, LookRun } from '../looks'
import { isLit, seeThrough, type Lit } from './lit'

/**
 * Toon shading (docs/looks.md): the scene's lit surfaces in a few flat bands
 * of light instead of a smooth fall-off, as in a drawing. While a frame draws,
 * each lit material (three.js's standard, Phong and Lambert: the pendulum and
 * the scene files' objects, the arm, the KUKA) is swapped for a toon twin with
 * its colours, maps and settings; the originals are back before the draw
 * returns. What isn't lit stays as it is: the grid, the traces, a frame's axes,
 * the floor's shadow; and glass (seeThrough), as a toon material can't draw
 * from three's picture of the stage behind it.
 */

/**
 * the share of the key light each band gets. three.js reads the gradient at
 * 0.5 + 0.5 * cos(the angle between the surface's normal and the light), so four bands
 * split at a right angle and at 60°: a surface turned away gets none of it
 * (the sky and ground light alone), one 60° to 90° off the light half, one
 * within 60° of it 0.9, which keeps a white model from burning out more than
 * it does without the look. The sky and ground light stays smooth: flattening
 * it would mean rewriting three.js's shader, for a look that reads as toon
 * without it (docs/looks.md).
 */
const BANDS = [0, 0, 0.5, 0.9]

/**
 * what a twin takes from its material when the material changes (three.js
 * counts that in its version: needsUpdate), besides the colours and the
 * opacity, which it takes every frame, as a scene changes those as it runs
 * (the ghost robot's tint)
 */
export const KEPT = [
  'map',
  'lightMap',
  'lightMapIntensity',
  'aoMap',
  'aoMapIntensity',
  'emissiveMap',
  'bumpMap',
  'bumpScale',
  'normalMap',
  'normalMapType',
  'displacementMap',
  'displacementScale',
  'displacementBias',
  'alphaMap',
  'alphaTest',
  'alphaHash',
  'alphaToCoverage',
  'side',
  'transparent',
  'blending',
  'depthWrite',
  'depthTest',
  'polygonOffset',
  'polygonOffsetFactor',
  'polygonOffsetUnits',
  'vertexColors',
  'wireframe',
  'toneMapped',
  'visible',
  'fog',
] as const

function start(ctx: { root: THREE.Object3D }): LookRun {
  const gradient = new THREE.DataTexture(new Uint8Array(BANDS.map((band) => Math.round(band * 255))), BANDS.length, 1, THREE.RedFormat)
  gradient.minFilter = THREE.NearestFilter
  gradient.magFilter = THREE.NearestFilter
  gradient.generateMipmaps = false
  gradient.needsUpdate = true
  /** each lit material's twin, made once while the scene has the material and it isn't glass, and the material's version it last took */
  const twins = new Map<Lit, { twin: THREE.MeshToonMaterial; version: number }>()

  function twinOf(original: Lit): THREE.MeshToonMaterial {
    let entry = twins.get(original)
    if (!entry) {
      // made new, never copied: Material.copy sends userData through JSON, and a scene keeps its own there
      entry = { twin: new THREE.MeshToonMaterial({ gradientMap: gradient }), version: -1 }
      twins.set(original, entry)
    }
    const { twin } = entry
    if (entry.version !== original.version) {
      const from = original as unknown as Record<string, unknown>
      const to = twin as unknown as Record<string, unknown>
      for (const key of KEPT) if (key in original) to[key] = from[key]
      twin.normalScale.copy(original.normalScale)
      twin.needsUpdate = true
      entry.version = original.version
    }
    twin.color.copy(original.color)
    twin.emissive.copy(original.emissive)
    twin.emissiveIntensity = original.emissiveIntensity
    twin.opacity = original.opacity
    return twin
  }

  return {
    render(frame) {
      const swapped: Array<[THREE.Mesh, THREE.Material | THREE.Material[]]> = []
      const seen = new Set<Lit>()
      const toon = (material: THREE.Material) => {
        if (!isLit(material) || seeThrough(material)) return material
        seen.add(material)
        return twinOf(material)
      }
      try {
        // the whole graph, not only what shows, so a twin isn't freed and made again as parts hide and show
        ctx.root.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          const material = mesh.material
          if (Array.isArray(material)) {
            const twins = material.map(toon)
            if (twins.some((twin, i) => twin !== material[i])) {
              swapped.push([mesh, material])
              mesh.material = twins
            }
          } else {
            const twin = toon(material)
            if (twin !== material) {
              swapped.push([mesh, material])
              mesh.material = twin
            }
          }
        })
        frame.draw()
      } finally {
        for (const [mesh, material] of swapped) mesh.material = material
        // a material the scene no longer has: its twin goes too
        for (const [original, { twin }] of twins) {
          if (seen.has(original)) continue
          twin.dispose()
          twins.delete(original)
        }
      }
    },
    dispose() {
      for (const { twin } of twins.values()) twin.dispose()
      twins.clear()
      gradient.dispose()
    },
  }
}

export const toon: LookEntry = { name: 'toon', start }
