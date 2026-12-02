import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { toolDragOf, type EditorModule, type ToolDrag } from './modules'

const drag = (x: number): ToolDrag => ({ tool: () => new THREE.Vector3(x, 0, 0), joints: () => ({}), step: () => null })

describe("the editor modules' tool drag", () => {
  it("is the first module's that gives one for the scene, or none", () => {
    const none: EditorModule = { name: 'none' }
    const gripper: EditorModule = { name: 'gripper', toolDrag: (scene) => ('gripper' in scene ? drag(1) : null) }
    const arm: EditorModule = { name: 'arm', toolDrag: () => drag(2) }
    expect(toolDragOf([none, gripper, arm], { gripper: true })!.tool().x).toBe(1)
    expect(toolDragOf([none, gripper, arm], {})!.tool().x).toBe(2)
    expect(toolDragOf([none, gripper], {})).toBeNull()
  })
})
