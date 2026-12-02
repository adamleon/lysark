import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { urdfColorsFromSrgb } from './urdf-colors'

/** a material as urdf-loader makes one from `<color rgba="r g b 1"/>`: setRGB, read as linear */
function urdfMaterial(r: number, g: number, b: number): THREE.MeshPhongMaterial {
  const material = new THREE.MeshPhongMaterial()
  material.color.setRGB(r, g, b)
  return material
}

describe('urdfColorsFromSrgb (src/robotics/urdf-colors.ts)', () => {
  it("gives each mesh the colour its URDF names, read as sRGB, once for a material links share", () => {
    const graphite = urdfMaterial(0.22, 0.24, 0.28)
    const steel = urdfMaterial(0.7, 0.72, 0.75)
    const signal = urdfMaterial(0.961, 0.773, 0.259)
    const robot = new THREE.Group()
    const box = new THREE.BoxGeometry()
    // graphite on two links, as a material named at the robot's level is
    robot.add(new THREE.Mesh(box, graphite), new THREE.Mesh(box, graphite))
    const link = new THREE.Group()
    link.add(new THREE.Mesh(box, [steel, signal]), new THREE.Mesh(box, new THREE.MeshNormalMaterial()))
    robot.add(link)
    expect(graphite.color.getHexString()).toBe('818690') // as urdf-loader leaves it: much lighter
    urdfColorsFromSrgb(robot)
    expect(graphite.color.getHexString()).toBe('383d47')
    expect(steel.color.getHexString()).toBe('b3b8bf')
    expect(signal.color.getHexString()).toBe('f5c542')
  })
})
