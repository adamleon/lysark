import type { WidgetSpec } from '../engine/slide-types'

/**
 * How the compiler reads a slide's widgets, one checker per type
 * (docs/registries.md). The engine's are slider and plot; a module adds its
 * own with useWidgetCheckers (robotics' six). A widget whose type has no
 * checker is an error that lists the types there are, in order.
 */
export interface WidgetChecker {
  type: string
  /** reads one widget, whose `type` is this one's: the spec the slide carries, or an error */
  check(raw: Record<string, unknown>, slideNo: number, ctx: WidgetCheckContext): WidgetSpec
}

/** what a checker gets besides the widget */
export interface WidgetCheckContext {
  /**
   * checks a channel the widget names under its `key` ('bind') against the slide's scene
   * (docs/scene-catalogue.md): one the scene doesn't have is an error at that key's line. A slide
   * without a scene, or a scene without a description, has nothing to check against
   */
  channel(name: string, key: string): void
}

let moduleCheckers: WidgetChecker[] = []

/** the modules' widget checkers, after the engine's own (src/compiler/modules.ts); replaces the ones before */
export function useWidgetCheckers(checkers: WidgetChecker[]): void {
  moduleCheckers = [...checkers]
}

/** the modules' checkers, in the order they were given */
export function moduleWidgetCheckers(): WidgetChecker[] {
  return moduleCheckers
}

/**
 * every checker: the engine's, the course's (its described widgets,
 * docs/course-widgets.md), then the modules'. A course's checker takes the
 * place of the engine's or a module's of its type, as its widget does
 * (mergeWidgets, vite-plugin-scenes.ts). A type given twice otherwise is an error
 */
export function allWidgetCheckers(engine: WidgetChecker[], course: WidgetChecker[] = []): WidgetChecker[] {
  const taken = new Set(course.map((checker) => checker.type))
  const checkers = [...engine.filter((checker) => !taken.has(checker.type)), ...course, ...moduleCheckers.filter((checker) => !taken.has(checker.type))]
  const types: string[] = []
  for (const checker of checkers) {
    if (types.includes(checker.type)) throw new Error(`the widget type '${checker.type}' is there twice`)
    types.push(checker.type)
  }
  return checkers
}
