import { describe, expect, it } from 'vitest'
import { Features, type Feature, type SlideEntry } from './features'
import type { SceneInstance } from './scene-types'
import type { CompiledSlide } from './slide-types'

const slide = (id: string): CompiledSlide =>
  ({ id, title: id, layout: 'panel', effective: {}, widgets: [], anchored: [], fragments: ['x'] }) as CompiledSlide
const scene = { channels: {} } as unknown as SceneInstance

/** features that write down what is called on them, in one log */
function recorded(names: string[], extra: Partial<Feature> = {}) {
  const log: string[] = []
  const features = names.map(
    (name): Feature => ({
      name,
      start: (entry: SlideEntry) => log.push(`${name}.start ${entry.slide.id} ${entry.scene ? 'scene' : 'none'} ${entry.boundary} ${entry.now}`),
      stop: () => log.push(`${name}.stop`),
      frame: (now) => log.push(`${name}.frame ${now}`),
      afterMotion: (now) => log.push(`${name}.afterMotion ${now}`),
      afterRender: (_now, still) => log.push(`${name}.afterRender ${still}`),
      ...extra,
    }),
  )
  return { log, features }
}

describe('Features', () => {
  it('starts every feature in order on each slide, and stops the last slide\'s in reverse first', () => {
    let wakes = 0
    let clock = 100
    const host = new Features({ wake: () => wakes++, now: () => clock })
    const { log, features } = recorded(['camera', 'anchored', 'idle'])
    features.forEach((f) => host.add(f))
    host.enter(slide('a'), scene, true)
    clock = 250
    host.enter(slide('b'), null, false)
    expect(log).toEqual([
      'camera.start a scene true 100',
      'anchored.start a scene true 100',
      'idle.start a scene true 100',
      'idle.stop',
      'anchored.stop',
      'camera.stop',
      'camera.start b none false 250',
      'anchored.start b none false 250',
      'idle.start b none false 250',
    ])
    expect(wakes).toBe(2)
    expect(host.names).toEqual(['camera', 'anchored', 'idle'])
  })

  it('runs the three places in a frame in order, each for every feature', () => {
    const host = new Features({ wake: () => undefined })
    const { log, features } = recorded(['a', 'b'])
    features.forEach((f) => host.add(f))
    host.frame(5, 0.016)
    host.afterMotion(5, 0.016)
    host.afterRender(5, true)
    expect(log).toEqual(['a.frame 5', 'b.frame 5', 'a.afterMotion 5', 'b.afterMotion 5', 'a.afterRender true', 'b.afterRender true'])
  })

  it('is still once the motion has settled, or, while a feature moves all the time, once none is settling', () => {
    let moving = false
    let settling = false
    const host = new Features({ wake: () => undefined })
    const seen: boolean[] = []
    host.add({ name: 'camera', settling: () => settling })
    host.add({ name: 'idle', moving: () => moving })
    host.add({ name: 'labels', afterRender: (_now, still) => seen.push(still) })
    host.afterRender(0, true) // nothing moves: the motion decides
    host.afterRender(0, false)
    moving = true // idle sweeps: the camera decides
    host.afterRender(0, false)
    settling = true
    host.afterRender(0, true)
    expect(seen).toEqual([true, false, true, false])
    expect(host.settling()).toBe(true)
  })

  it('fixes the order once a slide is entered, and takes each feature once', () => {
    const host = new Features({ wake: () => undefined })
    host.add({ name: 'camera' })
    expect(() => host.add({ name: 'camera' })).toThrow("the feature 'camera' is added twice")
    host.enter(slide('a'), null, true)
    expect(() => host.add({ name: 'late' })).toThrow("the feature 'late' is added after the first slide was entered")
  })

  it('stops nothing before the first slide', () => {
    const host = new Features({ wake: () => undefined, now: () => 7 })
    const { log, features } = recorded(['a'])
    host.add(features[0])
    host.enter(slide('first'), null, true)
    expect(log).toEqual(['a.start first none true 7'])
  })
})
