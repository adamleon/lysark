import * as THREE from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LookSlot } from './look-slot'
import type { LookEntry, LookFrame } from './looks'

afterEach(() => vi.restoreAllMocks())

/** a look for the tests: it notes what happens to it in `log`, and draws `draws` times */
function entry(name: string, log: string[], draws = 1): LookEntry {
  return {
    name,
    start: ({ root, color }) => {
      log.push(`start ${name} ${root.name} ${color('--outline')}`)
      return {
        render: (frame: LookFrame) => {
          log.push(`before ${name}`)
          try {
            for (let i = 0; i < draws; i++) frame.draw()
          } finally {
            log.push(`after ${name}`)
          }
        },
        dispose: () => log.push(`dispose ${name}`),
      }
    },
  }
}

const scene = (name: string) => Object.assign(new THREE.Group(), { name })

describe('the look slot', () => {
  it('draws as it always did with no look, or with no scene shown, and starts nothing', () => {
    const log: string[] = []
    const slot = new LookSlot([entry('toon', log)], () => '#000')
    slot.render(() => log.push('draw'))
    slot.show(scene('arm'))
    slot.render(() => log.push('draw'))
    slot.want('toon')
    slot.hide()
    slot.render(() => log.push('draw'))
    expect(log).toEqual(['draw', 'draw', 'draw'])
  })

  it("starts a look's run at the first frame of the scene shown, and keeps it while the scene and the look stay", () => {
    const log: string[] = []
    const slot = new LookSlot([entry('toon', log)], (token) => `${token}!`)
    slot.want('toon')
    slot.show(scene('arm'))
    expect(log).toEqual([])
    slot.render(() => log.push('draw'))
    slot.want('toon')
    slot.render(() => log.push('draw'))
    expect(log).toEqual(['start toon arm --outline!', 'before toon', 'draw', 'after toon', 'before toon', 'draw', 'after toon'])
  })

  it('frees the run when the scene is put away, when another scene is shown, and when the look changes', () => {
    const log: string[] = []
    const slot = new LookSlot([entry('toon', log), entry('outline', log)], () => '#000')
    slot.want('toon')
    slot.show(scene('arm'))
    slot.render(() => undefined)
    slot.hide()
    expect(log.at(-1)).toBe('dispose toon')
    slot.show(scene('agilus'))
    slot.render(() => undefined)
    slot.show(scene('pendulum'))
    expect(log.at(-1)).toBe('dispose toon')
    slot.render(() => undefined)
    slot.want('outline')
    expect(log.at(-1)).toBe('dispose toon')
    slot.render(() => undefined)
    slot.want('none')
    expect(log.at(-1)).toBe('dispose outline')
    expect(log.filter((line) => line.startsWith('start'))).toEqual(['start toon arm #000', 'start toon agilus #000', 'start toon pendulum #000', 'start outline pendulum #000'])
  })

  it('draws two looks one inside the other, in the order of the entries, whatever the order they are named in', () => {
    const log: string[] = []
    const slot = new LookSlot([entry('toon', log), entry('outline', log)], () => '#000')
    slot.want('outline toon')
    slot.show(scene('arm'))
    slot.render(() => log.push('draw'))
    expect(log.slice(2)).toEqual(['before outline', 'before toon', 'draw', 'after toon', 'after outline'])
    slot.hide()
    expect(log.slice(-2)).toEqual(['dispose toon', 'dispose outline'])
  })

  it("says once, for each look asked for, when it doesn't draw the scene exactly once in a frame", () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const log: string[] = []
    const slot = new LookSlot([entry('twice', log, 2), entry('never', log, 0)], () => '#000')
    slot.want('twice')
    slot.show(scene('arm'))
    slot.render(() => undefined)
    slot.render(() => undefined)
    expect(error).toHaveBeenCalledTimes(1)
    expect(error).toHaveBeenCalledWith("the look 'twice' drew the scene 2 times in one frame, not once")
    // another look later on the page that draws wrong is said too, once
    slot.want('none')
    slot.render(() => undefined)
    slot.want('never')
    slot.render(() => undefined)
    slot.render(() => undefined)
    expect(error).toHaveBeenCalledTimes(2)
    expect(error).toHaveBeenLastCalledWith("the look 'never' drew the scene 0 times in one frame, not once")
  })

  it('lets a draw that throws through, after the look has put back what it changed', () => {
    const log: string[] = []
    const slot = new LookSlot([entry('toon', log)], () => '#000')
    slot.want('toon')
    slot.show(scene('arm'))
    expect(() =>
      slot.render(() => {
        throw new Error('lost context')
      }),
    ).toThrow('lost context')
    expect(log.at(-1)).toBe('after toon')
  })
})
