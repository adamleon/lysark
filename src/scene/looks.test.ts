import { describe, expect, it } from 'vitest'
import { LOOK_NAMES } from '../compiler/render-types'
import { LOOKS } from './looks'

describe('the named looks', () => {
  it('has an entry for every look the build knows by name, in the same order', () => {
    expect(LOOK_NAMES[0]).toBe('none')
    expect(LOOKS.map((entry) => entry.name)).toEqual(LOOK_NAMES.slice(1))
  })
})
