import * as THREE from 'three'
import { DEFAULT_RENDER, RENDER_NAMES, renderValue, type RenderName, type RenderSettings, type ToneMappingName } from '../compiler/render-types'

/**
 * The renderer's settings (docs/render-settings.md) as the page reads them:
 * the course's from the `--render-*` tokens (lysark/theme.yaml, or custom.css),
 * read when a slide is shown, never at import, as colours are (src/theme.ts).
 * A slide's scene file can put its own over them (CompiledSlide.render).
 */

export const TONE_MAPPING: Record<ToneMappingName, THREE.ToneMapping> = {
  none: THREE.NoToneMapping,
  linear: THREE.LinearToneMapping,
  reinhard: THREE.ReinhardToneMapping,
  cineon: THREE.CineonToneMapping,
  aces: THREE.ACESFilmicToneMapping,
  agx: THREE.AgXToneMapping,
  neutral: THREE.NeutralToneMapping,
}

/** the course's settings, from the tokens; a token that can't be read is said, and the default used */
export function themeRender(): RenderSettings {
  const style = getComputedStyle(document.documentElement)
  const out: Record<RenderName, unknown> = { ...DEFAULT_RENDER }
  for (const name of RENDER_NAMES) {
    const text = style.getPropertyValue(`--render-${name}`).trim()
    if (!text) continue
    const checked = renderValue(name, text)
    // the offline check fails on this, so a custom.css mistake is found
    if ('problem' in checked) console.error(`theme: the token --render-${name}: ${checked.problem}`)
    else out[name] = checked.value
  }
  return out as unknown as RenderSettings
}

/** a slide's settings: the course's, with its scene file's over them */
export function slideRender(own: Partial<RenderSettings> | undefined): RenderSettings {
  return { ...themeRender(), ...(own ?? {}) }
}
