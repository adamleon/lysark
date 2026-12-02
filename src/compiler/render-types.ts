/**
 * The renderer's settings a course or a scene can set (docs/render-settings.md):
 * by name in lysark/theme.yaml for the whole course, and in a lecture's scene
 * file for the slides that show it. Each is the CSS token `--render-<name>`
 * (src/styles.css), as a theme's colours are their tokens. The compiler, the
 * course's theme file and the page all use it, so it imports only closest.ts,
 * which imports nothing (src/compiler/stays-out.test.ts).
 */
import { closest } from './closest'

/** three.js's tone mappings, by name; none is the default, the look before the setting */
export const TONE_MAPPINGS = ['none', 'linear', 'reinhard', 'cineon', 'aces', 'agx', 'neutral'] as const
export type ToneMappingName = (typeof TONE_MAPPINGS)[number]

export interface RenderSettings {
  /** how three.js maps the scene's light to the screen's colours */
  'tone-mapping': ToneMappingName
  /** brighter above 1, darker below; with a tone mapping only */
  exposure: number
  shadows: 'on' | 'off'
  /** the most device pixels per CSS pixel the 3D view draws: lower is faster, higher sharper */
  'pixel-ratio': number
}

export type RenderName = keyof RenderSettings

/** the names, in the order the docs give them */
export const RENDER_NAMES: readonly RenderName[] = ['tone-mapping', 'exposure', 'shadows', 'pixel-ratio']

/** the look before the settings existed (engine v2.16.0) */
export const DEFAULT_RENDER: RenderSettings = { 'tone-mapping': 'none', exposure: 1, shadows: 'on', 'pixel-ratio': 2 }

/**
 * a setting's value as written (a YAML scalar, or a CSS token's text), checked:
 * the value, or what is wrong with it, said for the file it is in
 */
export function renderValue(name: RenderName, raw: unknown): { value: RenderSettings[RenderName] } | { problem: string } {
  const text = typeof raw === 'string' ? raw.trim() : raw
  switch (name) {
    case 'tone-mapping': {
      if (typeof text === 'string' && (TONE_MAPPINGS as readonly string[]).includes(text.toLowerCase())) {
        return { value: text.toLowerCase() as ToneMappingName }
      }
      const guess = typeof text === 'string' ? closest(text, TONE_MAPPINGS) : undefined
      return {
        problem:
          `tone-mapping is '${String(raw)}', which isn't one of three.js's.${guess ? ` Did you mean '${guess}'?` : ''} ` +
          `They are: ${TONE_MAPPINGS.join(', ')} (none is the default)`,
      }
    }
    case 'exposure': {
      const n = typeof text === 'string' ? Number(text) : text
      if (typeof n === 'number' && Number.isFinite(n) && n > 0) return { value: n }
      return { problem: `exposure is '${String(raw)}': give a number above 0, such as 1.2 (1 is the default; it brightens or darkens with a tone mapping only)` }
    }
    case 'shadows': {
      if (text === 'on' || text === true) return { value: 'on' }
      if (text === 'off' || text === false) return { value: 'off' }
      return { problem: `shadows is '${String(raw)}': give on or off` }
    }
    case 'pixel-ratio': {
      const n = typeof text === 'string' ? Number(text) : text
      if (typeof n === 'number' && Number.isFinite(n) && n >= 0.5 && n <= 4) return { value: n }
      return {
        problem: `pixel-ratio is '${String(raw)}': give a number from 0.5 to 4, such as 1.5 (2 is the default; lower draws the 3D view faster and less sharp)`,
      }
    }
  }
}
