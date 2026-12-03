// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { PID } from './pid.js';
import type { SpringDamper } from './spring-damper.js';
export interface Channel {
    /** advance one fixed timestep */
    step(dt: number): void;
    /** signed distance to target, for settle detection */
    error(): number;
    velocity(): number;
}
export interface PidChannelOptions {
    x0: number;
    pid: PID;
    /** hard joint stops; velocity zeroes on contact */
    min?: number;
    max?: number;
    apply?: (x: number) => void;
}
/**
 * PID torque on a unit-inertia joint: ẍ = τ, integrated twice (spec §5).
 * Gives the classic second-order response — ζ ≈ Kd / (2·√Kp), so small Kd
 * visibly overshoots and settles, which is the point of the lesson.
 */
export declare class PidChannel implements Channel {
    x: number;
    v: number;
    setpoint: number;
    readonly pid: PID;
    readonly min: number;
    readonly max: number;
    private readonly apply?;
    /**
     * Kinematic playback override (trajectory-planning lecture): when set, the
     * channel replays this exact position/velocity each step instead of running
     * the PID loop, so a time-scaling profile s(t) drives the joint EXACTLY — the
     * plotted acceleration IS the robot's acceleration, no controller lag to blur
     * the "geometrisk vs. fysisk glatt" distinction. Null resumes PID control.
     */
    playback: {
        x: number;
        v: number;
    } | null;
    constructor({ x0, pid, min, max, apply }: PidChannelOptions);
    step(dt: number): void;
    error(): number;
    velocity(): number;
}
export interface SpringChannelOptions {
    x0: number;
    spring: SpringDamper;
    apply?: (x: number) => void;
}
export declare class SpringChannel implements Channel {
    x: number;
    v: number;
    target: number;
    private readonly spring;
    private readonly apply?;
    constructor({ x0, spring, apply }: SpringChannelOptions);
    /** snap to a value with no transient (idle sync, scene restore) */
    reset(x: number): void;
    step(dt: number): void;
    error(): number;
    velocity(): number;
}
/**
 * Fixed-timestep integrator over all controlled scalars (spec §5).
 * Decoupled from rendering: whoever owns the frame loop calls step(elapsed).
 */
export declare class MotionSystem {
    static readonly DT: number;
    readonly channels: Map<string, Channel>;
    epsError: number;
    epsVelocity: number;
    private accumulator;
    private settledTime;
    add<T extends Channel>(name: string, channel: T): T;
    remove(name: string): void;
    step(elapsed: number): void;
    /**
     * true once every channel has been at rest on target for holdSeconds. A target
     * set since the last step counts at once, not at the next frame's step: the
     * PDF export asks between frames, right after a slide is entered
     * (scripts/export-pdf.mjs).
     */
    settled(holdSeconds?: number): boolean;
    private allWithinEps;
}
