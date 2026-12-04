// lysark typecheck: a course's own code type-checked in one step (docs/api.md, "How course code
// is type-checked"). It reads the TypeScript and three.js types the course installed, and first
// holds them to the versions this engine names, saying the line to install them when they are
// missing or differ, so moving the engine (the Update engine workflow) needn't install them too.
// With no tsconfig.json in the course it checks lysark/ with the engine's tsconfig.course.json, as
// the file the docs give would; a course that has one is checked as it says, as tsc checks it.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

/** the packages a course installs to type-check, beside the engine's own */
export const TYPECHECK_PACKAGES = ['typescript', '@types/three']

/** what TypeScript reads as code with allowJs (tsconfig.course.json), by its file's end */
const CODE = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/
/** the folders TypeScript's include leaves out unless named (its default exclude) */
const PACKAGE_FOLDERS = new Set(['node_modules', 'bower_components', 'jspm_packages'])

export const NOT_A_COURSE = "lysark typecheck runs in a course's folder, the one with its package.json and its lectures/ or lysark/"
export const NO_CODE = 'the course has no code of its own to check (no .ts or .js file in lysark/)'

/**
 * Whether TypeScript's include of `dir` reads a file as code, as its wildcard matching goes: into
 * linked folders (a junction or a symlink, each once), past names starting with '.', the package
 * folders and a minified `.min.js`. It may find code TypeScript doesn't read (it matches those
 * names in their case, where TypeScript on Windows and macOS matches any), never the reverse.
 */
function hasCode(dir, seen = new Set()) {
  let entries
  try {
    const real = realpathSync(dir)
    if (seen.has(real)) return false
    seen.add(real)
    entries = readdirSync(dir, { withFileTypes: true })
  } catch {
    return false
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || PACKAGE_FOLDERS.has(entry.name)) continue
    const path = join(dir, entry.name)
    let folder = entry.isDirectory()
    let file = entry.isFile()
    if (entry.isSymbolicLink()) {
      try {
        const stats = statSync(path)
        folder = stats.isDirectory()
        file = stats.isFile()
      } catch {
        continue // a link to nothing
      }
    }
    if (folder ? hasCode(path, seen) : file && CODE.test(entry.name) && !entry.name.endsWith('.min.js')) return true
  }
  return false
}

/**
 * A package's version as Node finds it from the course: in its node_modules, or a folder's above
 * (a workspace's), as `require` and TypeScript look; null when it isn't there
 */
function installed(courseRoot, name) {
  for (let dir = courseRoot; ; dir = dirname(dir)) {
    const file = join(dir, 'node_modules', ...name.split('/'), 'package.json')
    if (existsSync(file)) {
      try {
        return String(JSON.parse(readFileSync(file, 'utf8')).version ?? '') || null
      } catch {
        return null
      }
    }
    if (dirname(dir) === dir) return null
  }
}

/** the versions this engine names for TYPECHECK_PACKAGES, from its package.json's devDependencies */
export function namedVersions(engineRoot) {
  const pkg = JSON.parse(readFileSync(join(engineRoot, 'package.json'), 'utf8'))
  return Object.fromEntries(TYPECHECK_PACKAGES.map((name) => [name, String(pkg.devDependencies?.[name] ?? '').replace(/^[~^=]/, '')]))
}

/**
 * Type-checks the course at `courseRoot` against the engine at `engineRoot`. Returns whether its
 * code has no mistakes (true too when it has no tsconfig.json and no code of its own), and the
 * lines to show: the mistakes as tsc writes them, `pretty` as in a terminal, and what to do.
 */
export function typecheck({ courseRoot, engineRoot, pretty = false }) {
  // a course's folder, where its package.json is, and with no tsconfig.json its lectures/ or
  // lysark/: from one inside it, or a workspace's above, lysark/ isn't found, and the check would
  // pass code it never read
  const config = join(courseRoot, 'tsconfig.json')
  const own = existsSync(config)
  const course = own || existsSync(join(courseRoot, 'lysark')) || existsSync(join(courseRoot, 'lectures'))
  if (!existsSync(join(courseRoot, 'package.json')) || !course) return { ok: false, lines: [NOT_A_COURSE] }
  // nothing to install for a course with no code: hasCode may find code where TypeScript reads
  // none (a name in another case), and then TypeScript, once installed, decides
  if (!own && !hasCode(join(courseRoot, 'lysark'))) return { ok: true, lines: [NO_CODE] }

  const named = namedVersions(engineRoot)
  const wrong = TYPECHECK_PACKAGES.map((name) => ({ name, has: installed(courseRoot, name), wants: named[name] })).filter(
    ({ has, wants }) => has !== wants,
  )
  if (wrong.length > 0) {
    const install = `npm install --save-dev --save-exact ${TYPECHECK_PACKAGES.map((name) => `${name}@${named[name]}`).join(' ')}`
    return {
      ok: false,
      lines: [
        "type-checking needs TypeScript and three.js's types in the course, at the versions this engine names:",
        ...wrong.map(({ name, has, wants }) => `  ${name} ${wants}: ${has ? `${has} is installed` : 'not installed'}`),
        'Install them with this line (about 36 MB, used only for checking: the build needs neither);',
        'after the engine moves, lysark typecheck says so when they must move too:',
        `  ${install}`,
      ],
    }
  }

  // the course's own TypeScript, as `npx tsc` would run it
  const ts = createRequire(join(courseRoot, 'package.json'))('typescript')
  const host = { getCanonicalFileName: (f) => f, getCurrentDirectory: () => courseRoot, getNewLine: () => '\n' }
  let parsed
  // in colour as tsc decides: the config's pretty, else the default the caller gives
  const say = (diagnostics) =>
    ((parsed?.options.pretty ?? pretty) ? ts.formatDiagnosticsWithColorAndContext(diagnostics, host) : ts.formatDiagnostics(diagnostics, host))
      .trimEnd()
      .split('\n')
  if (own) {
    // read as tsc reads it, so its own mistakes are said with their line, each of them
    let unreadable
    parsed = ts.getParsedCommandLineOfConfigFile(config, undefined, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: (diagnostic) => (unreadable = diagnostic),
    })
    if (!parsed) return { ok: false, lines: say([unreadable]) }
  } else {
    parsed = ts.parseJsonConfigFileContent({ extends: 'lysark/tsconfig.course.json', include: ['lysark'] }, ts.sys, courseRoot, undefined, config)
  }
  // with no tsconfig.json, what TypeScript itself reads of lysark/ decides whether there is code
  if (!own && parsed.fileNames.length === 0) return { ok: true, lines: [NO_CODE] }
  const configDiagnostics = ts.getConfigFileParsingDiagnostics(parsed)
  const program = ts.createProgram({
    rootNames: parsed.fileNames,
    options: parsed.options,
    projectReferences: parsed.projectReferences,
    configFileParsingDiagnostics: configDiagnostics,
  })
  // gathered as tsc gathers them (emitFilesAndReportErrors in TypeScript's tsc): a syntax mistake
  // holds back the rest, and a mistake in the options or the global types the code's types, so
  // one typo isn't buried under what follows from it; then sorted by file, the config's with
  // the code's. Nothing is written, as with tsconfig.course.json's noEmit.
  const all = [...configDiagnostics, ...program.getSyntacticDiagnostics()]
  if (all.length === configDiagnostics.length) {
    all.push(...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics())
    if (all.length === configDiagnostics.length) all.push(...program.getSemanticDiagnostics())
    if (parsed.options.noEmit && ts.getEmitDeclarations(parsed.options) && all.length === configDiagnostics.length) {
      all.push(...program.getDeclarationDiagnostics())
    }
  }
  const diagnostics = ts.sortAndDeduplicateDiagnostics(all)
  const errors = diagnostics.filter((d) => d.category === ts.DiagnosticCategory.Error)
  const files = parsed.fileNames.length
  const of = `${files} file${files === 1 ? '' : 's'}${own ? '' : ' in lysark/'}`
  if (errors.length === 0) {
    return { ok: true, lines: [...(diagnostics.length ? say(diagnostics) : []), `no mistakes found in ${of}`] }
  }
  return { ok: false, lines: [...say(diagnostics), `${errors.length} mistake${errors.length === 1 ? '' : 's'} found, checking ${of}`] }
}
