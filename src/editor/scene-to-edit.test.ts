import { describe, expect, it } from 'vitest'
import { sceneToEdit } from './scene-to-edit'

const scene = { root: 'the arm' }
const settled = { busy: false, activeSceneId: 'arm', active: scene }

describe('sceneToEdit', () => {
  it('gives the scene shown, once it is in place', () => {
    expect(sceneToEdit('arm', { failure: null }, settled)).toEqual({ state: 'shown', active: scene })
  })

  it('says loading while the scene is being swapped in', () => {
    expect(sceneToEdit('arm', { failure: null }, { ...settled, busy: true })).toEqual({ state: 'loading' })
    expect(sceneToEdit('arm', { failure: null }, { ...settled, activeSceneId: 'crane' })).toEqual({ state: 'loading' })
    expect(sceneToEdit('arm', { failure: null }, { busy: false, activeSceneId: undefined, active: null })).toEqual({ state: 'loading' })
  })

  it("says why on a slide whose scene couldn't be shown, which a wait would never change", () => {
    // at rest, with no scene active: the panel said "loading" here for good
    const failure = { message: "scene 'broken' couldn't be built: the rope was never loaded" }
    expect(sceneToEdit('broken', { failure }, { busy: false, activeSceneId: undefined, active: null })).toEqual({
      state: 'failed',
      why: "scene 'broken' couldn't be built: the rope was never loaded",
    })
  })
})
