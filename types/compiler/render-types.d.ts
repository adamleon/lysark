// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/** three.js's tone mappings, by name; none is the default, the look before the setting */
export declare const TONE_MAPPINGS: readonly ["none", "linear", "reinhard", "cineon", "aces", "agx", "neutral"];
export type ToneMappingName = (typeof TONE_MAPPINGS)[number];
/**
 * the named looks (docs/looks.md), in the order they nest, after none, the
 * default; src/scene/looks.ts has what each does, and a test keeps the two the same
 */
export declare const LOOK_NAMES: readonly string[];
export interface RenderSettings {
    /** how three.js maps the scene's light to the screen's colours */
    'tone-mapping': ToneMappingName;
    /** brighter above 1, darker below; with a tone mapping only */
    exposure: number;
    shadows: 'on' | 'off';
    /** the most device pixels per CSS pixel the 3D view draws: lower is faster, higher sharper */
    'pixel-ratio': number;
    /** the named look the scene is drawn in: none, or one or more of LOOK_NAMES, in their order and apart by a space */
    look: string;
}
export type RenderName = keyof RenderSettings;
/** the names, in the order the docs give them */
export declare const RENDER_NAMES: readonly RenderName[];
/** the look before the settings existed (engine v2.16.0) */
export declare const DEFAULT_RENDER: RenderSettings;
/**
 * a setting's value as written (a YAML scalar, or a CSS token's text), checked:
 * the value, or what is wrong with it, said for the file it is in
 */
export declare function renderValue(name: RenderName, raw: unknown): {
    value: RenderSettings[RenderName];
} | {
    problem: string;
};
