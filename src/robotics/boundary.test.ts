import { describe, expect, it } from 'vitest'

/**
 * The line between the general engine and robotics (docs/robotics.md). Code
 * outside src/robotics/ may import from it only where this list says so: the
 * places it does today, which steps 12 to 14 of
 * docs/lysark-for-others-proposal.md remove one by one (the scene catalogue,
 * the feature hook, the registries). A new crossing fails this test, and so
 * does a listed one that is gone, so the list only ever shrinks.
 */
const ALLOWED = [
  'compiler/compile-slides.ts -> robotics/time-scaling.ts',
  'editor/runtime.ts -> robotics/editor/tool-handle.ts',
  'editor/runtime.ts -> robotics/ik.ts',
  'engine/slide-types.ts -> robotics/time-scaling.ts',
  'main.ts -> robotics/ik.ts',
  'main.ts -> robotics/time-scaling.ts',
  'main.ts -> robotics/widgets/compare-curve.ts',
  'main.ts -> robotics/widgets/curve.ts',
  'main.ts -> robotics/widgets/joints-graph.ts',
  'main.ts -> robotics/widgets/toggle.ts',
  'main.ts -> robotics/widgets/transport.ts',
  'scenes/all.ts -> robotics/scenes/agilus-duo.ts',
  'scenes/all.ts -> robotics/scenes/agilus.ts',
  'scenes/all.ts -> robotics/scenes/arm.ts',
  'scenes/anchors.test.ts -> robotics/scenes/agilus-duo.ts',
  'scenes/anchors.test.ts -> robotics/scenes/agilus.ts',
  'scenes/anchors.test.ts -> robotics/scenes/arm.ts',
  'scenes/joints.test.ts -> robotics/assets/agilus/kr6_r900_2.urdf',
  'scenes/joints.test.ts -> robotics/assets/arm.urdf',
]

/** every source file under src/, as text, by its path from src/ (Vite reads them, as the other tests' ?raw imports do) */
const SOURCES = Object.entries(
  import.meta.glob<string>(['../**/*.ts', '../**/*.js', '../**/*.mjs'], { query: '?raw', import: 'default', eager: true }),
).map(([key, text]) => ({ path: key.replace(/^\.\.\//, '').replace(/^\.\//, 'robotics/'), text }))

/** `rel` from the folder `dir`, both relative to src/ */
function joinPath(dir: string, rel: string): string {
  const parts = dir.split('/').filter(Boolean)
  for (const segment of rel.split('/')) {
    if (segment === '..') parts.pop()
    else if (segment !== '.') parts.push(segment)
  }
  return parts.join('/')
}

/** 'from.ts -> robotics/x.ts' for each relative import of a file under src/robotics/ */
function crossings(): string[] {
  const found = new Set<string>()
  for (const { path, text } of SOURCES) {
    if (path.startsWith('robotics/')) continue
    const dir = path.split('/').slice(0, -1).join('/')
    for (const m of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = joinPath(dir, m[1].replace(/\?.*$/, ''))
      const file = /\.[a-z]+$/i.test(target) ? target : `${target}.ts`
      if (file.startsWith('robotics/')) found.add(`${path} -> ${file}`)
    }
  }
  return [...found].sort()
}

describe('the robotics line', () => {
  it('general code imports robotics only where the list says', () => {
    expect(crossings()).toEqual([...ALLOWED].sort())
  })
})
