import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { pieceCount, pieceOpen, PIECE_BYTES, writePageWithMedia } from './media-pieces.mjs'

const dir = mkdtempSync(join(tmpdir(), 'lysark-pieces-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

/** the pieces in a written page, by file number, joined back into bytes */
function filesIn(page) {
  const out = new Map()
  for (const m of page.matchAll(/<script type="application\/octet-stream" data-lysark-media="(\d+)" data-piece="(\d+)">([^<]*)<\/script>/g)) {
    const [, n, k, text] = m
    if (!out.has(n)) out.set(n, [])
    out.get(n)[Number(k)] = Buffer.from(text, 'base64')
  }
  return [...out.entries()].sort(([a], [b]) => a - b).map(([, parts]) => Buffer.concat(parts))
}

describe('video and audio stored in pieces (scripts/media-pieces.mjs, docs/media.md)', () => {
  it('counts the pieces as the writer writes them', () => {
    expect(PIECE_BYTES % 3).toBe(0)
    expect(pieceCount(0, 6)).toBe(1)
    expect(pieceCount(6, 6)).toBe(1)
    expect(pieceCount(7, 6)).toBe(2)
    expect(pieceCount(12, 6)).toBe(2)
  })

  it('writes each file in pieces before </body>, each piece base64 of its own, which join back into the file', () => {
    const files = [Buffer.from('0123456789abcdef'), Buffer.from('xyz'), Buffer.alloc(0), Buffer.from([0, 255, 1, 254, 2, 253])]
    const paths = files.map((bytes, n) => {
      const path = join(dir, `f${n}.bin`)
      writeFileSync(path, bytes)
      return path
    })
    const out = join(dir, 'page.html')
    const html = '<html><head><script>const s = "</body>"</script></head><body><div></div></body></html>'
    writePageWithMedia(html, paths, out, 6)
    const page = readFileSync(out, 'utf8')
    // before the last </body>, the page's own text kept as it was
    expect(page.startsWith('<html><head><script>const s = "</body>"</script></head><body><div></div><script type=')).toBe(true)
    expect(page.endsWith('</body></html>')).toBe(true)
    expect(filesIn(page)).toEqual(files)
    for (const [n, bytes] of files.entries()) {
      const count = (page.match(new RegExp(`data-lysark-media="${n}"`, 'g')) ?? []).length
      expect(count, `file ${n}`).toBe(pieceCount(bytes.length, 6))
    }
    expect(page).toContain(pieceOpen(0, 2))
    expect(page).not.toContain(pieceOpen(0, 3))
  })
})
