// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/**
 * Shared slide-object types (spec §8). Browser-safe — the compiler that
 * produces these lives in src/compiler and runs only at build time.
 */
export interface CameraTargetSpec {
    /** anchor name from the scene module, or an explicit point */
    lookAt?: string | [number, number, number];
    /** camera position = look point + offset (explicit framing) */
    offset?: [number, number, number];
    /** keep the current view direction, set the camera-to-look distance */
    distance?: number;
    spring?: {
        omega?: number;
        zeta?: number;
    };
}
export interface SliderWidgetSpec {
    type: 'slider';
    /** channel name in the slide's scene (e.g. a joint) */
    bind: string;
    label?: string;
    range?: [number, number];
    /** per-widget gain overrides; the next slide with a scene starts from the scene's gains again (slide-engine.ts) */
    pid?: {
        kp?: number;
        ki?: number;
        kd?: number;
    };
}
export interface PlotWidgetSpec {
    type: 'plot';
    /**
     * Channel name, optionally suffixed with a derived field:
     * `joint2` (measured), `joint2.setpoint`, or `joint2.error` (§7).
     */
    bind: string;
    label?: string;
    /** fixed y-axis range; uPlot auto-scales when omitted */
    range?: [number, number];
    /** seconds of history shown in the scrolling window (default 6) */
    window?: number;
}
/**
 * The widget specs by type (docs/registries.md): the engine's slider and plot.
 * A module adds its own by declaration merging (robotics' six,
 * src/robotics/types.ts), so general code keeps exact types and narrowing by
 * `type` without importing the module.
 */
export interface WidgetSpecs {
    slider: SliderWidgetSpec;
    plot: PlotWidgetSpec;
}
export type WidgetSpec = WidgetSpecs[keyof WidgetSpecs];
/** a DOM label pinned to a 3D node (spec §4.2), with static pre-rendered HTML */
export interface AnchoredLabelSpec {
    kind: 'label';
    /** named anchor node from the scene module (§7) */
    anchor: string;
    /** screen-space pixel offset [dx, dy] applied after projection */
    offset: [number, number];
    /** pre-rendered inline HTML (markdown + KaTeX) */
    html: string;
}
/**
 * A live configuration vector pinned to a 3D node (§4.2): a column of the named
 * channels' current measured values, refreshed every frame. Makes the abstract
 * "a configuration is the vector of joint values" concrete on the robot itself.
 */
export interface AnchoredVectorSpec {
    kind: 'vector';
    anchor: string;
    offset: [number, number];
    /** pre-rendered KaTeX for the leading symbol, e.g. "q =" */
    symbolHtml: string;
    /** channel names whose measured value fills the rows, top to bottom */
    channels: string[];
    /** decimal places shown per row */
    digits: number;
}
/** anchor-mode overlay element (spec §4.2): static label or live value vector */
export type AnchoredSpec = AnchoredLabelSpec | AnchoredVectorSpec;
/** one declarative idle oscillation channel (reference example, §11) */
export interface IdleOsc {
    /** amplitude, in the channel's own unit: radians for a joint that turns, metres for one that slides */
    amp: number;
    /** cycles per second */
    freq: number;
    /** phase offset in radians */
    phase: number;
    /** oscillation center; defaults to the slide's resolved setpoint at runtime */
    center?: number;
}
export interface SlideTargets {
    joints?: Record<string, number>;
    camera?: CameraTargetSpec;
}
export interface CompiledSlide {
    id: string;
    /** plaintext title from the slide's first heading (falls back to id);
        used by the presenter overview (§11) — never rendered as markup */
    title: string;
    scene?: string;
    /** the layout's name (src/engine/layouts.ts, docs/layouts.md). panel: text
        over the scene. center: title layout. graph: text + a large plot fill the
        left ~55 %, leaving the scene framed to the right. split: text in the left
        half, the 3D view centred in the right half. */
    layout: string;
    /**
     * Cumulative declared targets within this slide's contiguous scene run
     * (spec §4.3): per-key inheritance from earlier slides in the same range,
     * reset at every scene boundary — targets never leak across scenes (§4.1).
     * The runtime merges this over the scene module's defaults, which the
     * build step cannot know. Empty for scene-less slides.
     */
    effective: SlideTargets;
    widgets: WidgetSpec[];
    /** anchor-mode overlay elements (§4.2); empty for scene-less slides */
    anchored: AnchoredSpec[];
    /**
     * Declarative idle oscillation per channel (spec §11 reference example):
     * while the slide shows, setpoints sweep sinusoidally around their resolved
     * pose. Undefined = none. Scene slides only.
     */
    idle?: Record<string, IdleOsc>;
    /**
     * The course's script the slide runs (`script:`, docs/course-scripts.md): its name and its
     * settings, as checked against its description, defaults filled in. Undefined = none. Scene
     * slides only.
     */
    script?: import('./script-types.js').ScriptSpec;
    /** rendered HTML chunks; chunk 0 is always visible, the rest are fragments */
    fragments: string[];
    /**
     * How many columns the slide's text has (`<!-- column -->` lines,
     * docs/layouts.md); undefined for a slide without. Each fragment is then
     * a run of `<div class="slide-piece" data-column="n">` boxes: column 0 spans
     * the slide, 1… are the columns, which the overlay lays out side by side.
     */
    columns?: number;
    /**
     * the renderer's settings of the scene file the slide names, which the
     * runtime puts over the course's (docs/render-settings.md); none without
     */
    render?: Partial<import('../compiler/render-types.js').RenderSettings>;
}
