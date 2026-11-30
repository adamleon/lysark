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
    __LYSARK_THEME__?: string
  }
}

export type ThemeName = 'screen' | 'print'

/**
 * call first thing at startup, before anything reads a colour. `palette` is the
 * course theme's base: 'light' turns on the light palette for the screen too. The
 * student file has it on its <html> from the build already; the editor panel's
 * page doesn't, so it is set here as well.
 */
export function initTheme(palette: 'dark' | 'light' = 'dark'): ThemeName {
  const requested = window.__LYSARK_THEME__ ?? new URLSearchParams(location.search).get('theme')
  const theme: ThemeName = requested === 'print' ? 'print' : 'screen'
  if (theme === 'print') document.documentElement.dataset.theme = 'print'
  if (palette === 'light') document.documentElement.dataset.palette = 'light'
  return theme
}

/** a colour token's current value, such as themeColor('--background') → '#17161b' */
export function themeColor(token: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(token).trim()
  if (!value) {
    // a missing token is a bug; the offline check fails on console errors
    console.error(`theme: CSS colour token ${token} is not defined in styles.css`)
    return '#888888'
  }
  return value
}

/** a canvas font in the theme's text font, such as themeFont(11) → '11px system-ui, -apple-system, sans-serif' */
export function themeFont(px: number): string {
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim()
  return `${px}px ${family || 'system-ui'}`
}
