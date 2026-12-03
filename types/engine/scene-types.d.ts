// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type * as THREE from 'three';
import type { PidChannel } from './motion-system';
import type { SlideTargets } from './slide-types';
export interface GainDefaults {
    kp: number;
    ki: number;
    kd: number;
}
/**
 * Live scene per spec §7: owns its graph (including lights/ground — the
 * persistent SceneLayer owns none of the world), named anchors, motion
 * channels, and the serialize/restore/dispose lifecycle contract (§4.1).
 */
export interface SceneInstance {
    root: THREE.Object3D;
    anchors: Record<string, THREE.Object3D>;
    channels: Record<string, PidChannel>;
    /**
     * effective-target base for every slide of the scene's range (§4.3). A joint
     * its `joints` leave out defaults to the setpoint the channel is built with:
     * the scene manager fills them in, by assigning a new object, once the scene is built
     */
    defaults: SlideTargets;
    /**
     * gains restored on every slide enter, before widget overrides. A channel left
     * out keeps the gains it is built with: the scene manager fills them in, as the joints
     */
    defaultGains: Record<string, GainDefaults>;
    /**
     * called each time the deck leaves the scene, before its GPU resources are
     * freed; what it returns is given to restore(). The place to stop what the
     * scene's own code started: a frame loop, a timer, a listener, an element.
     * Called once too for a scene built but never shown (its build gave it after
     * the deck went on without it, or its objects couldn't be added), which is
     * then dropped
     */
    serialize(): unknown;
    /**
     * called each time the deck comes back to the scene after serialize()
     * returned, with what it returned (undefined too); the place to start that
     * again. Not after a serialize() that threw: the scene comes back as it was left
     */
    restore(state: unknown): void;
    /** full teardown — the fallback path when a scene is truly destroyed */
    dispose(): void;
}
export interface SceneModule {
    id: string;
    build(): SceneInstance | Promise<SceneInstance>;
}
