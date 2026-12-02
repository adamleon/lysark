import { isMap, isScalar, type Node, type YAMLMap } from 'yaml'
import { closest } from '../compiler/closest'
import { isEmpty, knownPairs, openYaml, type YamlFile } from './yaml-file'
import { RENDER_NAMES, renderValue, type RenderName, type RenderSettings } from '../compiler/render-types'

/**
 * The course's theme, lysark/theme.yaml (docs/course-files.md): the easy level
 * of a course's look. It names colours and fonts; each name is a CSS token of
 * src/styles.css (`accent` is `--accent`), so custom.css, the advanced level,
 * uses the same names. The build checks the file (vite-plugin-course.ts) and
 * turns it into CSS (themeCss), loaded after the engine's styles. Like the
 * compiler, this is given the text and never reads a file.
 */
export const THEME_FILE = 'lysark/theme.yaml'

/**
 * The colours a theme can set: the public names, kept across engine versions.
 * Each is the token `--<name>` in src/styles.css; theme-tokens.test.ts (at
 * the top of the repo) checks they are all there.
 */
export const THEME_COLORS = [
  // the page
  'background',
  'surface',
  'control',
  'control-hover',
  'text',
  'text-dim',
  'accent',
  'accent-2',
  'good',
  'bad',
  'link',
  // the 3D view
  'grid',
  'grid-minor',
  'axis-x',
  'axis-y',
  'axis-z',
  'object-grey',
  'object-white',
  'object-black',
  'object-red',
  'object-yellow',
  'object-green',
  'object-blue',
  'object-wood',
  'object-metal',
  'outline',
  // plots
  'plot-axis',
  'plot-velocity',
  'plot-compare',
  'ghost',
  'plot-1',
  'plot-2',
  'plot-3',
  'plot-4',
  'plot-5',
  'plot-6',
] as const
export type ThemeColor = (typeof THEME_COLORS)[number]

/** the colours the stylesheet also uses with transparency, as `rgba(var(--<name>-rgb), a)` */
export const RGB_COLORS: readonly ThemeColor[] = ['background', 'surface', 'text', 'accent', 'accent-2', 'good']

/** the fonts a theme can set, each the token `--font-<name>` */
export const THEME_FONTS = ['text', 'headings', 'code'] as const
export type ThemeFont = (typeof THEME_FONTS)[number]

/** the engine's palettes a theme starts from: the dark screen one, or the light one the PDF uses */
export const THEME_BASES = ['dark', 'light'] as const
export type ThemeBase = (typeof THEME_BASES)[number]

export interface Theme {
  base: ThemeBase
  colors: Partial<Record<ThemeColor, string>>
  fonts: Partial<Record<ThemeFont, string>>
  /** the PDF's colours, on top of the engine's light palette */
  print: Partial<Record<ThemeColor, string>>
  /** the 3D view's renderer settings for the course (docs/render-settings.md) */
  render: Partial<RenderSettings>
}

const TOP_KEYS = ['base', 'colors', 'fonts', 'render', 'print'] as const
const PRINT_KEYS = ['colors'] as const

/** #rgb or #rrggbb */
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

/** a mapping's value, or null for an empty one (`colors:` with nothing under it) */
function mapping(file: YamlFile, node: Node | null, what: string): YAMLMap<Node, Node> | null {
  if (isEmpty(node)) return null
  if (!isMap(node)) return file.fail(node, `'${what}' is a list of names and values under it, one per line, indented`)
  return node as YAMLMap<Node, Node>
}

function readColors(file: YamlFile, node: Node | null, where: string): Partial<Record<ThemeColor, string>> {
  const out: Partial<Record<ThemeColor, string>> = {}
  const map = mapping(file, node, where)
  if (!map) return out
  for (const [name, pair] of knownPairs(file, map, THEME_COLORS, `a theme colour`)) {
    const value = isScalar(pair.value) ? pair.value.value : undefined
    if (isEmpty(pair.value)) {
      // `accent: #ff3b3b` is `accent:` and a comment in YAML
      file.fail(pair.key, `'${name}' has no colour. In YAML a # after a space starts a comment, so put the colour in quotes: ${name}: '#ff3b3b'`)
    }
    if (typeof value !== 'string' || !HEX.test(value.trim())) {
      file.fail(pair.value, `'${name}' is '${String(value)}', which isn't a colour the theme reads: write it as '#rrggbb' in quotes, such as '#ff3b3b'`)
    }
    out[name as ThemeColor] = normalHex(value as string)
  }
  return out
}

/** '#AbC' → '#aabbcc' */
function normalHex(value: string): string {
  const hex = value.trim().toLowerCase()
  return hex.length === 4 ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}` : hex
}

/**
 * true for a list of font names as CSS writes it, which can go into a rule as
 * it is: no ; { } < > \ (they end the rule or the page's style), no brackets or
 * comment marks (an unclosed one would swallow the rules after it), and quotes
 * that close
 */
function fontList(value: string): boolean {
  if (/[;{}<>\\()[\]]|\/\*|\*\//.test(value)) return false
  return (value.match(/"/g) ?? []).length % 2 === 0 && (value.match(/'/g) ?? []).length % 2 === 0
}

function readFonts(file: YamlFile, node: Node | null): Partial<Record<ThemeFont, string>> {
  const out: Partial<Record<ThemeFont, string>> = {}
  const map = mapping(file, node, 'fonts')
  if (!map) return out
  for (const [name, pair] of knownPairs(file, map, THEME_FONTS, 'a theme font')) {
    const value = isScalar(pair.value) ? pair.value.value : undefined
    if (typeof value !== 'string' || value.trim() === '' || !fontList(value)) {
      file.fail(
        isEmpty(pair.value) ? pair.key : pair.value,
        `'${name}' is a list of font names, as CSS writes it, such as: Inter, system-ui, sans-serif`,
      )
    }
    out[name as ThemeFont] = (value as string).trim()
  }
  return out
}

function readRender(file: YamlFile, node: Node | null): Partial<RenderSettings> {
  const out: Partial<Record<RenderName, unknown>> = {}
  const map = mapping(file, node, 'render')
  if (!map) return out as Partial<RenderSettings>
  for (const [name, pair] of knownPairs(file, map, RENDER_NAMES, 'a render setting')) {
    const checked = renderValue(name as RenderName, isScalar(pair.value) ? pair.value.value : undefined)
    if ('problem' in checked) file.fail(isEmpty(pair.value) ? pair.key : pair.value, checked.problem)
    else out[name as RenderName] = checked.value
  }
  return out as Partial<RenderSettings>
}

/** the theme in a theme.yaml's text, checked; throws `lysark/theme.yaml, line N: …` */
export function readTheme(text: string, path = THEME_FILE): Theme {
  const file = openYaml(text, path, 'the theme file')
  const theme: Theme = { base: 'dark', colors: {}, fonts: {}, print: {}, render: {} }
  if (!file.root) return theme
  const pairs = knownPairs(file, file.root, TOP_KEYS, 'part of a theme')

  const base = pairs.get('base')
  if (base && !isEmpty(base.value)) {
    const value = isScalar(base.value) ? base.value.value : undefined
    if (typeof value !== 'string' || !(THEME_BASES as readonly string[]).includes(value)) {
      const guess = typeof value === 'string' ? closest(value, THEME_BASES) : undefined
      file.fail(
        base.value,
        `base '${String(value)}' isn't one of the engine's palettes.${guess ? ` Did you mean '${guess}'?` : ''} ` +
          `They are: dark (the screen's, the default) and light (the PDF's)`,
      )
    }
    theme.base = value as ThemeBase
  }
  theme.colors = readColors(file, pairs.get('colors')?.value ?? null, 'colors')
  theme.fonts = readFonts(file, pairs.get('fonts')?.value ?? null)
  theme.render = readRender(file, pairs.get('render')?.value ?? null)
  const print = mapping(file, pairs.get('print')?.value ?? null, 'print')
  if (print) theme.print = readColors(file, knownPairs(file, print, PRINT_KEYS, 'part of print').get('colors')?.value ?? null, 'colors')
  return theme
}

/** '#ff3b3b' → '255, 59, 59', as the stylesheet's `--<name>-rgb` tokens are written */
function rgb(hex: string): string {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')
}

function declarations(colors: Partial<Record<ThemeColor, string>>): string[] {
  const out: string[] = []
  for (const name of THEME_COLORS) {
    const value = colors[name]
    if (!value) continue
    out.push(`  --${name}: ${value};`)
    if (RGB_COLORS.includes(name)) out.push(`  --${name}-rgb: ${rgb(value)};`)
  }
  return out
}

/**
 * The theme as CSS, loaded after src/styles.css. The engine's palettes are
 * there: the dark one on `:root`, the light one for the PDF
 * (`data-theme='print'`) and for a theme with `base: light`
 * (`data-palette='light'`). A dark theme's colours are for the screen only, so
 * the PDF keeps the light palette; a light theme's are for both. The print
 * colours come last, for the PDF. Every rule counts as much as a plain `:root`
 * (the attributes are inside :where()), so the order decides, and custom.css,
 * loaded after this, wins with a plain `:root` rule. Empty for a theme that
 * sets nothing.
 */
export function themeCss(theme: Theme): string {
  const rules: string[] = []
  const rule = (selector: string, lines: string[]) => {
    if (lines.length > 0) rules.push(`${selector} {\n${lines.join('\n')}\n}`)
  }
  // fonts and the renderer's settings: the same on screen and in the PDF
  rule(':root', [
    ...THEME_FONTS.filter((name) => theme.fonts[name]).map((name) => `  --font-${name}: ${theme.fonts[name]};`),
    ...RENDER_NAMES.filter((name) => theme.render[name] !== undefined).map((name) => `  --render-${name}: ${theme.render[name]};`),
  ])
  rule(
    theme.base === 'light' ? ":root:where([data-palette='light'])" : ":root:where(:not([data-theme='print']))",
    declarations(theme.colors),
  )
  rule(":root:where([data-theme='print'])", declarations(theme.print))
  return rules.length > 0 ? `/* ${THEME_FILE} */\n${rules.join('\n')}\n` : ''
}
