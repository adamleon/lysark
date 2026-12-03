import { describe, expect, it } from 'vitest'
import { compileLecture, compileSlides } from './compile-slides'

const deck = `---
id: one
scene: arm
layout: center
joints:
  joint1: 0.5
  joint2: 1.0
camera:
  lookAt: [0, 0.45, 0]
  offset: [1.9, 0.75, 1.9]
---
# Title

Intro line with $\\omega_n$ inline math.
<!-- pause -->
- revealed later

---
id: two
scene: arm
joints:
  joint2: -0.4
camera:
  distance: 0.6
widgets:
  - type: slider
    bind: joint3
    pid: { kd: 0.6 }
---
Body two

$$\\tau = K_p e$$
`

describe('compileSlides', () => {
  it('resolves cumulative effective targets per slide (spec §4.3)', () => {
    const [one, two] = compileSlides(deck)
    expect(one.effective.joints).toEqual({ joint1: 0.5, joint2: 1.0 })
    // slide two inherits joint1, overrides joint2
    expect(two.effective.joints).toEqual({ joint1: 0.5, joint2: -0.4 })
  })

  it('camera merges per key; a declared distance replaces an inherited offset', () => {
    const [one, two] = compileSlides(deck)
    expect(one.effective.camera?.offset).toEqual([1.9, 0.75, 1.9])
    expect(two.effective.camera?.lookAt).toEqual([0, 0.45, 0]) // inherited
    expect(two.effective.camera?.distance).toBe(0.6)
    expect(two.effective.camera?.offset).toBeUndefined()
  })

  it('splits fragments on <!-- pause --> and renders markdown + KaTeX', () => {
    const [one, two] = compileSlides(deck)
    expect(one.fragments).toHaveLength(2)
    expect(one.fragments[0]).toContain('<h1>')
    expect(one.fragments[0]).toContain('katex') // inline math pre-rendered
    expect(one.fragments[1]).toContain('<li>revealed later</li>')
    expect(two.fragments[0]).toContain('katex-display') // $$…$$ display mode
  })

  it('carries widgets and layout through', () => {
    const [one, two] = compileSlides(deck)
    expect(one.layout).toBe('center')
    expect(two.layout).toBe('panel')
    expect(two.widgets).toEqual([{ type: 'slider', bind: 'joint3', pid: { kd: 0.6 } }])
  })

  it('rejects duplicate ids and unknown widget types', () => {
    expect(() => compileSlides('---\nid: a\n---\nx\n---\nid: a\n---\ny')).toThrow(
      /slides\.md, line 6: slides 1 and 2 both have id: a\. Every slide needs its own id: give this one another, for example id: a-2\./,
    )
    // an id the same as the one a slide without an id gets
    expect(() => compileSlides('---\nid: slide-2\n---\nx\n---\nscene: arm\n---\ny')).toThrow(
      /line 2: slides 1 and 2 both have the id 'slide-2' \(a slide without an id: of its own is called slide-<its number>\)/,
    )
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: dial\n    bind: j1\n---\nx'),
    ).toThrow(/unknown widget type/)
  })
})

describe('compileSlides — code fences (review findings)', () => {
  it("'---' inside a fenced code block does not fabricate slides", () => {
    const src = '---\nid: a\nscene: arm\n---\nA launch file:\n\n```yaml\n---\nkey: value\n---\n```\ndone'
    const slides = compileSlides(src)
    expect(slides).toHaveLength(1)
    expect(slides[0].fragments[0]).toContain('key: value')
  })

  it('<!-- pause --> inside a fence does not split the fragment', () => {
    const src = '---\nscene: arm\n---\n```\nline\n<!-- pause -->\nmore\n```'
    const slides = compileSlides(src)
    expect(slides[0].fragments).toHaveLength(1)
    expect(slides[0].fragments[0]).toContain('pause')
  })

  it('$ inside code spans and fences is never treated as math', () => {
    const src = '---\nscene: arm\n---\nRun `export A=$FOO B=$BAR` then:\n\n```bash\necho $ROS_DOMAIN_ID $ROS_MASTER_URI\n```'
    const [slide] = compileSlides(src)
    expect(slide.fragments[0]).toContain('$FOO B=$BAR')
    expect(slide.fragments[0]).toContain('$ROS_DOMAIN_ID $ROS_MASTER_URI')
    expect(slide.fragments[0]).not.toContain('katex')
  })

  it('tolerates trailing whitespace on frontmatter fences', () => {
    const src = '--- \nid: a\nscene: arm\n---  \nbody'
    expect(compileSlides(src)).toHaveLength(1)
  })
})

describe('compileSlides — scene runs (spec §3/§4.3)', () => {
  it('resets effective targets at scene boundaries — no leak across scenes', () => {
    const src = [
      '---\nscene: arm\njoints: { joint1: 0.9 }\ncamera: { lookAt: [0, 0.4, 0], offset: [1, 1, 1] }\n---\na',
      '---\nscene: gripper\n---\nb',
    ].join('\n')
    const [, gripper] = compileSlides(src)
    expect(gripper.effective.joints).toEqual({})
    expect(gripper.effective.camera).toBeUndefined()
  })

  it('errors when a different scene interleaves two runs of a scene id', () => {
    const src = '---\nscene: arm\n---\na\n---\nscene: gripper\n---\nb\n---\nscene: arm\n---\nc'
    expect(() => compileSlides(src)).toThrow(
      /slides\.md, line 10: slide 3 uses the scene 'arm', which last ran at slide 1, but slide 2 moved on to the scene 'gripper' since\. A scene can come back after slides without a scene, but not after another scene\. Move this slide up among the other 'arm' slides \(before slide 2\), or give it another scene\./,
    )
  })

  it('allows a scene to resume after a scene-less gap (suspend/restore, §4.1)', () => {
    // arm → scene-less → arm: the runtime suspends the arm and restores it; the
    // pptx-style theory interlude between robot slides relies on exactly this
    const src = '---\nscene: arm\n---\na\n---\nlayout: center\n---\ntheory\n---\nscene: arm\n---\nc'
    const slides = compileSlides(src)
    expect(slides.map((s) => s.scene)).toEqual(['arm', undefined, 'arm'])
  })

  it('still seals a scene once a different scene runs, even across a scene-less gap', () => {
    // arm → gripper → scene-less → arm: arm was sealed by gripper, so it can't return
    const src =
      '---\nscene: arm\n---\na\n---\nscene: gripper\n---\nb\n---\nlayout: center\n---\nt\n---\nscene: arm\n---\nd'
    expect(() => compileSlides(src)).toThrow(/slide 4 uses the scene 'arm', which last ran at slide 1, but slide 2 moved on/)
  })

  it('scene-less slides may not declare joints, camera, or widgets', () => {
    expect(() => compileSlides('---\njoints: { j1: 0.5 }\n---\nx')).toThrow(/scene-less/)
    const ok = compileSlides('---\nlayout: center\n---\nJust text')
    expect(ok[0].effective).toEqual({})
  })
})

describe('compileSlides — schema validation (review findings)', () => {
  it('deep-merges spring so a partial override keeps the inherited sibling', () => {
    const src = [
      '---\nscene: arm\ncamera: { lookAt: [0, 0, 0], offset: [1, 1, 1], spring: { omega: 5, zeta: 1 } }\n---\na',
      '---\nscene: arm\ncamera: { spring: { zeta: 0.5 } }\n---\nb',
    ].join('\n')
    const [, b] = compileSlides(src)
    expect(b.effective.camera?.spring).toEqual({ omega: 5, zeta: 0.5 })
  })

  it('rejects offset+distance on one slide, non-finite joints, malformed vectors', () => {
    expect(() =>
      compileSlides('---\nscene: arm\ncamera: { offset: [1, 1, 1], distance: 0.5 }\n---\nx'),
    ).toThrow(/alternative framings/)
    expect(() => compileSlides('---\nscene: arm\njoints: { j1: .nan }\n---\nx')).toThrow(/finite/)
    expect(() => compileSlides('---\nscene: arm\njoints: 3\n---\nx')).toThrow(/mapping/)
    expect(() =>
      compileSlides('---\nscene: arm\ncamera: { offset: [1, 1] }\n---\nx'),
    ).toThrow(/\[x, y, z\]/)
    expect(() => compileSlides('---\nid: 3\n---\nx')).toThrow(/'id' must be a string/)
  })
})

describe('compileSlides — plot widgets (M5)', () => {
  it('parses a plot, defaults the window, and passes range through', () => {
    const src =
      '---\nscene: arm\nwidgets:\n  - type: plot\n    bind: joint2.error\n    range: [-1, 1]\n---\nx'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toEqual({
      type: 'plot',
      bind: 'joint2.error',
      range: [-1, 1],
      window: 6,
    })
  })

  it('accepts an explicit window and a bare-channel bind', () => {
    const src = '---\nscene: pendulum\nwidgets:\n  - type: plot\n    bind: swing\n    window: 8\n---\nx'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toMatchObject({ type: 'plot', bind: 'swing', window: 8 })
  })

  it('rejects an unknown plot bind field and a non-positive window', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: joint2.velocity\n---\nx'),
    ).toThrow(/bind field '\.velocity'/)
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: j1\n    window: 0\n---\nx'),
    ).toThrow(/window must be a positive/)
  })

  it("says what is wrong with a plot in the words its check written as code used (docs/widgets.md), and wants its label as text", () => {
    const plot = (lines: string) => () => compileSlides(`---\nscene: arm\nwidgets:\n  - type: plot\n${lines}---\nx`)
    expect(plot('')).toThrow("slides: widget on slide 1 is missing 'bind'")
    expect(plot('    bind: ""\n')).toThrow("slides: widget on slide 1 is missing 'bind'")
    expect(plot('    bind: j1\n    pid: {}\n')).toThrow("slides: slide 1 plot widget has unknown key 'pid'")
    expect(plot('    bind: joint2.velocity\n')).toThrow("slides: slide 1 plot bind field '.velocity' must be one of measured, setpoint, error")
    expect(plot('    bind: j1\n    range: [0]\n')).toThrow('slides: slide 1 plot range must be [min, max]')
    expect(plot('    bind: j1\n    window: 0\n')).toThrow('slides: slide 1 plot window must be a positive number of seconds')
    // new with the description (step 14.7): the old check let a number or an empty label through
    expect(plot('    bind: j1\n    label: 2024\n')).toThrow('slides: slide 1 plot label must be text')
    expect(plot('    bind: j1\n    label:\n')).toThrow('slides: slide 1 plot label must be text')
  })

  it('rejects unknown keys on slider and plot widgets', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: slider\n    bind: j1\n    color: red\n---\nx'),
    ).toThrow(/slider widget has unknown key 'color'/)
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: j1\n    pid: {}\n---\nx'),
    ).toThrow(/plot widget has unknown key 'pid'/)
  })
})

describe('compileSlides — anchored overlays (M5, spec §4.2)', () => {
  it('parses anchored elements, renders inline math, defaults the offset', () => {
    const src =
      '---\nscene: arm\nanchored:\n  - anchor: end_effector\n    content: "$x_e$"\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.anchored).toHaveLength(1)
    const a = slide.anchored[0]
    expect(a.anchor).toBe('end_effector')
    expect(a.offset).toEqual([0, 0])
    expect(a.kind).toBe('label')
    if (a.kind !== 'label') throw new Error('expected a label')
    expect(a.html).toContain('katex')
    // inline render: no wrapping <p>
    expect(a.html).not.toContain('<p>')
  })

  it('carries an explicit pixel offset', () => {
    const src =
      '---\nscene: arm\nanchored:\n  - anchor: base\n    offset: [24, -12]\n    content: "label"\n---\nx'
    const [slide] = compileSlides(src)
    expect(slide.anchored[0].offset).toEqual([24, -12])
  })

  it('rejects a missing anchor name, neither content nor vector, and bad offset', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nanchored:\n  - content: "x"\n---\nx'),
    ).toThrow(/needs an 'anchor'/)
    expect(() =>
      compileSlides('---\nscene: arm\nanchored:\n  - anchor: base\n---\nx'),
    ).toThrow(/exactly one of 'content' or 'vector'/)
    expect(() =>
      compileSlides('---\nscene: arm\nanchored:\n  - anchor: base\n    offset: [1]\n    content: "x"\n---\nx'),
    ).toThrow(/offset must be \[dx, dy\]/)
  })

  it('rejects declaring both content and vector on one element', () => {
    expect(() =>
      compileSlides(
        '---\nscene: arm\nanchored:\n  - anchor: base\n    content: "x"\n    vector: { joints: [j1] }\n---\nx',
      ),
    ).toThrow(/exactly one of 'content' or 'vector'/)
  })

  it('compiles a live configuration vector: symbol, channels, digits', () => {
    const src =
      '---\nscene: arm\nanchored:\n  - anchor: end_effector\n    vector:\n      symbol: q\n      joints: [joint1, joint2, joint3]\n      digits: 3\n---\nBody'
    const [slide] = compileSlides(src)
    const a = slide.anchored[0]
    expect(a.kind).toBe('vector')
    if (a.kind !== 'vector') throw new Error('expected a vector')
    expect(a.channels).toEqual(['joint1', 'joint2', 'joint3'])
    expect(a.digits).toBe(3)
    expect(a.symbolHtml).toContain('katex')
  })

  it('defaults the vector symbol to q and digits to 2', () => {
    const src =
      '---\nscene: arm\nanchored:\n  - anchor: end_effector\n    vector: { joints: [joint1] }\n---\nBody'
    const [slide] = compileSlides(src)
    const a = slide.anchored[0]
    if (a.kind !== 'vector') throw new Error('expected a vector')
    expect(a.digits).toBe(2)
    expect(a.channels).toEqual(['joint1'])
  })

  it('rejects a vector with an empty joints list or bad digits', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nanchored:\n  - anchor: base\n    vector: { joints: [] }\n---\nx'),
    ).toThrow(/non-empty 'joints' list/)
    expect(() =>
      compileSlides('---\nscene: arm\nanchored:\n  - anchor: base\n    vector: { joints: [j1], digits: -1 }\n---\nx'),
    ).toThrow(/digits must be a non-negative integer/)
  })

  it('defaults anchored to an empty list when absent', () => {
    const [slide] = compileSlides('---\nscene: arm\n---\nx')
    expect(slide.anchored).toEqual([])
  })
})

describe('compileSlides — idle animation (M5, spec §11)', () => {
  it('parses idle channels and defaults the phase', () => {
    const src =
      '---\nscene: arm\nidle:\n  joint1: { amp: 0.3, freq: 0.5 }\n  joint2: { amp: 0.1, freq: 0.2, phase: 1.5, center: 0.6 }\n---\nx'
    const [slide] = compileSlides(src)
    expect(slide.idle).toEqual({
      joint1: { amp: 0.3, freq: 0.5, phase: 0 },
      joint2: { amp: 0.1, freq: 0.2, phase: 1.5, center: 0.6 },
    })
  })

  it('omits idle when absent', () => {
    const [slide] = compileSlides('---\nscene: arm\n---\nx')
    expect(slide.idle).toBeUndefined()
  })

  it('rejects negative amplitude, non-positive frequency, and unknown keys', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nidle:\n  j1: { amp: -1, freq: 0.5 }\n---\nx'),
    ).toThrow(/amp must be a non-negative/)
    expect(() =>
      compileSlides('---\nscene: arm\nidle:\n  j1: { amp: 0.3, freq: 0 }\n---\nx'),
    ).toThrow(/freq must be a positive/)
    expect(() =>
      compileSlides('---\nscene: arm\nidle:\n  j1: { amp: 0.3, freq: 0.5, speed: 2 }\n---\nx'),
    ).toThrow(/unknown key 'speed'/)
  })
})

describe('compileSlides — slide titles (M7 overview)', () => {
  it('takes the first heading as the title, and falls back to the id when there is none', () => {
    const [one, two] = compileSlides(deck)
    expect(one.title).toBe('Title') // from '# Title'
    expect(two.title).toBe('two') // body two has no heading → falls back to id
  })

  it('strips emphasis, code and $ from the heading text', () => {
    const [s] = compileSlides('---\nscene: arm\n---\n## The **camera** is a `spring` with $\\zeta$')
    expect(s.title).toBe('The camera is a spring with \\zeta')
  })

  it('ignores headings inside code fences and falls back to the id', () => {
    const [s] = compileSlides('---\nid: no-heading\nscene: arm\n---\n```\n# not a title\n```\njust text')
    expect(s.title).toBe('no-heading')
  })
})

describe('compileSlides — scene-less guard covers M5 keys', () => {
  it('rejects anchored, idle, and plot widgets on a scene-less slide', () => {
    expect(() =>
      compileSlides('---\nanchored:\n  - anchor: x\n    content: "y"\n---\nz'),
    ).toThrow(/scene-less/)
    expect(() => compileSlides('---\nidle:\n  j1: { amp: 0.3, freq: 0.5 }\n---\nz')).toThrow(/scene-less/)
    expect(() =>
      compileSlides('---\nwidgets:\n  - type: plot\n    bind: j1\n---\nz'),
    ).toThrow(/scene-less/)
    expect(() =>
      compileSlides('---\ntrajectory:\n  bind: j1\n  from: 0\n  to: 1\n  duration: 1\n  profile: cubic\n---\nz'),
    ).toThrow(/scene-less/)
  })
})

describe('compileSlides — trajectory playback + curve widget', () => {
  it('compiles an auto trajectory over multiple joints, defaulting control and dwell', () => {
    const src =
      '---\nscene: arm\ntrajectory:\n  profile: cubic\n  duration: 1.2\n  from: { joint1: -0.9, joint2: 0.1 }\n  to: { joint1: 0.9, joint2: 0.3 }\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.trajectory).toEqual({
      from: { joint1: -0.9, joint2: 0.1 },
      to: { joint1: 0.9, joint2: 0.3 },
      control: 'auto',
      space: 'joint',
      trace: [],
      profile: 'cubic',
      duration: 1.2,
      dwell: 0.5,
    })
  })

  it('compiles a task-space (Lin) trajectory with trace paths', () => {
    const src =
      '---\nscene: arm\ntrajectory:\n  control: slider\n  space: task\n  trace: [joint, task]\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.trajectory?.space).toBe('task')
    expect(slide.trajectory?.trace).toEqual(['joint', 'task'])
  })

  it('rejects a bad space or trace entry', () => {
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  space: cartesian\n  profile: cubic\n  duration: 1\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/space must be/)
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  trace: [joint, elbow]\n  profile: cubic\n  duration: 1\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/trace must be/)
  })

  it('compiles a slider trajectory without a profile or duration', () => {
    const src =
      '---\nscene: arm\ntrajectory:\n  control: slider\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.trajectory?.control).toBe('slider')
    expect(slide.trajectory?.from).toEqual({ joint1: 0 })
  })

  it('rejects auto trajectory missing profile, mismatched poses, and bad control', () => {
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/needs a 'profile'/)
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  control: slider\n  from: { joint1: 0, joint2: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/in 'from' but not 'to'/)
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  control: manual\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/control must be/)
  })

  it('rejects trajectory ends whose other end has a name only through Object.prototype', () => {
    // 'constructor' in { joint1: 1 } is true, so these passed and the deck read Object as a joint value
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  control: slider\n  from: { joint1: 0, constructor: 0 }\n  to: { joint1: 1, valueOf: 1 }\n---\nx'),
    ).toThrow("slides: slide 1 trajectory joint 'constructor' is in 'from' but not 'to'")
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  control: slider\n  from: { joint1: 0 }\n  to: { joint1: 1, toString: 1 }\n---\nx'),
    ).toThrow("slides: slide 1 trajectory joint 'toString' is in 'to' but not 'from'")
  })

  it('compiles a path widget with no bind', () => {
    const src = '---\nscene: arm\nwidgets:\n  - type: path\n    label: s\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toEqual({ type: 'path', label: 's' })
  })

  it('compiles a compare profile for the two-robot slide', () => {
    const src =
      '---\nscene: agilus-duo\ntrajectory:\n  profile: cubic\n  compare: quintic\n  duration: 1.4\n  from: { joint_1: 0 }\n  to: { joint_1: 1 }\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.trajectory?.profile).toBe('cubic')
    expect(slide.trajectory?.compare).toBe('quintic')
  })

  it('rejects an unknown compare profile', () => {
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  profile: cubic\n  compare: sine\n  duration: 1\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/compare must be one of/)
  })

  it('compiles a toggle widget with two labels', () => {
    const src = '---\nscene: arm\nwidgets:\n  - type: toggle\n    labels: [a, b]\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toEqual({ type: 'toggle', labels: ['a', 'b'] })
  })

  it('rejects a toggle without exactly two labels', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: toggle\n    labels: [only]\n---\nx'),
    ).toThrow(/exactly two names/)
  })

  it('compiles a time-controlled trajectory (transport-driven)', () => {
    const src =
      '---\nscene: agilus-duo\ntrajectory:\n  control: time\n  profile: cubic\n  compare: quintic\n  duration: 1.4\n  from: { joint_1: 0 }\n  to: { joint_1: 1 }\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.trajectory?.control).toBe('time')
    expect(slide.trajectory?.compare).toBe('quintic')
  })

  it('rejects a time trajectory missing profile/duration', () => {
    expect(() =>
      compileSlides('---\nscene: arm\ntrajectory:\n  control: time\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx'),
    ).toThrow(/time trajectory needs a 'profile'/)
  })

  it('compiles a transport widget', () => {
    const [slide] = compileSlides('---\nscene: arm\nwidgets:\n  - type: transport\n    label: Tid\n---\nBody')
    expect(slide.widgets[0]).toEqual({ type: 'transport', label: 'Tid' })
  })

  it('compiles a compare widget, defaulting quantities to s, v, a', () => {
    const src =
      '---\nscene: arm\nwidgets:\n  - type: compare\n    profiles: [cubic, quintic]\n    labels: [a, b]\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toMatchObject({
      type: 'compare',
      profiles: ['cubic', 'quintic'],
      labels: ['a', 'b'],
      quantities: ['s', 'v', 'a'],
    })
  })

  it('rejects a compare widget with a bad profile', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: compare\n    profiles: [cubic, sine]\n    labels: [a, b]\n---\nx'),
    ).toThrow(/compare 'profiles' must be two of/)
  })

  it('compiles a curve widget with no bind, defaulting show to s, v, a', () => {
    const src = '---\nscene: arm\nwidgets:\n  - type: curve\n    profile: quintic\n---\nBody'
    const [slide] = compileSlides(src)
    expect(slide.widgets[0]).toMatchObject({ type: 'curve', profile: 'quintic', show: ['s', 'v', 'a'] })
  })

  it('rejects a curve widget with a bad profile or bad show entry', () => {
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: curve\n    profile: nope\n---\nx'),
    ).toThrow(/curve profile must be one of/)
    expect(() =>
      compileSlides('---\nscene: arm\nwidgets:\n  - type: curve\n    profile: cubic\n    show: [s, jerk]\n---\nx'),
    ).toThrow(/curve 'show'/)
  })

  it("wants each of robotics' six widgets' label as text, as a plot's (2026-12-03)", () => {
    const rest: Record<string, string> = {
      path: '',
      toggle: '    labels: [a, b]\n',
      transport: '',
      jointgraph: '',
      compare: '    profiles: [cubic, quintic]\n    labels: [a, b]\n',
      curve: '    profile: cubic\n',
    }
    for (const [type, lines] of Object.entries(rest)) {
      const widget = (label: string) => () => compileSlides(`---\nscene: arm\nwidgets:\n  - type: ${type}\n${lines}${label}---\nx`)
      // a list or a mapping showed "[object Object]"; a number and an empty label: are refused too, as on a plot
      expect(widget('    label: { a: 1 }\n')).toThrow(`slides: slide 1 ${type} label must be text`)
      expect(widget('    label: [a, b]\n')).toThrow(`slides: slide 1 ${type} label must be text`)
      expect(widget('    label: 2024\n')).toThrow(`slides: slide 1 ${type} label must be text`)
      expect(widget('    label:\n')).toThrow(`slides: slide 1 ${type} label must be text`)
      expect(widget('    label: "2024"\n')().map((slide) => slide.widgets[0])).toEqual([expect.objectContaining({ type, label: '2024' })])
      expect(widget('')()[0].widgets[0]).not.toHaveProperty('label')
    }
  })
})

describe('compileSlides — channel names (docs/scene-catalogue.md)', () => {
  const ARM = 'joint1, joint2, joint3'
  /** the error compileSlides gives for this lecture text, or 'no error' */
  const problem = (src: string, files: Record<string, string> = {}) => {
    try {
      compileLecture(src, files)
    } catch (err) {
      return (err as Error).message
    }
    return 'no error'
  }

  it("refuses a joint the slide's scene hasn't, at its line, with the closest name and the scene's channels", () => {
    expect(problem('---\nscene: arm\njoints:\n  joint1: 0.2\n  jiont2: 0.1\n---\nx')).toBe(
      `slides.md, line 5: slide 1's joints: names the channel 'jiont2', which the scene 'arm' doesn't have. Did you mean 'joint2'? Its channels are: ${ARM}.`,
    )
    // a scene file names itself and the scene it is built on
    expect(problem('---\nscene: celle\njoints:\n  joint7: 0\n---\nx', { 'scenes/celle.yaml': 'base: arm\n' })).toMatch(
      /^slides\.md, line 4: slide 1's joints: names the channel 'joint7', which the scene 'celle' \(scenes\/celle\.yaml, built on 'arm'\) doesn't have\./,
    )
  })

  it("refuses a name every JavaScript object has, which the slide's joints would have dropped without a word", () => {
    expect(problem('---\nscene: arm\njoints:\n  __proto__: 0.5\n---\nx')).toMatch(/^slides\.md, line 4: slide 1's joints: names the channel '__proto__'/)
    expect(problem('---\nscene: arm\nidle:\n  __proto__: { amp: 0.3, freq: 0.5 }\n---\nx')).toMatch(/^slides\.md, line 4: slide 1's idle: names the channel '__proto__'/)
    expect(problem('---\nscene: arm\njoints:\n  constructor: 0.5\n---\nx')).toMatch(/names the channel 'constructor'/)
  })

  it("refuses idle's, a slider's, a plot's and an anchored vector's channels the scene hasn't, each at its own line", () => {
    expect(problem('---\nscene: arm\nidle:\n  joint1: { amp: 0.3, freq: 0.5 }\n  joint9: { amp: 0.3, freq: 0.5 }\n---\nx')).toMatch(
      /^slides\.md, line 5: slide 1's idle: names the channel 'joint9', which the scene 'arm' doesn't have/,
    )
    expect(problem('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: joint1\n  - type: slider\n    range: [0, 1]\n    bind: swing\n---\nx')).toMatch(
      /^slides\.md, line 8: slide 1's slider widget's bind: names the channel 'swing', which the scene 'arm' doesn't have/,
    )
    // a plot's field isn't part of the name; the name before it is checked
    expect(problem('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: joint2.setpoint\n---\nx')).toBe('no error')
    expect(problem('---\nscene: arm\nwidgets:\n  - type: plot\n    bind: joint4.error\n---\nx')).toMatch(
      /^slides\.md, line 5: slide 1's plot widget's bind: names the channel 'joint4', which the scene 'arm' doesn't have/,
    )
    expect(problem('---\nscene: arm\nanchored:\n  - anchor: base\n    vector: { symbol: q, joints: [joint1, joint5] }\n---\nx')).toMatch(
      /^slides\.md, line 5: slide 1's anchored: vector's joints: names the channel 'joint5', which the scene 'arm' doesn't have/,
    )
    // written as blocks, each name is on a line of its own, and the error is there
    expect(problem('---\nscene: arm\nanchored:\n  - anchor: base\n    vector:\n      symbol: q\n      joints:\n        - joint1\n        - joint5\n---\nx')).toMatch(
      /^slides\.md, line 9: slide 1's anchored: vector's joints: names the channel 'joint5'/,
    )
    expect(problem('---\nscene: arm\nanchored:\n  - anchor: base\n    vector:\n      symbol: q\n      joints: [joint1, joint5]\n---\nx')).toMatch(
      /^slides\.md, line 7: slide 1's anchored: vector's joints: names the channel 'joint5'/,
    )
    // a key written with a dot in it keeps its own line, though a deeper key's path spells the same
    expect(problem("---\nscene: arm\n'anchored.0': 1\nanchored:\n  - anchor: base\n    content: hi\n---\nx")).toMatch(
      /^slides\.md, line 3: slide 1 has the key 'anchored\.0'/,
    )
    expect(problem("---\nscene: arm\nidle:\n  'joint1.amp': { amp: 1, freq: 1 }\n  joint1:\n    amp: 1\n    freq: 1\n---\nx")).toMatch(
      /^slides\.md, line 4: slide 1's idle: names the channel 'joint1\.amp'/,
    )
  })

  it("refuses a trajectory's joint the scene hasn't, and a comparison on a scene without a second robot", () => {
    expect(problem('---\nscene: arm\ntrajectory:\n  control: slider\n  from: { joint1: 0, joint_2: 0 }\n  to: { joint1: 1, joint_2: 1 }\n---\nx')).toMatch(
      /^slides\.md, line 5: slide 1's trajectory: names the channel 'joint_2', which the scene 'arm' doesn't have\. Did you mean 'joint2'\?/,
    )
    expect(problem('---\nscene: arm\ntrajectory:\n  profile: cubic\n  compare: quintic\n  duration: 1\n  from: { joint1: 0 }\n  to: { joint1: 1 }\n---\nx')).toBe(
      "slides.md, line 5: slide 1's trajectory compares two robots, but its scene has no second robot: no channel 'ghost_joint1' " +
        "to move as the other robot's joint1. The scene agilus-duo has two robots.",
    )
    // written as a block, the misspelled joint is on a line of its own, and the error is there
    expect(problem('---\nscene: arm\ntrajectory:\n  control: slider\n  from:\n    joint1: 0\n    jiont2: 0\n  to:\n    joint1: 1\n    jiont2: 1\n---\nx')).toMatch(
      /^slides\.md, line 7: slide 1's trajectory: names the channel 'jiont2'/,
    )
    // on agilus-duo, a comparison's ends name the first robot's joints: compare: moves the other's
    const duo = (ends: string) => `---\nscene: agilus-duo\ntrajectory:\n  profile: cubic\n  compare: quintic\n  duration: 1\n${ends}---\nx`
    expect(problem(duo('  from: { joint_1: 0 }\n  to: { joint_1: 1 }\n'))).toBe('no error')
    expect(problem(duo('  from:\n    joint_1: 0\n    ghost_joint_1: 0\n  to:\n    joint_1: 1\n    ghost_joint_1: 1\n'))).toBe(
      "slides.md, line 9: slide 1's trajectory compares two robots, so its from: and to: name the first robot's joints. " +
        "'ghost_joint_1' is the other robot's, which compare: moves itself, as the twin of 'joint_1'.",
    )
    // without a comparison, a trajectory may move the other robot's joints
    expect(problem('---\nscene: agilus-duo\ntrajectory:\n  control: slider\n  from: { ghost_joint_1: 0 }\n  to: { ghost_joint_1: 1 }\n---\nx')).toBe('no error')
  })

  it("takes the scene's other channels, as agilus-duo's ghost joints, and leaves a scene without a description to its own error", () => {
    expect(problem('---\nscene: agilus-duo\njoints:\n  joint_1: 0.2\n  ghost_joint_1: -0.2\nidle:\n  ghost_joint_2: { amp: 0.1, freq: 0.2 }\n---\nx')).toBe('no error')
    expect(problem('---\nscene: agilus\njoints:\n  ghost_joint_1: 0\n---\nx')).toMatch(/names the channel 'ghost_joint_1', which the scene 'agilus' doesn't have/)
    expect(problem('---\nscene: nowhere\njoints:\n  anything: 0\n---\nx')).not.toMatch(/channel/)
    // nor is a comparison's ghost joint on it the other robot's: the build says the scene is unknown
    expect(problem('---\nscene: agilus-dou\ntrajectory:\n  profile: cubic\n  compare: quintic\n  duration: 1\n  from: { ghost_joint_1: 0 }\n  to: { ghost_joint_1: 1 }\n---\nx')).toBe('no error')
  })
})

describe('compileLecture — models (scene-files-proposal.md step 8)', () => {
  const files = {
    'scenes/celle.yaml': 'base: agilus\nobjects:\n  part: { model: models/part.stl, unit: mm }\n  table: { box: [1, 1, 1] }\n',
    'scenes/arm.yaml': 'base: arm\nobjects:\n  tray: { model: ../../assets/tray.glb }\n  cup: { model: ../../assets/tray.glb, parent: tray }\n',
  }
  const slide = (scene?: string) => `---\n${scene ? `scene: ${scene}` : 'layout: center'}\n---\n# x\n`

  it('reports the models of the scenes the slides run, and only those', () => {
    const part = { src: 'models/part.stl', format: 'stl', unit: 'mm', look: 'default', limits: 'on', object: 'part', file: 'scenes/celle.yaml', line: 3 }
    expect(compileLecture(slide('celle'), files).models).toEqual([part])
    // a slide that names the engine scene runs the same scene, with the file's objects
    expect(compileLecture(slide('agilus'), files).models).toEqual([part])
    // with limits: off in its scene file, which every model of the file carries (decision 11)
    const off = { ...files, 'scenes/celle.yaml': `limits: off\n${files['scenes/celle.yaml']}` }
    expect(compileLecture(slide('celle'), off).models).toEqual([{ ...part, limits: 'off', line: 4 }])
    // one for each object, even when two show the same file
    expect(compileLecture(slide('arm') + slide('celle'), files).models.map((m) => `${m.file}:${m.object}`)).toEqual([
      'scenes/arm.yaml:tray',
      'scenes/arm.yaml:cup',
      'scenes/celle.yaml:part',
    ])
  })

  it('does not report a model in a scene no slide runs', () => {
    expect(compileLecture(slide('arm'), files).models.map((m) => m.object)).toEqual(['tray', 'cup'])
    expect(compileLecture(slide('pendulum'), files).models).toEqual([])
    expect(compileLecture(slide(), files).models).toEqual([])
    // the objects themselves are still all there: the build picks the scenes it runs (vite-plugin-lecture.ts)
    expect(Object.keys(compileLecture(slide(), files).objects).sort()).toEqual(['agilus', 'arm'])
  })
})
