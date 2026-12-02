import { moduleSlideKeys, useSlideKeys, type SlideKey } from './slide-keys'
import { moduleWidgetCheckers, useWidgetCheckers, type WidgetChecker } from './widget-checkers'

/**
 * An engine module's compile half (docs/registries.md): what it adds to what
 * a slide can say, the keys after the built-in ones and its widgets' types.
 * Robotics' is src/robotics/compile.ts. It runs where slides compile, in the
 * build, the editor panel and the tests, so it imports no three.js and no DOM.
 * Its page half is src/engine/modules.ts's EngineModule.
 */
export interface CompileModule {
  name: string
  slideKeys?: SlideKey[]
  widgets?: WidgetChecker[]
}

/**
 * The modules the compiler knows from now on, after the engine's own, in
 * order; replaces the ones before. Each place that compiles calls it first,
 * as it fills the scene catalogue: the build (vite-plugin-scenes.ts), the
 * editor runtime (src/editor/runtime.ts) and the tests (src/test-setup.ts).
 */
export function useModules(modules: readonly CompileModule[]): void {
  const names = modules.map((module) => module.name)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice) throw new Error(`the module '${twice}' is there twice`)
  useSlideKeys(modules.flatMap((module) => module.slideKeys ?? []))
  useWidgetCheckers(modules.flatMap((module) => module.widgets ?? []))
}

/** what the modules added, to give back after a test changes it */
export function usedModules(): CompileModule {
  return { name: 'modules', slideKeys: moduleSlideKeys(), widgets: moduleWidgetCheckers() }
}
