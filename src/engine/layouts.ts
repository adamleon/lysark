/**
 * A slide's layouts (docs/layouts.md), by name, in the order the compiler's
 * error lists them. Where a layout puts the slide's text is the CSS for
 * `.layout-<name>` in src/styles.css; this table says what it does to the 3D
 * view. The compiler takes only these names in `layout:`, and main.ts moves
 * the view by them. One table, so a new layout is added in one place.
 */
export interface Layout {
  name: string
  /**
   * how far right the 3D view's centre moves, as a share of the screen's
   * width: split centres the scene in the right half (0.25), the others
   * leave it where the camera puts it
   */
  viewShift: number
}

const LAYOUTS: readonly Layout[] = [
  { name: 'panel', viewShift: 0 },
  { name: 'center', viewShift: 0 },
  { name: 'graph', viewShift: 0 },
  { name: 'split', viewShift: 0.25 },
]

/** the layouts' names; `panel`, the first, is a slide's when it names none */
export function layoutNames(): string[] {
  return LAYOUTS.map((layout) => layout.name)
}

/** the layout of this name, or undefined */
export function layoutNamed(name: string): Layout | undefined {
  return LAYOUTS.find((layout) => layout.name === name)
}
