import type { SceneInstance } from '../engine/scene-types'
import type { IkSolver } from './ik'

/**
 * A robot scene: a scene (src/engine/scene-types.ts) that may also have
 * inverse kinematics, for task-space trajectories, their traces and the
 * editor's tool ring (arm and agilus have it), and two robots one of which is
 * drawn as a ghost, for comparing two profiles (agilus-duo).
 */
export type RobotScene = SceneInstance & {
  ik?: IkSolver
  /** which robot is solid, 0 or 1; the other is the ghost */
  setSolid?(index: number): void
}
