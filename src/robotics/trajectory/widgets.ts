import type { WidgetBuilders } from '../../overlay/widgets'
import { createSlider } from '../../overlay/widgets/slider'
import type { RobotScene } from '../robot-scene'
import { createCompare } from '../widgets/compare-curve'
import { createCurve } from '../widgets/curve'
import { createJointGraph } from '../widgets/joints-graph'
import { createToggle } from '../widgets/toggle'
import { createTransport } from '../widgets/transport'
import type { TrajectoryState } from './feature'

/**
 * The six robotics widgets' builders (src/overlay/widgets.ts): each reads or
 * drives the slide's trajectory through its state. They are built after the
 * trajectory has started on the slide (the slide engine enters a slide before
 * it shows its widgets), so the joints graph has its samples.
 */
export function addTrajectoryWidgets(widgets: WidgetBuilders, state: TrajectoryState): void {
  // curve plots an analytic profile — no channel binding, no active scene needed.
  // Its plot is over normalized time, so its marker shows the leg's time, as the
  // comparison's does, not s (the profile's s at that time is where the curve is)
  widgets.add('curve', (spec) =>
    createCurve({
      label: spec.label,
      profile: spec.profile,
      show: spec.show,
      phase: () => state.time,
    }),
  )
  // path: a manual slider for the shared path parameter s (scrubs q(s))
  widgets.add('path', (spec, ctx) => ({
    el: createSlider({
      label: spec.label ?? 's',
      min: 0,
      max: 1,
      step: 0.005,
      value: state.s,
      format: (v) => v.toFixed(2),
      onInput: (v) => {
        state.s = v
        ctx.wake()
      },
    }).el,
  }))
  // toggle: swap which overlaid robot is solid vs. ghost (comparison slide)
  widgets.add('toggle', (spec, ctx) => ({
    el: createToggle({
      labels: spec.labels,
      heading: spec.label,
      // the choice made on this slide, also when the slide is built again (the panel's C)
      initial: state.solid,
      onToggle: (solidIndex) => {
        state.solid = solidIndex
        ;(ctx.scene() as RobotScene | null)?.setSolid?.(solidIndex)
        ctx.wake()
      },
    }).el,
  }))
  // transport: Run/Pause + normalized-time scrub for a `control: time` slide
  widgets.add('transport', (spec, ctx) =>
    createTransport({
      label: spec.label,
      isRunning: () => state.running,
      setRunning: (running) => {
        state.running = running
        ctx.wake()
      },
      getTime: () => state.time,
      setTime: (u) => {
        state.time = Math.min(Math.max(u, 0), 1)
        state.running = false // scrubbing pauses the loop
        ctx.wake()
      },
    }),
  )
  // compare: one quantity (pos/vel/acc) plotted for two profiles at once
  widgets.add('compare', (spec) =>
    createCompare({
      label: spec.label,
      profiles: spec.profiles,
      labels: spec.labels,
      quantities: spec.quantities,
      phase: () => state.time,
    }),
  )
  // jointgraph: the driven joints' values vs s (PTP straight, Lin curved)
  widgets.add('jointgraph', (spec) => {
    const samples = state.samples
    if (!samples || samples.series.length === 0) return null
    return createJointGraph({
      label: spec.label,
      s: samples.s,
      series: samples.series,
      phase: () => state.s,
    })
  })
}
