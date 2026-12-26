import * as THREE from 'three'
import { themeColor } from '../theme'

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
export function threeReads(value: string): boolean {
  // three leaves a colour it can't read as it was: read into black and into white, they differ
  return new THREE.Color(0, 0, 0).setStyle(value).equals(new THREE.Color(1, 1, 1).setStyle(value))
}

/** a colour token's value for the 3D view, as themeColor gives it; one three.js can't read is an error */
export function sceneColor(token: string): string {
  const value = themeColor(token)
  if (threeReads(value)) return value
  console.error(`theme: ${token} is '${value}', which the 3D view can't read: write it as '#rrggbb' or 'rgb(r, g, b)'`)
  return '#888888'
}
