import { afterEach, describe, expect, it } from 'vitest'
import { readScriptDescriptions, scriptDescriptions, useScriptDescriptions } from '../compiler/script-descriptions'
import { compileLecture } from '../compiler/compile-slides'
import { useModules, usedModules } from '../compiler/modules'
import type { SlideKey } from '../compiler/slide-keys'
import { updateTargets } from './editor-compile'
import { motionOf } from './pose-edit'
import { drivenJoints, inPlaceDiffers, movesItself, robotShown } from './slide-motion'

/** the modules' keys the tests start with (src/test-setup.ts): robotics' trajectory */
const modules = usedModules()
const slides = (text: string) => compileLecture(text, {}).slides

/** a module's key for the tests: `sweep:` moves the robot from `at`, which may change in place */
const sweep: SlideKey = {
  name: 'sweep',
  sceneOnly: true,
  parse: (raw) => raw,
  moves: () => 'this slide sweeps the robot',
  drives: (value) => Object.keys((value as { at: object }).at),
  inPlace: ['at'],
}

describe("the editor's questions to the slide keys", () => {
  afterEach(() => useModules([modules]))

  it("say why a slide that moves the robot itself can't be posed", () => {
    const [idle, plain] = slides('---\nscene: arm\nidle:\n  joint1: { amp: 0.2, freq: 0.5 }\n---\n# A\n---\nscene: arm\n---\n# B\n')
    expect(movesItself(idle)).toBe('this slide moves the robot itself (idle:)')
    expect(movesItself(plain)).toBeNull()
    expect(movesItself({ trajectory: { from: {}, to: {} } })).toBe('this slide moves the robot along its trajectory')
    // the engine's key comes first, so a slide with both gets idle's note
    const idles = { joint1: { amp: 0.2, freq: 0.5 } }
    expect(movesItself({ idle: idles, trajectory: { from: {}, to: {} } })).toBe('this slide moves the robot itself (idle:)')
    // an empty idle moves nothing: the slide doesn't carry it, so the panel may pose the slide
    const [empty] = slides('---\nscene: arm\nidle: {}\n---\n# A\n')
    expect(empty.idle).toBeUndefined()
    expect(movesItself(empty)).toBeNull()
  })

  it('leave the joints a trajectory drives out of what a save changes, and count the trajectory', () => {
    const slide = { effective: { joints: { a: 1, b: 2 } }, trajectory: { from: { a: 0 }, to: { a: 1 } } }
    expect(robotShown(slide, { c: 3 })).toBe(
      JSON.stringify([
        [
          ['b', 2],
          ['c', 3],
        ],
        // the engine's script: (none here), then robotics' trajectory:
        null,
        slide.trajectory,
      ]),
    )
    expect(robotShown({ effective: {} }, { a: 1 })).toBe(JSON.stringify([[['a', 1]], null, null]))
    expect(motionOf(slide)).toBe(JSON.stringify([{ a: 1, b: 2 }, null, slide.trajectory]))
  })

  it("ask a module's keys as they ask the engine's and robotics'", () => {
    useModules([modules, { name: 'sweeper', slideKeys: [sweep] }])
    const slide = { effective: { joints: { a: 1, b: 2 } }, sweep: { at: { b: 0 }, speed: 1 } }
    expect(movesItself(slide)).toBe('this slide sweeps the robot')
    expect(robotShown(slide, {})).toBe(JSON.stringify([[['a', 1]], null, null, slide.sweep]))
    expect(motionOf(slide)).toBe(JSON.stringify([{ a: 1, b: 2 }, null, null, slide.sweep]))
    expect(inPlaceDiffers(slide, { ...slide, sweep: { at: { b: 1 }, speed: 1 } })).toBe(true)
    expect(inPlaceDiffers(slide, { ...slide })).toBe(false)
  })

  it("name the joints a course's script drives, whose sliders alone are off, with their note (docs/course-scripts.md)", () => {
    const before = scriptDescriptions()
    useScriptDescriptions(readScriptDescriptions({ 'lysark/scripts/wave.yaml': 'drives: [joint1, joint2]\n', 'lysark/scripts/still.yaml': '' }))
    try {
      const [wave, still, plain] = slides('---\nscene: arm\nscript: wave\n---\n# A\n---\nscene: arm\nscript: still\n---\n# B\n---\nscene: arm\n---\n# C\n')
      expect(drivenJoints(wave)).toEqual({ names: ['joint1', 'joint2'], note: "The script 'wave' drives joint1 and joint2, so they can't be posed here." })
      // the rest of the panel stays: a script's slide moves the robot, but not itself as a whole
      expect(movesItself(wave)).toBeNull()
      // a script that drives no joint leaves every slider on
      expect(drivenJoints(still)).toBeNull()
      expect(drivenJoints(plain)).toBeNull()
      // what the slide shows counts the script, and the joints it drives: it starts from where the
      // slides before put them, so a save that moves one changes the slide
      expect(robotShown(wave, { joint1: 0.1, joint3: 0 })).toBe(JSON.stringify([[['joint1', 0.1], ['joint3', 0]], wave.script, null]))
      expect(motionOf(wave)).toBe(JSON.stringify([{}, wave.script, null]))
      const carried = (at: number) => slides(`---\nscene: arm\njoints: { joint1: ${at} }\n---\n# A\n---\nscene: arm\nscript: wave\n---\n# B\n`)[1]
      expect(robotShown(carried(0.2), {})).not.toBe(robotShown(carried(0.1), {}))
    } finally {
      useScriptDescriptions(before)
    }
  })

  it("leave a channel a script drives that isn't a joint to it, with no slider off and no pose withheld", () => {
    const before = scriptDescriptions()
    useScriptDescriptions(
      readScriptDescriptions({
        'lysark/scripts/ghost.yaml': 'drives: [ghost_joint_1]\n',
        'lysark/scripts/both.yaml': 'drives: [ghost_joint_1, joint_2]\n',
      }),
    )
    try {
      const [ghost, both] = slides('---\nscene: agilus-duo\nscript: ghost\n---\n# A\n---\nscene: agilus-duo\nscript: both\n---\n# B\n')
      expect(drivenJoints(ghost)).toBeNull()
      expect(drivenJoints(both)).toEqual({ names: ['joint_2'], note: "The script 'both' drives joint_2, so it can't be posed here." })
    } finally {
      useScriptDescriptions(before)
    }
  })

  it("let the panel put in place only the parts of a key's value it says may change", () => {
    useModules([modules, { name: 'sweeper', slideKeys: [sweep] }])
    const lecture = (at: number, speed: number) => slides(`---\nscene: arm\nsweep: { at: { joint1: ${at} }, speed: ${speed} }\n---\n# A\n`)
    const running = lecture(0, 1)
    expect(updateTargets(running, lecture(0.5, 1))).toEqual([0])
    expect(running[0]).toMatchObject({ sweep: { at: { joint1: 0.5 }, speed: 1 } })
    expect(updateTargets(running, lecture(0.5, 2))).toBeNull()
  })
})
