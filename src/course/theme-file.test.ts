import { describe, expect, it } from 'vitest'
import { readTheme, themeCss } from './theme-file'

// that every name is a token of src/styles.css: theme-tokens.test.ts

describe('the theme file (lysark/theme.yaml)', () => {
  it('is the engine look when empty', () => {
    expect(readTheme('')).toEqual({ base: 'dark', colors: {}, fonts: {}, print: {}, render: {} })
    expect(themeCss(readTheme('# nothing yet\n'))).toBe('')
  })

  it('reads colours, fonts, the base and the print colours', () => {
    const theme = readTheme(
      [
        'base: light',
        'colors:',
        "  accent: '#0B6BCB'",
        "  link: '#36c'",
        'fonts:',
        '  text: Inter, system-ui, sans-serif',
        `  code: "'JetBrains Mono', monospace"`,
        'print:',
        '  colors:',
        "    accent: '#003366'",
      ].join('\n'),
    )
    expect(theme).toEqual({
      base: 'light',
      colors: { accent: '#0b6bcb', link: '#3366cc' },
      fonts: { text: 'Inter, system-ui, sans-serif', code: "'JetBrains Mono', monospace" },
      print: { accent: '#003366' },
      render: {},
    })
  })

  it('makes CSS: fonts for both, a dark theme for the screen only, a light one for both, print last', () => {
    const dark = themeCss(readTheme("colors:\n  accent: '#0b6bcb'\n  text: '#fff'\nfonts:\n  headings: Georgia, serif\nprint:\n  colors:\n    accent: '#003366'\n"))
    expect(dark).toBe(
      [
        '/* lysark/theme.yaml */',
        ':root {',
        '  --font-headings: Georgia, serif;',
        '}',
        ":root:where(:not([data-theme='print'])) {",
        '  --text: #ffffff;',
        '  --text-rgb: 255, 255, 255;',
        '  --accent: #0b6bcb;',
        '  --accent-rgb: 11, 107, 203;',
        '}',
        ":root:where([data-theme='print']) {",
        '  --accent: #003366;',
        '  --accent-rgb: 0, 51, 102;',
        '}',
        '',
      ].join('\n'),
    )
    expect(themeCss(readTheme("base: light\ncolors:\n  accent: '#0b6bcb'\n"))).toContain(":root:where([data-palette='light']) {\n  --accent: #0b6bcb;")
  })

  it("takes the outline look's line, on screen and for the PDF (docs/looks.md)", () => {
    const css = themeCss(readTheme("colors:\n  outline: '#e0d8cc'\nprint:\n  colors:\n    outline: '#333333'\n"))
    expect(css).toContain(":root:where(:not([data-theme='print'])) {\n  --outline: #e0d8cc;\n}")
    expect(css).toContain(":root:where([data-theme='print']) {\n  --outline: #333333;\n}")
  })

  it('catches the YAML comment trap: a colour without quotes', () => {
    expect(() => readTheme('colors:\n  accent: #ff3b3b\n')).toThrow(
      "lysark/theme.yaml, line 2: 'accent' has no colour. In YAML a # after a space starts a comment, so put the colour in quotes: accent: '#ff3b3b'",
    )
  })

  it('refuses what it does not know, with a guess', () => {
    expect(() => readTheme("colors:\n  acent: '#fff'\n")).toThrow("line 2: 'acent' isn't a theme colour. Did you mean 'accent'? They are: background,")
    expect(() => readTheme("colours:\n  accent: '#fff'\n")).toThrow("line 1: 'colours' isn't part of a theme. Did you mean 'colors'?")
    expect(() => readTheme('fonts:\n  body: Inter\n')).toThrow("line 2: 'body' isn't a theme font. They are: text, headings, code")
    expect(() => readTheme('base: drak\n')).toThrow("line 1: base 'drak' isn't one of the engine's palettes. Did you mean 'dark'?")
    expect(() => readTheme("print:\n  fonts:\n    text: x\n")).toThrow("line 2: 'fonts' isn't part of print. The only one is: colors")
  })

  it('refuses a colour it cannot read and a font that would break the stylesheet', () => {
    expect(() => readTheme('colors:\n  accent: red\n')).toThrow(
      "line 2: 'accent' is 'red', which isn't a colour the theme reads: write it as '#rrggbb' in quotes, such as '#ff3b3b'",
    )
    expect(() => readTheme("colors:\n  accent: 'rgb(1, 2, 3)'\n")).toThrow("line 2: 'accent' is 'rgb(1, 2, 3)'")
    expect(() => readTheme("fonts:\n  text: 'Inter; color: red'\n")).toThrow("line 2: 'text' is a list of font names")
    expect(() => readTheme("fonts:\n  text: 'Inter} body{color:red'\n")).toThrow("line 2: 'text' is a list of font names")
    // an unclosed bracket, comment or quote would swallow the rules after it
    for (const bad of ['Inter (x', 'Inter [x', 'Inter /* x', `"Inter, sans-serif`, `Inter', sans-serif`]) {
      expect(() => readTheme(`fonts:\n  text: ${JSON.stringify(bad)}\n`), bad).toThrow("line 2: 'text' is a list of font names")
    }
    expect(readTheme(`fonts:\n  code: "'JetBrains Mono', \\"Fira Code\\", monospace"\n`).fonts.code).toBe(`'JetBrains Mono', "Fira Code", monospace`)
    expect(() => readTheme('fonts:\n  text:\n')).toThrow("line 2: 'text' is a list of font names")
    expect(() => readTheme('colors: red\n')).toThrow("line 1: 'colors' is a list of names and values under it")
  })
})
