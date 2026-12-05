// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { SceneInstance } from './scene-types.js';
import type { CompiledSlide } from './slide-types.js';
/**
 * The feature hook (step 13 of lysark-for-others-proposal.md, docs/features.md):
 * what a slide does in the 3D view beyond its joints, the camera, anchored
 * labels, idle and trajectories, each one feature with the same few calls,
 * instead of a function of its own wired into the slide engine and the frame.
 *
 * A slide is entered once its scene is in place and its joints are set
 * (SlideEngine, after the scene's transition and before the slide's text is
 * shown): every feature's `stop` for the slide before, in reverse order, then
 * every feature's `start`, in order, on every slide, those without a scene too.
 * Each frame has three places a feature can work in, because the order is
 * physical: `frame` before the motion is stepped (setpoints and playback are
 * read by it), `afterMotion` before the render (the camera), `afterRender`
 * after it (labels project with the camera's fresh matrices).
 */
export interface SlideEntry {
    slide: CompiledSlide;
    /** the slide's scene, built; null on a slide without one, and on one whose scene couldn't be shown */
    scene: SceneInstance | null;
    /** a scene boundary was crossed to get here: the camera cuts rather than flies */
    boundary: boolean;
    /**
     * the clock's time as the slide is entered, in ms: the frame loop's own, which the frame calls'
     * `now` is too (performance.now in the classroom, the PDF's own clock in the print theme,
     * docs/pdf-clock.md), so a feature times itself against those, never against performance.now
     */
    now: number;
}
export interface Feature {
    /** for messages, and so one isn't added twice */
    name: string;
    /** a slide is entered: every slide, with or without a scene */
    start?(entry: SlideEntry): void;
    /** the slide this feature last started on is left, before the next one's start */
    stop?(): void;
    /** every frame, before the motion is stepped (in the print theme, only while the slide's motion steps) */
    frame?(now: number, dt: number): void;
    /** every frame, after the motion is stepped, before the render (in the print theme, only while the slide's motion steps) */
    afterMotion?(now: number, dt: number): void;
    /** every frame, after the render; `still` says whether the view has come to rest */
    afterRender?(now: number, still: boolean): void;
    /** moves channels on purpose (idle all the time, a trajectory as it plays), so the motion doesn't settle meanwhile */
    moving?(): boolean;
    /** still on its way somewhere (a camera flight): wants frames, and the view isn't still */
    settling?(): boolean;
}
export interface FeaturesOptions {
    /** asks for frames: the loop may have stopped on a still slide */
    wake(): void;
    /** the clock, performance.now unless given (tests) */
    now?: () => number;
}
export declare class Features {
    private readonly opts;
    private readonly list;
    private entered;
    private readonly now;
    constructor(opts: FeaturesOptions);
    /** the features, in the order they start and work in each frame */
    get names(): string[];
    /** before the first slide is entered only, so the order is fixed for the lecture */
    add(feature: Feature): void;
    /** a slide is entered: the last slide's features stop, this one's start, and the loop wakes */
    enter(slide: CompiledSlide, scene: SceneInstance | null, boundary: boolean): void;
    frame(now: number, dt: number): void;
    afterMotion(now: number, dt: number): void;
    /**
     * After the render. The view is still once the motion has `settled`; while a
     * feature moves channels on purpose it doesn't, and then the view is still
     * once no feature is settling (the camera has arrived).
     */
    afterRender(now: number, settled: boolean): void;
    /** whether a feature moves channels on purpose (idle, a trajectory as it plays): the motion doesn't settle meanwhile */
    moving(): boolean;
    /** whether a feature is still on its way: the loop keeps going */
    settling(): boolean;
}
