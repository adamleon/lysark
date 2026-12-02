import type * as THREE from 'three'

/**
 * A module's editor half (docs/registries.md): what it adds to the VS Code
 * panel, which only the panel loads (vite-plugin-scenes.ts,
 * `virtual:lysark-modules/editor`). Robotics is one (src/robotics/editor.ts).
 */
export interface EditorModule {
  name: string
  /**
   * the drag of the robot's tool in the scene shown (the page's scene
   * instance, window.__lysark.sceneManager.active), if the module knows the
   * robot; else null
   */
  toolDrag?(scene: object): ToolDrag | null
}

/** dragging a robot's tool (the ring, tool-handle.ts): the module turns the joints */
export interface ToolDrag {
  /** where the tool is now (world) */
  tool(): THREE.Vector3
  /** the joints now, by name */
  joints(): Record<string, number>
  /**
   * one step of the tool toward `target` (world), from the robot as it is: the
   * joints the step takes it to, and how far from the target the tool then is
   * (m); null if no step gets nearer. `rest`: the pose the joints the tool
   * doesn't need lean back to
   */
  step(target: THREE.Vector3, rest?: Record<string, number>): { joints: Record<string, number>; left: number } | null
}

/** the first drag of the tool the modules give for this scene, or null */
export function toolDragOf(modules: readonly EditorModule[], scene: object): ToolDrag | null {
  for (const module of modules) {
    const drag = module.toolDrag?.(scene)
    if (drag) return drag
  }
  return null
}
