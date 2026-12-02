import type * as THREE from 'three'
import type { Features } from './features'
import type { WidgetBuilders } from '../overlay/widgets'

/**
 * What an engine module is given when it is installed (docs/features.md): it
 * adds its features (src/engine/features.ts) and its widgets' builders
 * (src/overlay/widgets.ts) after the engine's own, before the first slide.
 * Robotics is one (src/robotics/runtime.ts); course code will be later
 * (steps 17 and 18 of lysark-for-others-proposal.md).
 */
export interface EngineHost {
  features: Features
  widgets: WidgetBuilders
  /** the 3D world outside every scene, for what a module draws across scenes (the trajectories' traces); never text (§4.2) */
  world: THREE.Object3D
  /** asks for frames */
  wake(): void
}

export interface EngineModule {
  name: string
  install(host: EngineHost): void
}
