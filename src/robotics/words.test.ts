import { afterEach, describe, expect, it } from 'vitest'
import { LANGUAGES, setLanguage } from '../course/language.js'
import { words } from './words'

describe("the robotics widgets' words", () => {
  afterEach(() => setLanguage('en'))

  it('are English by default, and Norwegian for a course that says nb', () => {
    expect(words().run).toBe('▶ Run')
    expect(words().timeScaling('cubic')).toBe('Time scaling – cubic')
    setLanguage('nb')
    // the words AIS2105's lectures have shown since before the setting existed
    expect(words().run).toBe('▶ Kjør')
    expect(words().pause).toBe('❚❚ Pause')
    expect(words().highlighted('kubisk')).toBe('Fremhevet: kubisk')
    expect(words().overTime(words().quantities.s)).toBe('posisjon vs. tid')
    expect(words().timeScaling('cubic')).toBe('Tidsskalering – cubic')
    expect(words().jointValues).toBe('Leddverdier q(s)')
  })

  it('exist in every language the course setting accepts', () => {
    for (const language of LANGUAGES) {
      setLanguage(language)
      expect(words().run, language).toBeTruthy()
    }
  })
})
