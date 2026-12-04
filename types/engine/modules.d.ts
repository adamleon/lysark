// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type * as THREE from 'three';
import type { Features } from './features.js';
import type { WidgetBuilders } from '../overlay/widgets.js';
/**
 * What an engine module is given when it is installed (docs/features.md): it
 * adds its features (src/engine/features.ts) and its widgets' builders
 * (src/overlay/widgets.ts) after the engine's own features and slider, before
 * the first slide and before the described widgets the deck brings (plot, and
 * a course's own, which take the place of a module's of their type: src/main.ts,
 * docs/course-widgets.md). Robotics is one (src/robotics/runtime.ts).
 */
export interface EngineHost {
    features: Features;
    widgets: WidgetBuilders;
    /** the 3D world outside every scene, for what a module draws across scenes (the trajectories' traces); never text (§4.2) */
    world: THREE.Object3D;
    /** asks for frames */
    wake(): void;
    /**
     * the page is being made into the PDF (the print theme: `lysark pdf`, or `?theme=print` to
     * preview it): a feature that moves on its own holds one pose that stands for its motion, so
     * every export takes the same picture (the trajectory holds the end of its leg, docs/features.md)
     */
    printing: boolean;
}
export interface EngineModule {
    name: string;
    install(host: EngineHost): void;
}
