// Every export of a deck makes the same pages (docs/pdf-clock.md; the author's answer of
// 2026-12-04, lysark-v2.md section 8). For each lecture file named, it is exported to a PDF twice,
// one export after the other in this one browser setup, never against a PDF kept from before (the
// pixels differ between machines and Chromium versions), and the two files must be the same, byte
// for byte. On a difference, the pages that differ are named, with how many pixels of each.
//
// The comparison is checked first, on a copy of the first export with one pixel changed, so a
// check that can't see a difference doesn't pass.
//
//   node scripts/check-pdf-same.mjs dist/demo.html [more.html ...]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'
import { PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib'
import { exportPdf } from './export-pdf.mjs'

const files = process.argv.slice(2)
if (files.length === 0) {
  console.error('usage: node scripts/check-pdf-same.mjs <lecture.html> [more.html ...]')
  process.exit(2)
}

/** each page's picture, as pdf-lib embeds a screenshot: an image of 8-bit RGB, deflated */
async function pictures(bytes) {
  const pdf = await PDFDocument.load(bytes, { updateMetadata: false })
  return pdf.getPages().map((page) => {
    const xobjects = page.node.Resources().lookup(PDFName.of('XObject'), PDFDict)
    const [[, ref]] = xobjects.entries()
    const stream = pdf.context.lookup(ref, PDFRawStream)
    const size = (key) => stream.dict.lookup(PDFName.of(key), PDFNumber).asNumber()
    return { pdf, ref, stream, width: size('Width'), height: size('Height') }
  })
}

/** the pages of two PDFs that differ: [page number, pixels that differ, of how many] */
async function differences(a, b) {
  const [left, right] = [await pictures(a), await pictures(b)]
  if (left.length !== right.length) return [[0, `${left.length} pages against ${right.length}`]]
  const found = []
  for (const [k, one] of left.entries()) {
    const other = right[k]
    if (Buffer.from(one.stream.contents).equals(Buffer.from(other.stream.contents))) continue
    if (one.width !== other.width || one.height !== other.height) {
      found.push([k + 1, `${one.width} x ${one.height} against ${other.width} x ${other.height}`])
      continue
    }
    const [x, y] = [inflateSync(one.stream.contents), inflateSync(other.stream.contents)]
    let pixels = 0
    for (let p = 0; p < x.length; p += 3) if (x[p] !== y[p] || x[p + 1] !== y[p + 1] || x[p + 2] !== y[p + 2]) pixels++
    found.push([k + 1, `${pixels} of ${one.width * one.height} pixels`])
  }
  return found
}

/** a copy of a PDF with one pixel of its first page changed */
async function withOnePixelChanged(bytes) {
  const [first] = await pictures(bytes)
  const raw = Buffer.from(inflateSync(first.stream.contents))
  raw[0] ^= 0xff
  first.pdf.context.assign(first.ref, PDFRawStream.of(first.stream.dict, deflateSync(raw)))
  return Buffer.from(await first.pdf.save())
}

let failed = 0
const dir = mkdtempSync(join(tmpdir(), 'lysark-pdf-same-'))
try {
  for (const file of files) {
    const name = basename(file)
    const started = Date.now()
    const [a, b] = [join(dir, 'a.pdf'), join(dir, 'b.pdf')]
    const pages = await exportPdf(file, a)
    const first = readFileSync(a)
    // the comparison sees a pixel's difference, and names its page
    const seen = await differences(first, await withOnePixelChanged(first))
    const [{ width, height }] = await pictures(first)
    if (seen.length !== 1 || seen[0][0] !== 1 || seen[0][1] !== `1 of ${width * height} pixels`) {
      console.error(`FAIL  ${name}: the comparison doesn't see one pixel changed on page 1 (${JSON.stringify(seen)})`)
      failed++
      continue
    }
    await exportPdf(file, b)
    const second = readFileSync(b)
    const seconds = Math.round((Date.now() - started) / 1000)
    if (first.equals(second)) {
      console.log(`pass  ${name}: exported twice, ${pages} pages, the same file (${seconds} s)`)
      continue
    }
    failed++
    const found = await differences(first, second)
    console.error(`FAIL  ${name}: exported twice, ${pages} pages, the files differ (${seconds} s)`)
    for (const [page, how] of found) console.error(`      page ${page}: ${how}`)
    if (found.length === 0) console.error('      every page the same: what differs is outside the pages')
    // the two PDFs, to look at
    const keep = join(tmpdir(), `lysark-pdf-same-${name.replace(/\.html$/, '')}`)
    writeFileSync(`${keep}-1.pdf`, first)
    writeFileSync(`${keep}-2.pdf`, second)
    console.error(`      kept as ${keep}-1.pdf and -2.pdf`)
  }
} finally {
  rmSync(dir, { recursive: true, force: true })
}
process.exit(failed ? 1 : 0)
