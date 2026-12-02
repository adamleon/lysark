import { afterEach, describe, expect, it, vi } from 'vitest'
import { sceneColor, threeReads } from './scene-color'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** a page whose stylesheet sets one token to `value` */
function pageWith(value: string): void {
  vi.stubGlobal('document', { documentElement: {} })
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => ` ${value} ` }))
}

describe("the 3D view's colours", () => {
  it('reads the ways of writing a colour three.js reads, and only those', () => {
    // three.js warns about a value it can't read, as well as leaving its colour
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const value of ['#17161b', '#fff', 'rgb(23, 22, 27)', 'hsl(250, 10%, 10%)', 'white']) expect(threeReads(value), value).toBe(true)
    for (const value of ['oklch(0.5 0.1 20)', 'color-mix(in srgb, red, blue)', 'hsl(250 10% 10%)', 'chalk', '']) expect(threeReads(value), value).toBe(false)
  })

  it("gives a token's value, and says in the console when three.js can't read it", () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    pageWith('#3b82f6')
    expect(sceneColor('--grid')).toBe('#3b82f6')
    expect(error).not.toHaveBeenCalled()
    pageWith('oklch(0.6 0.15 250)')
    expect(sceneColor('--grid')).toBe('#888888')
    expect(error).toHaveBeenCalledWith("theme: --grid is 'oklch(0.6 0.15 250)', which the 3D view can't read: write it as '#rrggbb' or 'rgb(r, g, b)'")
  })
})
