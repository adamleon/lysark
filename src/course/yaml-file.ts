import { isMap, isScalar, LineCounter, parseDocument, visit, type Node, type Pair, type YAMLMap } from 'yaml'
import { closest } from '../compiler/closest'

/**
 * A course file in YAML (lysark/course.yaml, lysark/theme.yaml;
 * docs/course-files.md), opened for checking: every error names the file and
 * the line. Like the compiler, this never reads files: the caller passes the
 * text in.
 */
export interface YamlFile {
  /** the top-level mapping; empty for an empty file */
  root: YAMLMap<Node, Node> | null
  /** the line a node is written on */
  lineOf(node: unknown): number
  /** throw `<path>, line N: message` */
  fail(node: unknown, message: string): never
}

export function openYaml(text: string, path: string, what: string): YamlFile {
  const lines = new LineCounter()
  const doc = parseDocument(text.replace(/^﻿/, ''), { lineCounter: lines })
  const lineOf = (node: unknown): number => {
    const range = (node as { range?: [number, number, number] } | null)?.range
    return range ? lines.linePos(range[0]).line : 1
  }
  const fail = (node: unknown, message: string): never => {
    throw new Error(`${path}, line ${lineOf(node)}: ${message}`)
  }
  if (doc.errors.length > 0) {
    const error = doc.errors[0]
    // yaml ends its first line with where it is: the line is said already
    const message = error.message.split('\n')[0].replace(/ at line \d+, column \d+:?$/, '')
    throw new Error(`${path}, line ${error.linePos?.[0].line ?? 1}: ${message}`)
  }
  visit(doc, {
    Alias(_, node) {
      fail(node, `aliases (*name) aren't supported in ${what}: write the values out`)
    },
    Pair(_, pair) {
      if (isScalar(pair.key) && pair.key.value === '<<') fail(pair.key, `merge keys (<<) aren't supported in ${what}: write the values out`)
    },
  })
  const root = doc.contents
  if (root === null || (isScalar(root) && (root.value === null || root.value === ''))) return { root: null, lineOf, fail }
  if (!isMap(root)) return fail(root, `${what} is a YAML mapping of settings, such as 'language: en'`)
  return { root: root as YAMLMap<Node, Node>, lineOf, fail }
}

/** a mapping's pairs by key, after checking every key is one of `known` */
export function knownPairs(
  file: YamlFile,
  map: YAMLMap<Node, Node>,
  known: readonly string[],
  where: string,
): Map<string, Pair<Node, Node>> {
  const out = new Map<string, Pair<Node, Node>>()
  for (const pair of map.items) {
    const key = isScalar(pair.key) ? pair.key.value : undefined
    if (typeof key !== 'string' || !known.includes(key)) {
      const guess = typeof key === 'string' ? closest(key, known) : undefined
      file.fail(
        pair.key,
        `'${String(key)}' isn't ${where}.${guess ? ` Did you mean '${guess}'?` : ''} ` +
          `${known.length === 1 ? 'The only one is' : 'They are'}: ${known.join(', ')}`,
      )
    }
    out.set(key as string, pair)
  }
  return out
}

/** true for `key:` with nothing after it, or `key: null` */
export function isEmpty(node: unknown): boolean {
  return node === null || node === undefined || (isScalar(node) && node.value === null)
}
