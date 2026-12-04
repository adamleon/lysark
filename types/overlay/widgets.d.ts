// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { SceneInstance } from '../engine/scene-types.js';
import type { WidgetSpec } from '../engine/slide-types.js';
import type { WidgetHandle } from './overlay.js';
/**
 * What a widget builder gets besides its spec: the active scene, asked when
 * the widget is built and again whenever the widget needs it (a toggle's
 * click), and `wake`, which asks for frames after the widget changed
 * something on a slide that may have come to rest.
 */
export interface WidgetContext {
    /** the scene shown; null on a slide without one, and on one whose scene couldn't be shown */
    scene(): SceneInstance | null;
    wake(): void;
}
/**
 * builds a widget from its spec, or gives null (and says why in the console)
 * when it can't. A course's widget names its own spec (docs/course-widgets.md):
 * any with a `type`, which needn't be among WidgetSpecs
 */
export type WidgetBuilder<S extends {
    type: string;
} = WidgetSpec> = (spec: S, ctx: WidgetContext) => WidgetHandle | null;
/**
 * The widget builders by type (step 13 of lysark-for-others-proposal.md,
 * docs/features.md): each widget type a slide can have is built by the builder
 * added for it, the engine's own (slider, plot) and those a module brings
 * (robotics' six), and the course's own (docs/course-widgets.md), which take
 * the place of the others of their type. The compiler has already checked
 * each spec.
 */
export declare class WidgetBuilders {
    private readonly ctx;
    private readonly builders;
    constructor(ctx: WidgetContext);
    /** the types there is a builder for, in the order they were added */
    get types(): string[];
    /**
     * the builder of `type`. One there already is an error, unless `replace`,
     * which a course's widget is added with: it takes the place of the engine's
     * or a module's of its type, as the build said (vite-plugin-scenes.ts, mergeWidgets)
     */
    add<T extends WidgetSpec['type']>(type: T, build: WidgetBuilder<Extract<WidgetSpec, {
        type: T;
    }>>, replace?: boolean): void;
    build(spec: WidgetSpec): WidgetHandle | null;
}
