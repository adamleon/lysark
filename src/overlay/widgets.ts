import type { SceneInstance } from '../engine/scene-types'
import type { WidgetSpec } from '../engine/slide-types'
import type { WidgetHandle } from './overlay'

/**
 * What a widget builder gets besides its spec: the active scene, asked when
 * the widget is built and again whenever the widget needs it (a toggle's
 * click), and `wake`, which asks for frames after the widget changed
 * something on a slide that may have come to rest.
 */
export interface WidgetContext {
  /** the scene shown; null on a slide without one, and on one whose scene couldn't be shown */
  scene(): SceneInstance | null
  wake(): void
}

/**
 * builds a widget from its spec, or gives null (and says why in the console)
 * when it can't. A course's widget names its own spec (docs/course-widgets.md):
 * any with a `type`, which needn't be among WidgetSpecs
 */
export type WidgetBuilder<S extends { type: string } = WidgetSpec> = (spec: S, ctx: WidgetContext) => WidgetHandle | null

/**
 * The widget builders by type (step 13 of lysark-for-others-proposal.md,
 * docs/features.md): each widget type a slide can have is built by the builder
 * added for it, the engine's own (slider, plot) and those a module brings
 * (robotics' six), and the course's own (docs/course-widgets.md), which take
 * the place of the others of their type. The compiler has already checked
 * each spec.
 */
export class WidgetBuilders {
  private readonly builders = new Map<string, WidgetBuilder>()

  constructor(private readonly ctx: WidgetContext) {}

  /** the types there is a builder for, in the order they were added */
  get types(): string[] {
    return [...this.builders.keys()]
  }

  /**
   * the builder of `type`. One there already is an error, unless `replace`,
   * which a course's widget is added with: it takes the place of the engine's
   * or a module's of its type, as the build said (vite-plugin-scenes.ts, mergeWidgets)
   */
  add<T extends WidgetSpec['type']>(type: T, build: WidgetBuilder<Extract<WidgetSpec, { type: T }>>, replace = false): void {
    if (this.builders.has(type) && !replace) throw new Error(`the widget type '${type}' has a builder already`)
    this.builders.set(type, build as WidgetBuilder)
  }

  build(spec: WidgetSpec): WidgetHandle | null {
    const build = this.builders.get(spec.type)
    if (!build) {
      // the compiler let it through, so the lecture file left out what builds it
      console.error(`widget '${spec.type}': this lecture file has nothing that builds it`)
      return null
    }
    return build(spec, this.ctx)
  }
}
