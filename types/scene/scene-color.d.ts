// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/**
 * The 3D view's colours come from the theme's tokens, as the page's do
 * (src/theme.ts). But three.js reads fewer ways of writing a colour than the
 * browser: '#rrggbb', 'rgb(r, g, b)', 'hsl(h, s%, l%)' and the colour names,
 * not 'oklch(...)', 'color-mix(...)' or the newer 'rgb(r g b)' with spaces. A
 * value it can't read leaves its colour as it was, with a warning at most, so a
 * token a course's custom.css sets so would draw the 3D view in another colour
 * without a word, where the page and the plots, which the browser draws, show
 * it right. The 3D side reads its tokens here instead: such a value is an
 * error in the console, which fails the offline check.
 */
/** whether three.js reads the value as a colour */
export declare function threeReads(value: string): boolean;
/** a colour token's value for the 3D view, as themeColor gives it; one three.js can't read is an error */
export declare function sceneColor(token: string): string;
