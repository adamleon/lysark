import { describe, expect, it } from 'vitest'
import { readSceneDescription, readSceneDescriptions } from './scene-descriptions'

const ARM = 'joints:\n  joint1: { min: -1, max: 1 }\n  joint2: { min: -2, max: 0.5 }\nanchors: [base, tool]\n'

function problem(text: string, path = 'scenes/arm.yaml'): string {
  try {
    readSceneDescription(path, text)
  } catch (err) {
    return (err as Error).message
  }
  return 'no problem'
}

describe('readSceneDescription', () => {
  it('reads the joints in order, the anchors, and the parents (all anchors unless it says)', () => {
    expect(readSceneDescription('src/scenes/arm.yaml', ARM)).toEqual({
      name: 'arm',
      path: 'src/scenes/arm.yaml',
      joints: [
        { name: 'joint1', min: -1, max: 1 },
        { name: 'joint2', min: -2, max: 0.5 },
      ],
      channels: [],
      anchors: ['base', 'tool'],
      parents: ['base', 'tool'],
    })
    expect(readSceneDescription('a/two.yaml', `${ARM}parents: []\n`).parents).toEqual([])
    expect(readSceneDescription('a/still.yml', 'anchors: [pivot]\n')).toMatchObject({ name: 'still', joints: [], parents: ['pivot'] })
    expect(readSceneDescription('a/empty.yaml', 'joints:\nanchors:\n')).toMatchObject({ joints: [], anchors: [], parents: [] })
  })

  it("reads the scene's other channels, which a slide can name besides its joints", () => {
    expect(readSceneDescription('a/duo.yaml', `${ARM}channels: [ghost_joint1, ghost_joint2]\n`).channels).toEqual(['ghost_joint1', 'ghost_joint2'])
    expect(readSceneDescription('a/duo.yaml', `${ARM}channels:\n`).channels).toEqual([])
    expect(problem(`${ARM}channels: ghost\n`)).toBe("scenes/arm.yaml, line 5: 'channels' is a list of names: channels: [ghost_joint_1, ghost_joint_2]")
    expect(problem(`${ARM}channels: [ghost-1]\n`)).toBe("scenes/arm.yaml, line 5: a channel's name is a word of letters, digits and _ (got 'ghost-1')")
    expect(problem(`${ARM}channels: [joint2]\n`)).toBe("scenes/arm.yaml, line 5: 'joint2' is one of the joints already: 'channels' are the scene's other channels")
    expect(problem(`${ARM}channels: [a, b, a]\n`)).toBe("scenes/arm.yaml, line 5: the channel 'a' is named twice")
  })

  it('names the file, the line and what to do', () => {
    expect(problem(ARM, 'scenes/Arm.yaml')).toMatch(/^scenes\/Arm\.yaml: a scene's name, its file's name, is lower-case/)
    expect(problem('- joints\n')).toBe("scenes/arm.yaml, line 1: a scene's description is a YAML mapping with 'joints' and 'anchors'")
    expect(problem('joints: {}\nanchor: [a]\n')).toBe(
      "scenes/arm.yaml, line 2: 'anchor' isn't part of a scene's description. Did you mean 'anchors'? They are: joints, channels, anchors, parents",
    )
    expect(problem('joints: [a, b]\n')).toMatch(/^scenes\/arm\.yaml, line 1: 'joints' is the scene's joints by name/)
    expect(problem('joints:\n  j1: 3\n')).toMatch(/^scenes\/arm\.yaml, line 2: the joint 'j1' needs its limits/)
    expect(problem('joints:\n  j1: { min: -1 }\n')).toBe("scenes/arm.yaml, line 2: the joint 'j1' needs both min and max")
    expect(problem('joints:\n  j1: { min: -1, mx: 1 }\n')).toBe("scenes/arm.yaml, line 2: a joint's limits are min and max (got 'mx')")
    expect(problem('joints:\n  j1: { min: -1, max: one }\n')).toBe("scenes/arm.yaml, line 2: the joint 'j1''s max is a number (got 'one')")
    expect(problem('joints:\n  j1: { min: 1, max: -1 }\n')).toBe("scenes/arm.yaml, line 2: the joint 'j1''s min (1) is above its max (-1)")
    expect(problem('joints:\n  j1: { min: -1, max: 1 }\n  j1: { min: -1, max: 1 }\n')).toMatch(/^scenes\/arm\.yaml, line \d: /)
    expect(problem('joints:\n  joint 1: { min: -1, max: 1 }\n')).toMatch(/line 2: a joint's name is a word of letters, digits and _/)
    expect(problem('anchors: base\n')).toBe("scenes/arm.yaml, line 1: 'anchors' is a list of names: anchors: [base, tool0]")
    expect(problem('anchors:\n  - base\n  - tool 0\n')).toMatch(/line 3: an anchor's name is a word of letters, digits and _ \(got 'tool 0'\)/)
    expect(problem('anchors: [base]\nparents:\n  - base\n  - tool0\n')).toBe(
      "scenes/arm.yaml, line 4: 'tool0' in parents isn't one of the scene's anchors (base)",
    )
    expect(problem('joints: {\n')).toMatch(/^scenes\/arm\.yaml, line \d+: /)
  })
})

describe('readSceneDescriptions', () => {
  it('reads every file, in the order of their paths', () => {
    const out = readSceneDescriptions({ 'b/zed.yaml': 'anchors: [z]\n', 'a/arm.yaml': ARM })
    expect(out.map((d) => d.name)).toEqual(['arm', 'zed'])
  })

  it("refuses two scenes of one name: a scene's name is its own", () => {
    expect(() => readSceneDescriptions({ 'a/arm.yaml': ARM, 'b/arm.yml': ARM })).toThrow(
      "a/arm.yaml and b/arm.yml are both the scene 'arm': a scene's name is its own",
    )
  })
})
