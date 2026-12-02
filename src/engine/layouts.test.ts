import { describe, expect, it } from 'vitest'
import css from '../styles.css?raw'
import { layoutNamed, layoutNames } from './layouts'

describe('the layouts', () => {
  it('are panel (the default), center, graph and split, and split centres the scene in the right half', () => {
    expect(layoutNames()).toEqual(['panel', 'center', 'graph', 'split'])
    expect(layoutNamed('split')!.viewShift).toBe(0.25)
    expect(layoutNamed('graph')!.viewShift).toBe(0)
    expect(layoutNamed('centre')).toBeUndefined()
  })

  it('each have their CSS', () => {
    for (const name of layoutNames()) expect(css, name).toContain(`.slide-content.layout-${name}`)
  })
})
