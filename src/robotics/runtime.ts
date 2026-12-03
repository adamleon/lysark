import type { EngineModule } from '../api'
import { createTrajectory } from './trajectory/feature'
import { addTrajectoryWidgets } from './trajectory/widgets'

/**
 * Robotics in the page (docs/robotics.md): the trajectory feature and the six
 * widgets that read and drive it, installed after the engine's own camera,
 * labels and idle, and its slider and plot (src/engine/modules.ts).
 */
const robotics: EngineModule = {
  name: 'robotics',
  install(host) {
    const trajectory = createTrajectory(host.world, host.printing)
    host.features.add(trajectory.feature)
    addTrajectoryWidgets(host.widgets, trajectory.state)
  },
}

export default robotics
