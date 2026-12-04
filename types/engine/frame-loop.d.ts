// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/**
 * The deck's frame loop (spec §3). `frame` runs once per animation frame;
 * after each frame `more` says whether another is needed, and when it isn't
 * the loop stops entirely (no requestAnimationFrame at all) until start() is
 * called again, as any interaction or slide change does.
 *
 * An exception in a frame doesn't stop the loop: the next frame is asked for
 * as usual, and the exception is reported as an uncaught one would be, once
 * per distinct message on each slide (the deck calls forgetReported as it
 * enters a slide). So one bad frame doesn't freeze the rest of the lecture, an
 * error thrown on every frame of a slide doesn't flood the console, and the
 * same error on another slide, or on the same slide shown again, is said again
 * (the editor panel says each slide's in its banner, docs/editor-host.md).
 */
export interface FrameLoopOptions {
    /** one frame's work; `dt` is the time since the last frame, in seconds */
    frame(now: number, dt: number): void;
    /** after each frame, also one that threw: whether to ask for another */
    more(): boolean;
    /** the browser's requestAnimationFrame, performance.now and reportError unless given (tests) */
    requestFrame?: (callback: (now: number) => void) => void;
    now?: () => number;
    report?: (error: unknown) => void;
}
/** distinct errors reported at most on a slide: an error whose message changes every frame would flood the console */
export declare const MAX_REPORTED = 20;
export declare class FrameLoop {
    private readonly opts;
    private ticking;
    private last;
    private readonly reported;
    private readonly requestFrame;
    private readonly now;
    private readonly report;
    constructor(opts: FrameLoopOptions);
    /** a frame is asked for: the loop runs */
    get running(): boolean;
    /** start the loop, if it has stopped */
    start(): void;
    private readonly tick;
    /**
     * A slide is entered: what was reported is forgotten, so an error the
     * slide's frames throw is said again, also one the slide before said
     */
    forgetReported(): void;
    private reportOnce;
}
/**
 * Several errors one frame threw, each of which the loop says as it says any
 * error, once on a slide: the overlay's widgets each tick though one before
 * threw (src/overlay/overlay.ts), and a second widget failing in every frame
 * is said as the first is
 */
export declare class FrameErrors extends Error {
    readonly errors: readonly unknown[];
    constructor(errors: readonly unknown[]);
}
/**
 * What tells one error from another. It must not throw itself, or the frame
 * that threw would stop the loop after all: String() throws on a thrown object
 * with no prototype, and so can a thrown object's own toString.
 */
export declare function messageOf(error: unknown): string;
/**
 * As the browser reports an uncaught exception: in the console, and to the
 * page's error listeners (the editor panel passes it on to VS Code, and
 * `lysark check` fails on it).
 */
export declare function reportUncaught(error: unknown): void;
