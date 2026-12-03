// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
export interface PidParams {
    kp: number;
    ki?: number;
    kd?: number;
    outMin?: number;
    outMax?: number;
}
/**
 * Textbook PID: τ = Kp·e + Ki·∫e·dt + Kd·ė (spec §5). Derivative is on the
 * error, so a setpoint step produces a real (clamped) derivative kick — that
 * is the behavior the course discusses, not an artifact to hide. Only the
 * very first step suppresses d, since ė is undefined without history.
 *
 * The integral is stored pre-weighted by Ki (iTerm = Σ Ki·e·dt): with Ki=0
 * nothing accumulates, so raising Ki live is bumpless instead of dumping the
 * session's dormant error history as torque. Anti-windup is conditional
 * integration — the integral does not grow while the output is saturated in
 * the direction of the error.
 */
export declare class PID {
    kp: number;
    ki: number;
    kd: number;
    outMin: number;
    outMax: number;
    private iTerm;
    private ePrev;
    constructor({ kp, ki, kd, outMin, outMax }: PidParams);
    step(measured: number, setpoint: number, dt: number): number;
    /** hard stops and scene restores clear accumulated integral state */
    resetIntegral(): void;
    reset(): void;
}
