// Video and audio in the student file (docs/media.md): each file is stored in
// pieces, outside the deck's script, and the page joins them into a playable
// blob: when a slide shows the file (src/overlay/media.ts). In pieces, no
// string comes near a browser's ceiling for one string (about 384 MiB in
// Chrome and Firefox), nor Node's (512 MiB), however large the lecture.
//
// The build (vite-plugin-slides.ts) lists the files in MEDIA_MANIFEST next to
// the page it builds; buildLecture (lectures.mjs) then writes the page with
// the pieces before </body>, reading each file a piece at a time.
import { closeSync, openSync, readFileSync, readSync, writeSync } from 'node:fs'

/** bytes in a piece: a multiple of 3, so each piece's base64 stands alone (8 MiB of text) */
export const PIECE_BYTES = 6 * 1024 * 1024

/**
 * the bytes in a piece for this build: PIECE_BYTES, or for a test, so small
 * files are stored in several pieces too, LYSARK_PIECE_BYTES (a multiple of 3;
 * engine CI builds the test course with it)
 */
export function pieceBytes() {
  const asked = Number(process.env.LYSARK_PIECE_BYTES)
  if (!process.env.LYSARK_PIECE_BYTES) return PIECE_BYTES
  if (!Number.isInteger(asked) || asked <= 0 || asked % 3 !== 0) {
    throw new Error(`LYSARK_PIECE_BYTES is '${process.env.LYSARK_PIECE_BYTES}': it must be a whole number of bytes, a multiple of 3`)
  }
  return asked
}

/** the build's list of the files to store, by their number in the slides' `media` */
export const MEDIA_MANIFEST = 'lysark-media.json'

/** how many pieces a file of `bytes` is stored in */
export function pieceCount(bytes, size = pieceBytes()) {
  return Math.max(1, Math.ceil(bytes / size))
}

/** the element a piece is stored in: script text, which a browser keeps as it is and never runs */
export function pieceOpen(media, piece) {
  return `<script type="application/octet-stream" data-lysark-media="${media}" data-piece="${piece}">`
}

/**
 * Write the page `html` to `outFile` with the pieces of each file in `files`
 * (absolute paths, by their number) before its last </body>.
 */
export function writePageWithMedia(html, files, outFile, size = pieceBytes()) {
  const end = html.lastIndexOf('</body>')
  const at = end >= 0 ? end : html.length
  const out = openSync(outFile, 'w')
  try {
    writeSync(out, html.slice(0, at))
    const buffer = Buffer.alloc(size)
    files.forEach((file, n) => {
      const input = openSync(file, 'r')
      try {
        for (let piece = 0; ; piece++) {
          const read = readSync(input, buffer, 0, size, null)
          if (read === 0 && piece > 0) break
          writeSync(out, `${pieceOpen(n, piece)}${buffer.subarray(0, read).toString('base64')}</script>\n`)
          if (read < size) break
        }
      } finally {
        closeSync(input)
      }
    })
    writeSync(out, html.slice(at))
  } finally {
    closeSync(out)
  }
}

/** the files listed in a build's manifest, or none */
export function readManifest(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return []
  }
}
