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
import { dirname, join, posix, relative, resolve } from 'node:path'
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

/**
 * The relative module names a declaration file reads, as TypeScript finds them
 * (not text in a comment or a string type that looks like one): each import's
 * and export's, and each `import("…")` type's, which TypeScript writes for a
 * type it inferred. Each as its text and where it is, between its quotes, in
 * the order they come.
 */
function relativeNames(name, text) {
  const file = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true)
  const names = []
  const visit = (node) => {
    const literal =
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)
        ? node.moduleSpecifier
        : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)
          ? node.argument.literal
          : undefined
    if (literal && /^\.{1,2}\//.test(literal.text)) names.push({ spec: literal.text, start: literal.getStart(file) + 1, end: literal.end - 1 })
    ts.forEachChild(node, visit)
  }
  visit(file)
  return names
}

/**
 * Each declaration's relative imports with the file's extension, .js: TypeScript
 * keeps src/'s names, which have none, and a course whose tsconfig.json resolves
 * as Node does (module node16 or nodenext) can't read those in a package of
 * "type": "module", so lysark/api would be any. TypeScript reads ./pid.js as
 * ./pid.d.ts under every resolution, bundler's too; a name ending in / is a
 * folder's, ./dir/index.js. One that names no declaration made stops it.
 * `files` is each declaration's path in types/, with /, and its text.
 */
export function withExtensions(files) {
  for (const [name, text] of files) {
    const dir = posix.dirname(name)
    let named = text
    // from the last, so each one before is still where it was
    for (const { spec, start, end } of relativeNames(name, text).reverse()) {
      const folder = spec.endsWith('/')
      const bare = spec.replace(/\.js$/, '').replace(/\/$/, '')
      const base = posix.join(dir, bare)
      const file = !folder && files.has(`${base}.d.ts`) ? `${bare}.js` : files.has(`${base}/index.d.ts`) ? `${bare}/index.js` : undefined
      if (!file) throw new Error(`types/${name} imports ${spec}, which is none of the declarations made`)
      named = `${named.slice(0, start)}${file}${named.slice(end)}`
    }
    files.set(name, named)
  }
  return files
}

/** types/, as src/ makes it now: each file's path in it, with /, and its text */
export function apiTypes(root = ENGINE) {
  const config = join(root, 'tsconfig.json')
  const read = ts.readConfigFile(config, ts.sys.readFile)
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, '\n'))
  // its own path too, so its types (vite/client) are looked for from the engine, wherever it is run from
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root, undefined, config)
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
  return new Map([...withExtensions(files)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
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
