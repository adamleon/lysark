import { describe, expect, it } from 'vitest'
import { BannerState, errorSlide, slideErrorText } from './panel-banner'

const TOFIXED = "TypeError: Cannot read properties of undefined (reading 'toFixed')"

describe('BannerState', () => {
  it('shows a message until it goes', () => {
    const banner = new BannerState()
    expect(banner.says).toBeNull()
    banner.say('Camera view saved to slide 1', 'ok')
    expect(banner.says).toEqual({ text: 'Camera view saved to slide 1', kind: 'ok' })
    banner.clear()
    expect(banner.says).toBeNull()
  })

  it("names the slide in a slide's error", () => {
    expect(slideErrorText(2, TOFIXED)).toBe(`An error on slide 3:\n${TOFIXED}`)
    const banner = new BannerState()
    expect(banner.slideError(2, TOFIXED)).toBe(true)
    expect(banner.says).toEqual({ text: `An error on slide 3:\n${TOFIXED}`, kind: 'error' })
  })

  it("shows a save's message over the slide's error, and the error again once the message goes", () => {
    const banner = new BannerState()
    banner.slideError(2, TOFIXED)
    banner.say('Camera view saved to slide 3', 'ok')
    expect(banner.says?.text).toBe('Camera view saved to slide 3')
    banner.clear() // the message's moment is over
    expect(banner.says?.text).toBe(slideErrorText(2, TOFIXED))
  })

  it("shows the slide's error over an older message, and the message again on another slide", () => {
    const banner = new BannerState()
    banner.say('Models not shown:\nscenes/arm.yaml, line 9: …', 'error')
    banner.slideError(0, TOFIXED)
    expect(banner.says?.text).toBe(slideErrorText(0, TOFIXED))
    banner.slideShown(0) // the same slide, after the address was set again: the error stays
    expect(banner.says?.text).toBe(slideErrorText(0, TOFIXED))
    banner.slideShown(1)
    expect(banner.says?.text).toBe('Models not shown:\nscenes/arm.yaml, line 9: …')
  })

  it("forgets the slide's error on another slide, and says it again when it happens there again", () => {
    const banner = new BannerState()
    banner.slideError(2, TOFIXED)
    banner.slideShown(3)
    expect(banner.says).toBeNull()
    banner.slideShown(2) // back: the frame loop says the error again (src/engine/frame-loop.ts)
    expect(banner.says).toBeNull()
    expect(banner.slideError(2, TOFIXED)).toBe(true)
    expect(banner.says?.text).toBe(slideErrorText(2, TOFIXED))
  })

  it("says a slide's first error once: a later one there changes nothing", () => {
    const banner = new BannerState()
    banner.slideError(2, TOFIXED)
    banner.say('The view was not saved: …', 'error')
    expect(banner.slideError(2, 'RangeError: another')).toBe(false)
    expect(banner.slideError(2, TOFIXED)).toBe(false)
    expect(banner.says?.text).toBe('The view was not saved: …') // not raised over the newer message
    banner.clear()
    expect(banner.says?.text).toBe(slideErrorText(2, TOFIXED))
  })

  it("shows a new slide's error, also one that comes before the panel has noted the slide change", () => {
    const banner = new BannerState()
    banner.slideError(2, TOFIXED)
    banner.slideError(4, 'RangeError: another') // slide 5's frames threw before slideShown(4)
    expect(banner.says?.text).toBe(slideErrorText(4, 'RangeError: another'))
    banner.slideShown(4)
    expect(banner.says?.text).toBe(slideErrorText(4, 'RangeError: another'))
  })
})

describe('errorSlide', () => {
  it('names the slide shown, and none before the deck has started', () => {
    expect(errorSlide(undefined, 'thrown')).toBeNull()
    expect(errorSlide({ currentIndex: -1, entering: true }, 'rejected')).toBeNull()
    expect(errorSlide({ currentIndex: 3, entering: false }, 'thrown')).toBe(3)
    expect(errorSlide({ currentIndex: 3, entering: false }, 'rejected')).toBe(3)
  })

  it("leaves an error thrown while the deck enters a slide unnamed: the frames still do the slide before's work", () => {
    // slide 3's plot throws for the first time as the old scene goes, while slide 4's is built
    expect(errorSlide({ currentIndex: 3, entering: true }, 'thrown')).toBeNull()
    // entering failed (a feature that throws as it starts): that is slide 4's
    expect(errorSlide({ currentIndex: 3, entering: true }, 'rejected')).toBe(3)
  })

  it("names a slide whose scene couldn't be put in place only while the deck shows it", () => {
    // slide 4's scene failed, and the deck entered it without
    expect(errorSlide({ currentIndex: 3, entering: false }, 'rejected', 3)).toBe(3)
    // a faster key went on to slide 5 while slide 4's scene was failing: not slide 5's error
    expect(errorSlide({ currentIndex: 4, entering: false }, 'rejected', 3)).toBeNull()
    expect(errorSlide({ currentIndex: 4, entering: true }, 'rejected', 3)).toBeNull()
  })
})
