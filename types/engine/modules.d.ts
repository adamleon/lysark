// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type * as THREE from 'three';
import type { Features } from './features.js';
import type { WidgetBuilders } from '../overlay/widgets.js';
/**
 * What an engine module is given when it is installed (docs/features.md): it
 * adds its features (src/engine/features.ts) and its widgets' builders
 * (src/overlay/widgets.ts) after the engine's own, before the first slide.
 * Robotics is one (src/robotics/runtime.ts); course code will be later
 * (steps 17 and 18 of lysark-for-others-proposal.md).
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
