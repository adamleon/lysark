// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/**
 * Colours and fonts live in one place: the CSS tokens at the top of styles.css,
 * which a course's lysark/theme.yaml and custom.css can set
 * (docs/course-files.md). Scripts that need a colour or a font (the 3D
 * background, plot lines and labels, traces) read the token at the moment they
 * draw, never at import time, so the theme is already set.
 *
 * The light palette (white page and 3D background, dark text, darker accents)
 * overrides the tokens: for the PDF, and for a course theme with `base: light`.
 * The PDF export turns the print theme on before the deck starts, by setting
 * `window.__LYSARK_THEME__ = 'print'`; `?theme=print` in the address does the
 * same, for previewing the print look in `lysark dev`.
 */
declare global {
    interface Window {
        __LYSARK_THEME__?: string;
    }
}
export type ThemeName = 'screen' | 'print';
/**
 * call first thing at startup, before anything reads a colour. `palette` is the
 * course theme's base: 'light' turns on the light palette for the screen too. The
 * student file has it on its <html> from the build already; the editor panel's
 * page doesn't, so it is set here as well.
 */
export declare function initTheme(palette?: 'dark' | 'light'): ThemeName;
/** a colour token's current value, such as themeColor('--background') → '#17161b' */
export declare function themeColor(token: string): string;
/** a canvas font in the theme's text font, such as themeFont(11) → '11px system-ui, -apple-system, sans-serif' */
export declare function themeFont(px: number): string;
