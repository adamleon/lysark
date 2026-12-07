// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { SceneInstance } from './scene-types.js';
import type { SlideEntry } from './features.js';
/**
 * A course's script (docs/course-scripts.md; the author's answers of 2026-12-04, lysark-v2.md
 * section 8): `lysark/scripts/<name>.ts`, whose default export is a `Script`, with `<name>.yaml`
 * beside it saying the joints it drives and its settings. A slide runs one with `script: <name>`
 * or `script: { name: <name>, …settings }`. The engine starts it as the slide is entered, gives
 * it the slide's reveal step as it changes and each frame, and stops it as the slide is left, as
 * it does its own features (docs/features.md), on that slide only. Types only: the engine's
 * runner is src/features/scripts.ts.
 */
/** what a slide's `script:` gives: the script's name and its settings, defaults filled in */
export type ScriptSpec = {
    name: string;
} & Record<string, unknown>;
/** what a script is started with: the slide's entry, with its settings, its reveal step, and whether the page is the PDF */
export interface ScriptEntry<S extends {
    name: string;
} = ScriptSpec> extends SlideEntry {
    /** the slide's scene, built: a script runs only on a slide with its scene */
    scene: SceneInstance;
    /** the slide's `script:`, its settings checked against the .yaml, defaults filled in: a copy, the script's own */
    settings: S;
    /**
     * the slide's reveal step as it is entered: 0 is its text up to the first `<!-- pause -->`, 1
     * the next piece too, and so on. Entered forward, 0; backward, its last; in the PDF, its last
     */
    step: number;
    /** the slide's last reveal step: 0 on a slide without a pause */
    steps: number;
    /**
     * the page is made into the PDF, or previewed as it (the print theme): the script holds one
     * still state there, at the slide's last step, as the PDF's page shows every step; it gets no
     * `reveal` there (docs/course-scripts.md, "In the PDF")
     */
    printing: boolean;
}
/**
 * A script: what it does as its slide is entered, as the slide's reveal step changes, in each
 * frame, and as the slide is left. Each is optional, and none may give back a promise: a script
 * works in the frame, as the engine's features do. One that throws is stopped, and its slide
 * stays shown (docs/course-scripts.md, "A script that fails").
 */
export interface Script<S extends {
    name: string;
} = ScriptSpec> {
    /** the slide is entered, its scene in place and its joints set */
    start?(entry: ScriptEntry<S>): void;
    /** the slide's reveal step changed (→ and ←): `now` is the frame clock's time, in ms */
    reveal?(step: number, now: number): void;
    /**
     * each frame, before the motion is stepped, so the setpoints and playback it sets are what the
     * motion reads this frame; `now` in ms, `dt` in s. In the PDF only while the slide's motion steps
     */
    frame?(now: number, dt: number): void;
    /**
     * the slide is left: stop what it started. The next slide's joints are already set, and stay
     * as that slide set them whatever this does to them
     */
    stop?(): void;
}
