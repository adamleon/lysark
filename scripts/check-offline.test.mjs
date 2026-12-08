// lysark check's second run after a lost WebGL context (checkAgainIfLost, scripts/check-offline.mjs;
// docs/course-scenes.md, "Freed and counted"), with stand-in runs in place of a browser's, and the
// GPU lines after a loss (whatGpuHolds). The loss as a real page has it, scripts/check-lost-context.mjs
// checks; the GPU lines without one, scripts/check-left-behind.mjs.
import { describe, expect, it } from 'vitest'
import { checkAgainIfLost, didNotStart, whatGpuHolds, whenLost } from './check-offline.mjs'

/** a stand-in run: what it found by kind, its lines, and the losses it noted */
function run({ lost = [], found = {} } = {}) {
  const problems = Object.values(found).flat()
  const lines = ['slides stepped: 3 (forward + backward)', ...problems.map((p) => `said: ${p}`)]
  return { ok: problems.length === 0, lines, problems, lost, found }
}
/** the runs, one for each call, and how many were made */
function runs(...reports) {
  let made = 0
  const next = async () => reports[made++]
  return { next, made: () => made }
}

const START = { lost: true, slide: 0, drawn: false }
const ON_SLIDE_2 = { lost: true, slide: 1, drawn: true }
const BACK = { lost: false, slide: 1, drawn: false }

describe('whenLost', () => {
  it('says each loss, where it came and whether it was given back', () => {
    expect(whenLost([START, BACK])).toBe('on slide 1, before the deck drew anything in 3D, given back')
    expect(whenLost([ON_SLIDE_2])).toBe('on slide 2, not given back')
    expect(whenLost([{ lost: true, slide: null, drawn: false }, BACK, ON_SLIDE_2, BACK])).toBe(
      'as the page loaded, given back; on slide 2, given back',
    )
    // a loss followed by another isn't given back in between
    expect(whenLost([ON_SLIDE_2, ON_SLIDE_2, BACK])).toBe('on slide 2, not given back; on slide 2, given back')
  })
})

describe('checkAgainIfLost', () => {
  it('with no loss, is the one run, unchanged', async () => {
    const only = run({ found: { left: ['Left on the page by the scenes: 1 element'] } })
    const made = runs(only)
    const report = await checkAgainIfLost(made.next)
    expect(made.made()).toBe(1)
    expect(report).toEqual({ ok: false, lines: only.lines, problems: only.problems, contextLost: 0 })
  })

  it("lost once, is the second run's verdict, after a line saying the first lost it", async () => {
    const second = run()
    const made = runs(run({ lost: [START, BACK] }), second)
    const report = await checkAgainIfLost(made.next)
    expect(made.made()).toBe(2)
    expect(report.ok).toBe(true)
    expect(report.contextLost).toBe(1)
    expect(report.lines).toEqual([
      "WebGL context: lost in the check's first run (on slide 1, before the deck drew anything in 3D, given back), so the lecture was checked again in a new browser, with no loss",
      ...second.lines,
    ])
    expect(report.problems).toEqual([])
  })

  // what a lecture's own code may do, of each kind a loss can't cause
  const OWN = {
    page: ["pageerror: the script 'wave' failed at a reveal step"],
    requests: ['request: GET https://example.com/x.png'],
    three: ['two copies of three.js'],
    katex: ['KaTeX faces: 0'],
    scenes: ["arm: the scene has the anchor tip, which arm.yaml doesn't name"],
    left: ['Left on the page by the scenes: 1 element: div in body'],
  }
  const FIRST_RUNS = 'In the first run, whose WebGL context was lost: '

  it("keeps what the first run found, of each kind a loss can't cause and the second found none of, and fails for it", async () => {
    const report = await checkAgainIfLost(runs(run({ lost: [ON_SLIDE_2, BACK], found: OWN }), run()).next)
    const carried = Object.values(OWN).flat().map((problem) => FIRST_RUNS + problem)
    expect(report.ok).toBe(false)
    expect(report.contextLost).toBe(1)
    expect(report.problems).toEqual(carried)
    expect(report.lines.slice(-carried.length)).toEqual(carried)
    expect(report.lines.every((line) => !line.startsWith('  '))).toBe(true)
  })

  it("of a kind the second run found too, says the second run's alone, first", async () => {
    const first = run({ lost: [ON_SLIDE_2, BACK], found: { page: OWN.page, left: OWN.left } })
    const second = run({ found: { left: ['Left on the page by the scenes: 2 elements: div in body ×2'] } })
    const report = await checkAgainIfLost(runs(first, second).next)
    // the second run's own first, so the line a run's annotation leads with is the one that comes each time
    expect(report.problems).toEqual(['Left on the page by the scenes: 2 elements: div in body ×2', FIRST_RUNS + OWN.page[0]])
    expect(report.ok).toBe(false)
  })

  it("drops what a loss may have caused in the first run: three's shader errors, the GPU lines, a deck kept from starting", async () => {
    const first = run({
      lost: [{ lost: true, slide: null, drawn: false }],
      found: {
        console: ['console.error: THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false'],
        gpu: ['WebGL objects left behind by the scenes, of every kind: 4 textures, 3 framebuffers'],
        // three's renderer reads the shaders' precision from a lost context, null, and throws
        start: [
          "deck did not start: Cannot read properties of null (reading 'precision')",
          "pageerror: Cannot read properties of null (reading 'precision')",
        ],
      },
    })
    const report = await checkAgainIfLost(runs(first, run()).next)
    expect(report.ok).toBe(true)
    expect(report.contextLost).toBe(1)
    expect(report.problems).toEqual([])
    expect(report.lines[0]).toMatch(/^WebGL context: lost in the check's first run \(as the page loaded, not given back\)/)
  })

  it('lost twice, fails, the loss its first problem, before the errors a loss may cause', async () => {
    const second = run({
      lost: [ON_SLIDE_2, BACK],
      found: { console: ['console.error: THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false'] },
    })
    const made = runs(run({ lost: [START, BACK] }), second, run())
    const report = await checkAgainIfLost(made.next)
    expect(made.made()).toBe(2)
    expect(report.ok).toBe(false)
    expect(report.contextLost).toBe(2)
    expect(report.problems[0]).toMatch(
      /^WebGL context: lost in both runs of the check \(the first on slide 1, before the deck drew anything in 3D, given back; the second on slide 2, given back\), so the GPU lines can't be checked — /,
    )
    expect(report.problems.slice(1)).toEqual(second.problems)
    expect(report.lines[0]).toBe(report.problems[0])
    expect(report.lines.slice(1)).toEqual(second.lines)
  })

  it("lost twice, also fails for what the first run alone found, after the second run's", async () => {
    const second = run({ lost: [ON_SLIDE_2, BACK], found: { left: OWN.left } })
    const report = await checkAgainIfLost(runs(run({ lost: [ON_SLIDE_2, BACK], found: { requests: OWN.requests } }), second).next)
    expect(report.contextLost).toBe(2)
    expect(report.problems.slice(1)).toEqual([...OWN.left, FIRST_RUNS + OWN.requests[0]])
    expect(report.lines.at(-1)).toBe(FIRST_RUNS + OWN.requests[0])
  })

  it('lost twice, the second run with nothing else, has the loss as its one problem', async () => {
    const report = await checkAgainIfLost(runs(run({ lost: [ON_SLIDE_2] }), run({ lost: [ON_SLIDE_2] })).next)
    expect(report.problems).toHaveLength(1)
    expect(report.problems[0]).toMatch(/^WebGL context: lost in both runs of the check \(the first on slide 2, not given back; the second on slide 2, not given back\)/)
  })
})

describe('didNotStart', () => {
  const threw = "Cannot read properties of null (reading 'precision')"
  const report = didNotStart('page.waitForFunction: Timeout 15000ms exceeded.', [threw], [], ['GET https://example.com/x.png'])

  it('leads with what the page threw, and files it with the start, which a loss may have kept from happening', () => {
    expect(report.found).toEqual({
      start: [`deck did not start: ${threw}`, `pageerror: ${threw}`],
      console: [],
      requests: ['request: GET https://example.com/x.png'],
    })
    expect(report.problems).toEqual([`deck did not start: ${threw}`, `pageerror: ${threw}`, 'request: GET https://example.com/x.png'])
    expect(report.lines[0]).toBe('deck did not start: page.waitForFunction: Timeout 15000ms exceeded.')
  })

  it('so a run that lost the context and didn\'t start gives way to a second that did, but for its request', async () => {
    const first = { ...report, lost: [{ lost: true, slide: null, drawn: false }] }
    const again = await checkAgainIfLost(runs(first, run()).next)
    expect(again.problems).toEqual(['In the first run, whose WebGL context was lost: request: GET https://example.com/x.png'])
  })
})

describe('whatGpuHolds after a loss', () => {
  it("checks neither GPU line, and fails neither, though three's counts and the WebGL objects differ", () => {
    const start = { geometries: 3, textures: 2, programs: ['MeshStandardMaterial'], gl: { buffers: 4, textures: 6, framebuffers: 3 } }
    const now = { geometries: 0, textures: 1, programs: [], gl: { buffers: 4, textures: 10, framebuffers: 6 } }
    const why = 'not checked, as the WebGL context was lost in this run (the first line says when)'
    expect(whatGpuHolds(2, start, now, 1, { built: ['clock'], started: [] }, 1)).toEqual({
      lines: [`GPU memory on slide 3 (no scene): ${why}`, `WebGL objects left behind by the scenes: ${why}`],
      problems: [],
    })
    // with no loss, the same counts fail
    expect(whatGpuHolds(2, start, now, 1, { built: ['clock'], started: [] }, 0).problems.length).toBeGreaterThan(0)
  })
})
