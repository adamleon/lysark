// usage: node scripts/api-types.mjs [--check]
//
// Makes types/, the declarations of `lysark/api` that a course's own code is
// type-checked against (docs/api.md, "How course code is type-checked"):
// TypeScript's declarations of src/api.ts and of the files it brings types
// from, the same as `tsc --emitDeclarationOnly` gives with the engine's
// tsconfig.json, and types/imports.d.ts, what a course's scene imports besides
// code. package.json's `exports` gives them to TypeScript; Vite still builds
// from src/api.ts. With --check it writes nothing and fails if types/ isn't
// what src/ makes now; scripts/api-types.test.mjs does the same in the tests.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const ENGINE = resolve(fileURLToPath(import.meta.url), '..', '..')

const BANNER =
  '// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):\n' +
  '// change src/ and run it again, never this file.\n'

/**
 * What a course's scene imports besides code, as the build lets it
 * (vite-plugin-scenes.ts, docs/course-scenes.md "Files a scene brings"):
 * a file's bytes as a data: URL, and its text. A .json file's data needs
 * nothing here (tsconfig.course.json's resolveJsonModule); a stylesheet the
 * build refuses, so it has no declaration either.
 */
const IMPORTS = `${BANNER}
/** a file a scene brings as its bytes, as a data: URL (a model is read with loadModel) */
declare module '*?inline' {
  const dataUrl: string
  export default dataUrl
}

/** a file a scene brings as its text */
declare module '*?raw' {
  const text: string
  export default text
}
`

/** types/, as src/ makes it now: each file's path in it, with /, and its text */
export function apiTypes(root = ENGINE) {
  const read = ts.readConfigFile(join(root, 'tsconfig.json'), ts.sys.readFile)
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'))
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root)
  const out = join(root, 'types')
  const options = {
    ...parsed.options,
    noEmit: false,
    declaration: true,
    emitDeclarationOnly: true,
    declarationMap: false,
    sourceMap: false,
    outDir: out,
    rootDir: join(root, 'src'),
    newLine: ts.NewLineKind.LineFeed,
  }
  const program = ts.createProgram({ rootNames: [join(root, 'src', 'api.ts')], options })
  const problems = ts.getPreEmitDiagnostics(program)
  if (problems.length > 0) {
    const host = { getCanonicalFileName: (f) => f, getCurrentDirectory: () => root, getNewLine: () => '\n' }
    throw new Error(`src/ doesn't type-check, so its declarations would be wrong:\n${ts.formatDiagnostics(problems, host)}`)
  }
  const files = new Map([['imports.d.ts', IMPORTS]])
  const emitted = program.emit(
    undefined,
    (file, text) => {
      const name = relative(out, file).split('\\').join('/')
      // the API's own file brings the imports' declarations to every course file that uses it
      files.set(name, `${BANNER}${name === 'api.d.ts' ? '/// <reference path="./imports.d.ts" />\n' : ''}${text}`)
    },
    undefined,
    true,
  )
  if (emitted.emitSkipped) throw new Error('TypeScript made no declarations')
  return new Map([...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

/** types/ as it is on disk, in the same form */
export function typesOnDisk(root = ENGINE) {
  const dir = join(root, 'types')
  const files = new Map()
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const file = join(at, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (entry.isFile()) files.set(relative(dir, file).split('\\').join('/'), readFileSync(file, 'utf8'))
    }
  }
  if (existsSync(dir)) walk(dir)
  return new Map([...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

/** the files that differ: made but not there, there but not made, or not the same */
export function typesDiffer(made, there) {
  return [...new Set([...made.keys(), ...there.keys()])].filter((name) => made.get(name) !== there.get(name)).sort()
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const made = apiTypes()
  const differ = typesDiffer(made, typesOnDisk())
  if (process.argv.includes('--check')) {
    if (differ.length > 0) {
      console.error(`types/ isn't what src/ makes now (${differ.join(', ')}): run node scripts/api-types.mjs`)
      process.exit(1)
    }
    console.log(`types/ is what src/ makes: ${made.size} files`)
  } else {
    const dir = join(ENGINE, 'types')
    rmSync(dir, { recursive: true, force: true })
    for (const [name, text] of made) {
      mkdirSync(dirname(join(dir, name)), { recursive: true })
      writeFileSync(join(dir, name), text)
    }
    console.log(`types/: ${made.size} files${differ.length > 0 ? `, ${differ.length} changed` : ', none changed'}`)
  }
}
