import { describe, expect, it } from 'vitest'

/**
 * The line between the general engine and robotics (docs/robotics.md). Code
 * outside src/robotics/ may import from it only where this list says so: the
 * places it does today, which steps 12 to 14 of
 * docs/lysark-for-others-proposal.md remove one by one (the scene catalogue,
 * the feature hook, the registries). A new crossing fails this test, and so
 * does a listed one that is gone, so the list only ever shrinks.
 */
const ALLOWED: string[] = []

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

/**
 * Robotics' side of the line (docs/api.md): its code reaches the engine only
 * through the public door, src/api.ts (`lysark/api`), and the internal one,
 * src/api-internal.ts, for its compile and editor halves; course code will have
 * the public door alone. Its tests may build the engine's parts directly (a
 * motion system, the features) to run robotics as the page does.
 */
const DOORS = ['api.ts', 'api-internal.ts']

/**
 * 'robotics/x.ts -> engine/y.ts' for each relative import (or type merge) from
 * robotics' code to the engine past the doors. A file list Vite fills in
 * (`import.meta.glob`) could reach any file unseen, so robotics' code has none
 * ('robotics/x.ts -> import.meta.glob'); the build finds its scenes and its
 * halves by folder (vite-plugin-scenes.ts) instead.
 */
function reaches(): string[] {
  const found = new Set<string>()
  for (const { path, text } of SOURCES) {
    if (!path.startsWith('robotics/') || /\.test\.ts$/.test(path)) continue
    if (/\bimport\.meta\.glob\b/.test(text)) found.add(`${path} -> import.meta.glob`)
    const dir = path.split('/').slice(0, -1).join('/')
    for (const m of text.matchAll(/(?:\bfrom|\bimport|\bdeclare module)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = joinPath(dir, m[1].replace(/\?.*$/, ''))
      const file = /\.[a-z]+$/i.test(target) ? target : `${target}.ts`
      if (!file.startsWith('robotics/') && !DOORS.includes(file)) found.add(`${path} -> ${file}`)
    }
  }
  return [...found].sort()
}

/**
 * The author's rule (2026-12-03, lysark-v2.md section 8): their own code uses `lysark/api` as a
 * course's would. A course has no internal door, so each of robotics' files that takes from it
 * marks something a course can't do yet (docs/api.md, "What a course can't do yet"): the
 * compile half (the `trajectory:` slide key and the six widgets' checks) and the editor half
 * (the drag of the robot's tool). The list only shrinks: a new use fails, and so does a listed
 * one that is gone.
 */
const INTERNAL_DOOR_USERS = ['robotics/compile.ts', 'robotics/editor.ts']

function internalDoorUsers(): string[] {
  const found = new Set<string>()
  for (const { path, text } of SOURCES) {
    if (!path.startsWith('robotics/') || /\.test\.ts$/.test(path)) continue
    const dir = path.split('/').slice(0, -1).join('/')
    for (const m of text.matchAll(/(?:\bfrom|\bimport|\bdeclare module)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      if (joinPath(dir, m[1].replace(/\?.*$/, '')).replace(/\.ts$/, '') === 'api-internal') found.add(path)
    }
  }
  return [...found].sort()
}

describe('the robotics line', () => {
  it('only the compile and editor halves take from the internal door, the list of what a course cannot do yet', () => {
    expect(internalDoorUsers()).toEqual([...INTERNAL_DOOR_USERS].sort())
  })

  it('general code imports robotics only where the list says', () => {
    expect(crossings()).toEqual([...ALLOWED].sort())
  })

  it('robotics reaches the engine only through its doors', () => {
    expect(reaches()).toEqual([])
  })

  it('sees robotics’ imports of the doors (the scan above reads them)', () => {
    const arm = SOURCES.find((s) => s.path === 'robotics/scenes/arm.ts')!
    expect(arm.text).toMatch(/from '\.\.\/\.\.\/api'/)
  })
})
