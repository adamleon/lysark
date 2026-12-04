import type { EngineModule } from '../api'
import { createTrajectory } from './trajectory/feature'
import { addTrajectoryWidgets } from './trajectory/widgets'

/**
 * Robotics in the page (docs/robotics.md): the trajectory feature and the six
 * widgets that read and drive it, installed after the engine's own camera,
 * labels and idle, and its slider, and before the described widgets the deck
 * brings, plot and a course's own, which take the place of one of the six of
 * their type (src/engine/modules.ts, src/main.ts).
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
