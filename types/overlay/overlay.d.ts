// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { CompiledSlide, WidgetSpec } from '../engine/slide-types.js';
/** a live overlay widget: its DOM element plus optional per-frame + teardown */
export interface WidgetHandle {
    el: HTMLElement;
    /** advance the widget one frame (t in seconds) — plots sample here */
    onFrame?(t: number): void;
    /** free resources on slide swap (uPlot instances, listeners) */
    dispose?(): void;
}
export interface OverlayContext {
    /** returns a live widget handle for a spec, or null if it can't bind */
    createWidget(spec: WidgetSpec): WidgetHandle | null;
}
/**
 * a widget's error, named by its type and when it came, the error itself its
 * cause, with the slide the widget is on: the editor panel's banner says it
 * only while that slide is shown, so a widget put away as the next slide comes
 * in isn't said under the next one's number (src/editor/runtime.ts)
 */
export declare class WidgetError extends Error {
    readonly slide: CompiledSlide;
    constructor(slide: CompiledSlide, type: string, when: string, cause: unknown);
}
/**
 * Screen-mode overlay renderer (spec §4.2): swaps slide content with fades,
 * reveals fragments in place, and drives live widgets (plots) per frame.
 * Anchored-mode elements live in a separate AnchorLayer (projected per frame).
 */
/** what gives a slide's video and audio their files, and pauses them (src/overlay/media.ts) */
export interface SlideMedia {
    attach(content: HTMLElement): void;
    detach(content: HTMLElement): void;
    /** a reveal step was shown or hidden: what is in a hidden one stops */
    revealed(content: HTMLElement): void;
}
export declare class Overlay {
    private readonly host;
    private readonly media;
    private content;
    private live;
    /** the slide the live widgets are on */
    private liveSlide;
    private pendingSwap;
    /** latest requested fragment count — read at swap time, not captured, so
        reveals issued during the fade window aren't lost (rapid keypresses) */
    private desiredChunks;
    constructor(host: HTMLElement, media?: SlideMedia);
    /** full slide swap with a fade; visibleChunks counts fragments shown (≥1) */
    show(slide: CompiledSlide, visibleChunks: number, ctx: OverlayContext): void;
    /**
     * advance live widgets (plots) — called once per frame by the run loop. Not
     * while a slide fades out: its widgets stop as it starts to, as its video
     * does, and the next slide's tick once its text is in. The slide engine
     * shows a slide right after entering it, so from then on the frames do
     * nothing of the slide before, and an error its widgets throw isn't said
     * again under the next slide (src/main.ts, src/engine/frame-loop.ts)
     */
    tick(t: number): void;
    /** fragment step within the current slide — no swap, just reveal/hide */
    setVisibleChunks(visibleChunks: number): void;
    private disposeLive;
    private build;
}
