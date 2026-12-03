// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
export interface SpringParams {
    /** natural frequency ω (rad/s) */
    omega?: number;
    /** damping ratio ζ — 1 = critically damped */
    zeta?: number;
}
/**
 * Second-order spring-damper channel (camera moves, UI micro-interactions).
 * Semi-implicit Euler; parameters are the ω/ζ the course teaches (spec §5).
 */
export declare class SpringDamper {
    omega: number;
    zeta: number;
    constructor({ omega, zeta }?: SpringParams);
    step(x: number, target: number, v: number, dt: number): [number, number];
}
