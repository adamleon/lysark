// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
import type { SliderWidgetSpec } from '../../engine/slide-types.js';
import type { WidgetHandle } from '../overlay.js';
import type { WidgetContext } from '../widgets.js';
export interface SliderOptions {
    label: string;
    min: number;
    max: number;
    step?: number;
    value: number;
    format?: (v: number) => string;
    onInput: (v: number) => void;
}
export interface Slider {
    el: HTMLElement;
    set(v: number): void;
}
export declare function createSlider(opts: SliderOptions): Slider;
/**
 * The `slider` widget's builder (src/overlay/widgets.ts): a slider on a channel
 * of the active scene, which sets its setpoint. Its `pid:` gains are set by the
 * slide engine as the slide is entered, with the slide's joints.
 */
export declare function buildSlider(spec: SliderWidgetSpec, ctx: WidgetContext): WidgetHandle | null;
