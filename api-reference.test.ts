import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import MarkdownIt from 'markdown-it'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

/**
 * docs/api-reference.md, the reference for `lysark/api`, held to the declarations a course is
 * type-checked against (types/api.d.ts, which scripts/api-types.mjs makes from src/api.ts and
 * scripts/api-types.test.mjs holds to it), as TypeScript reads them:
 *
 * - one entry per export, under the group docs/api.md's table puts it in, in that table's order;
 * - each entry's first words say what kind it is: a namespace, a class, a function, an interface
 *   or a type;
 * - a function's signature, a class's constructor and a type's definition, in a ```ts block, are
 *   the declaration's, its parameters' types and its return type word for word (a parameter the
 *   declaration destructures can have any name);
 * - a class `lysark/api` hands out as a type only (`export type { … }`), which code can't make with
 *   `new`, has no constructor shown, and its entry says it is handed out "as a type only";
 * - a class's or an interface's members, in a table headed "Member", are its public ones, in the
 *   declaration's order, inherited ones last, each `name?` if it is optional and `name(a, b)` if it
 *   is a method or a function, with the declaration's parameter names;
 * - `THREE` names the three.js version the engine pins.
 *
 * What each entry says a member does is the doc's to say, and isn't held.
 */

const ROOT = dirname(fileURLToPath(import.meta.url))
const DOC = readFileSync(join(ROOT, 'docs/api-reference.md'), 'utf8').replace(/\r\n/g, '\n')
const DOC_LINES = DOC.split('\n')
const TOKENS = new MarkdownIt().parse(DOC, {})

/** whitespace as single spaces, around brackets and punctuation none, as TypeScript prints it either way */
const squash = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([(){}[\]<>,;:|&=?])\s*/g, '$1')
    .replace(/;([}\]])/g, '$1')
    .replace(/;$/, '')
    .trim()

// --- the doc ---

interface Entry {
  name: string
  group: string
  /** the entry's lines, from below its heading to the next heading */
  text: string
  /** its first paragraph */
  lead: string
  /** its ```ts blocks */
  code: string[]
  /** its member table's rows, as cells, or undefined */
  members?: string[][]
}

const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())

function readEntries(): Entry[] {
  const headings = TOKENS.flatMap((token, i) =>
    token.type === 'heading_open' ? [{ level: Number(token.tag.slice(1)), text: TOKENS[i + 1].content, line: token.map![0], end: token.map![1] }] : [],
  )
  const entries: Entry[] = []
  let group = ''
  for (const [i, heading] of headings.entries()) {
    if (heading.level === 2) group = heading.text
    if (heading.level !== 3) continue
    const name = /^`([A-Za-z]+)`$/.exec(heading.text)?.[1]
    expect(name, `an entry's heading is its name in backticks: ### ${heading.text}`).toBeDefined()
    const next = headings[i + 1]?.line ?? DOC_LINES.length
    const lines = DOC_LINES.slice(heading.end, next)
    const inRange = (token: { map: [number, number] | null }) => token.map !== null && token.map[0] >= heading.end && token.map[0] < next
    const code = TOKENS.filter((t) => t.type === 'fence' && inRange(t)).map((t) => {
      expect(t.info.trim(), `${name}: its code blocks are \`\`\`ts`).toBe('ts')
      return t.content.trim()
    })
    const lead = lines.join('\n').trim().split(/\n\s*\n/)[0] ?? ''
    const start = lines.findIndex((line) => line.trim().startsWith('|') && cells(line)[0] === 'Member')
    let members: string[][] | undefined
    if (start >= 0) {
      members = []
      for (let j = start + 2; j < lines.length && lines[j].trim().startsWith('|'); j++) members.push(cells(lines[j]))
    }
    entries.push({ name: name!, group, text: lines.join('\n'), lead, code, members })
  }
  return entries
}

const ENTRIES = readEntries()

// --- the declarations ---

const program = ts.createProgram([join(ROOT, 'types/api.d.ts')], {
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
  types: [],
})
const checker = program.getTypeChecker()
const apiFile = program.getSourceFile(join(ROOT, 'types/api.d.ts'))!
const EXPORTS = new Map(
  checker.getExportsOfModule(checker.getSymbolAtLocation(apiFile)!).map((symbol) => {
    const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
    return [symbol.name, target] as const
  }),
)
/** the names `types/api.d.ts` exports with `export type { … }` or `export { type … }`: no value at run time */
const TYPE_ONLY = new Set(
  apiFile.statements.flatMap((statement) =>
    ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)
      ? statement.exportClause.elements.filter((e) => statement.isTypeOnly || e.isTypeOnly).map((e) => e.name.text)
      : [],
  ),
)

type Kind = 'namespace' | 'class' | 'function' | 'interface' | 'type'
function kindOf(symbol: ts.Symbol): Kind {
  const f = symbol.flags
  if (f & ts.SymbolFlags.Class) return 'class'
  if (f & ts.SymbolFlags.Function) return 'function'
  if (f & ts.SymbolFlags.Interface) return 'interface'
  if (f & ts.SymbolFlags.TypeAlias) return 'type'
  if (f & (ts.SymbolFlags.ValueModule | ts.SymbolFlags.NamespaceModule)) return 'namespace'
  throw new Error(`${symbol.name}: a kind of export this test doesn't know`)
}
const LEADS: Record<Kind, string> = { namespace: 'A namespace', class: 'A class', function: 'A function', interface: 'An interface', type: 'A type' }

const declaration = <T extends ts.Node>(symbol: ts.Symbol, is: (node: ts.Node) => node is T): T => {
  const found = (symbol.declarations as readonly ts.Node[] | undefined)?.find(is)
  expect(found, `${symbol.name}: its declaration`).toBeDefined()
  return found!
}

/** a parameter list as the test compares it: each one's name (null for a destructured one), `?` and type */
interface Param {
  name: string | null
  optional: boolean
  type: string
}
function paramsOf(node: ts.SignatureDeclarationBase): Param[] {
  return node.parameters.map((p) => ({
    name: ts.isIdentifier(p.name) ? p.name.text : null,
    optional: p.questionToken !== undefined || p.initializer !== undefined,
    type: p.type ? squash(p.type.getText()) : '',
  }))
}
function sameParams(doc: Param[], declared: Param[], what: string): void {
  expect(doc.length, `${what}: how many parameters`).toBe(declared.length)
  for (const [i, p] of declared.entries()) {
    if (p.name !== null) expect(doc[i].name, `${what}: parameter ${i + 1}'s name`).toBe(p.name)
    expect(doc[i].optional, `${what}: whether ${p.name ?? `parameter ${i + 1}`} is optional`).toBe(p.optional)
    expect(doc[i].type, `${what}: ${p.name ?? `parameter ${i + 1}`}'s type`).toBe(p.type)
  }
}
/** a signature written in the doc, `name<T>(a: A): R`, read as TypeScript reads a declared function */
function docSignature(text: string): ts.FunctionDeclaration {
  const file = ts.createSourceFile('doc.ts', `declare function ${text.replace(/^new\s+/, '')}`, ts.ScriptTarget.Latest, true)
  const [statement] = file.statements
  expect(statement && ts.isFunctionDeclaration(statement), `a signature TypeScript reads: ${text}`).toBe(true)
  return statement as ts.FunctionDeclaration
}

/** a member's public properties and methods, in the declaration's order, inherited ones last */
function membersOf(symbol: ts.Symbol): { name: string; optional: boolean; params: string[] | null }[] {
  const type = checker.getDeclaredTypeOfSymbol(symbol)
  return checker
    .getPropertiesOfType(type)
    .filter((p) => {
      const node = p.valueDeclaration ?? p.declarations?.[0]
      return !node || !(ts.getCombinedModifierFlags(node as ts.Declaration) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected))
    })
    .filter((p) => !p.name.startsWith('#') && !p.name.startsWith('__'))
    .map((p) => {
      const node = p.valueDeclaration ?? p.declarations?.[0]
      let params: string[] | null = null
      if (node && (ts.isMethodSignature(node) || ts.isMethodDeclaration(node))) params = node.parameters.map((q) => q.name.getText())
      else if (node && (ts.isPropertySignature(node) || ts.isPropertyDeclaration(node)) && node.type && ts.isFunctionTypeNode(node.type)) {
        params = node.type.parameters.map((q) => q.name.getText())
      }
      return { name: p.name, optional: (p.flags & ts.SymbolFlags.Optional) !== 0, params }
    })
}

// --- docs/api.md's groups ---

const API_MD = readFileSync(join(ROOT, 'docs/api.md'), 'utf8').replace(/\r\n/g, '\n')
const GROUPS = (() => {
  const lines = API_MD.split('\n')
  const at = lines.findIndex((line) => /^\| Group \| Values \| Types \|$/.test(line.trim()))
  expect(at, "docs/api.md's table of groups").toBeGreaterThanOrEqual(0)
  const groups: { group: string; names: string[] }[] = []
  for (let i = at + 2; i < lines.length && lines[i].startsWith('|'); i++) {
    const [group, values, types] = cells(lines[i])
    const names = (cell: string) => [...cell.matchAll(/`([A-Za-z]+)`/g)].map((m) => m[1])
    groups.push({ group, names: [...names(values), ...names(types)] })
  }
  return groups
})()

describe('docs/api-reference.md: its entries', () => {
  it("has one entry for each of lysark/api's names, in docs/api.md's groups and order", () => {
    expect(GROUPS.flatMap((g) => g.names).sort()).toEqual([...EXPORTS.keys()].sort())
    const doc = [...new Set(ENTRIES.map((e) => e.group))]
    expect(doc.map((g) => g.toLowerCase())).toEqual(GROUPS.map((g) => g.group.toLowerCase()))
    for (const { group, names } of GROUPS) {
      expect(
        ENTRIES.filter((e) => e.group.toLowerCase() === group.toLowerCase()).map((e) => e.name),
        group,
      ).toEqual(names)
    }
  })

  for (const entry of ENTRIES) {
    it(`holds ${entry.name} to its declaration`, () => {
      const symbol = EXPORTS.get(entry.name)
      expect(symbol, `${entry.name} is one of lysark/api's names`).toBeDefined()
      const kind = kindOf(symbol!)
      expect(entry.lead, `${entry.name}'s first words`).toMatch(new RegExp(`^${LEADS[kind]}\\b`))

      if (kind === 'function') {
        const node = declaration(symbol!, ts.isFunctionDeclaration)
        expect(entry.code, `${entry.name}: one signature`).toHaveLength(1)
        const doc = docSignature(entry.code[0])
        expect(doc.name?.text, `${entry.name}: the signature's name`).toBe(entry.name)
        expect(squash(doc.typeParameters?.map((t) => t.getText()).join(',') ?? ''), `${entry.name}: type parameters`).toBe(
          squash(node.typeParameters?.map((t) => t.getText()).join(',') ?? ''),
        )
        sameParams(paramsOf(doc), paramsOf(node), entry.name)
        expect(squash(doc.type?.getText() ?? ''), `${entry.name}: its return type`).toBe(squash(node.type?.getText() ?? ''))
      }

      if (kind === 'class') {
        const node = declaration(symbol!, ts.isClassDeclaration)
        const ctor = node.members.find(ts.isConstructorDeclaration)
        const typeOnly = TYPE_ONLY.has(entry.name)
        const shown = entry.code.filter((c) => c.startsWith(`new ${entry.name}(`))
        expect(entry.code, `${entry.name}: no code block but its constructor`).toEqual(shown)
        expect(shown, `${entry.name}: its constructor, as \`new ${entry.name}(…)\`, unless a type only`).toHaveLength(ctor && !typeOnly ? 1 : 0)
        if (ctor && !typeOnly) sameParams(paramsOf(docSignature(shown[0])), paramsOf(ctor), `new ${entry.name}`)
        expect(entry.lead.replace(/\s+/g, ' ').includes('as a type only'), `${entry.name}: whether its lead says it is handed out "as a type only"`).toBe(typeOnly)
      }

      if (kind === 'type') {
        const node = declaration(symbol!, ts.isTypeAliasDeclaration)
        expect(entry.code, `${entry.name}: its definition`).toHaveLength(1)
        const declared = squash(node.getText().replace(/^export\s+/, '').replace(/^declare\s+/, ''))
        expect(squash(entry.code[0]), `${entry.name}: its definition, as declared`).toBe(declared)
      }

      if (kind === 'class' || kind === 'interface') {
        expect(entry.members, `${entry.name}: a table headed "Member"`).toBeDefined()
        const declared = membersOf(symbol!)
        const doc = entry.members!.map((row) => {
          const m = /^`([A-Za-z_$][\w$]*)(\?)?(?:\(([^)]*)\))?`$/.exec(row[0])
          expect(m, `${entry.name}: a member written \`name\`, \`name?\` or \`name(a, b)\`: ${row[0]}`).not.toBeNull()
          const params = m![3] === undefined ? null : m![3].split(',').map((p) => p.trim()).filter(Boolean)
          return { name: m![1], optional: m![2] === '?', params }
        })
        expect(
          doc.map((d) => d.name),
          `${entry.name}: its members, in order`,
        ).toEqual(declared.map((d) => d.name))
        for (const [i, d] of declared.entries()) {
          expect(doc[i].optional, `${entry.name}.${d.name}: optional`).toBe(d.optional)
          expect(doc[i].params, `${entry.name}.${d.name}: its parameters`).toEqual(d.params)
          expect(entry.members![i][1] ?? '', `${entry.name}.${d.name}: what it is`).not.toBe('')
        }
      } else {
        expect(entry.members, `${entry.name}: no member table, as a ${kind}`).toBeUndefined()
      }
      if (kind === 'interface') expect(entry.code, `${entry.name}: no code block`).toEqual([])
    })
  }

  it('names the three.js the engine pins', () => {
    const version = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies.three as string
    const entry = ENTRIES.find((e) => e.name === 'THREE')
    expect(entry).toBeDefined()
    expect(entry!.text.replace(/\s+/g, ' ')).toContain(`three.js ${version}`)
  })
})
