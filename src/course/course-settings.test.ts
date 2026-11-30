import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, readCourseSettings } from './course-settings'

describe('the course setting file (lysark/course.yaml)', () => {
  it('is the defaults when empty, or only comments', () => {
    expect(readCourseSettings('')).toEqual(DEFAULT_SETTINGS)
    expect(readCourseSettings('# nothing set yet\n')).toEqual({ language: 'en' })
    expect(readCourseSettings('language:\n')).toEqual({ language: 'en' })
  })

  it('reads the language', () => {
    expect(readCourseSettings('language: nb\n')).toEqual({ language: 'nb' })
    expect(readCourseSettings('﻿language: en # English\n')).toEqual({ language: 'en' })
  })

  it('refuses a language the engine has no words in, with a guess and the list', () => {
    expect(() => readCourseSettings('# the course\nlanguage: no\n')).toThrow(
      "lysark/course.yaml, line 2: language 'no' isn't one the engine's words come in. Did you mean 'nb'? " +
        'The languages are: en (English), nb (Norwegian Bokmål)',
    )
    expect(() => readCourseSettings('language: 3\n')).toThrow("line 1: language '3' isn't one")
    expect(() => readCourseSettings('language: [en]\n')).toThrow("line 1: 'language' is a language's code: en (English), nb (Norwegian Bokmål)")
  })

  it('refuses a setting it does not know, with a guess', () => {
    expect(() => readCourseSettings('langauge: nb\n')).toThrow(
      "lysark/course.yaml, line 1: 'langauge' isn't a course setting. Did you mean 'language'? The only one is: language",
    )
    expect(() => readCourseSettings('language: nb\ntheme: dark\n')).toThrow("line 2: 'theme' isn't a course setting. The only one is")
  })

  it('names the line of a YAML mistake, and refuses a file that is not a mapping', () => {
    expect(() => readCourseSettings('language: nb\n  bad: [\n')).toThrow(/^lysark\/course\.yaml, line \d+: /)
    expect(() => readCourseSettings('- language\n')).toThrow('lysark/course.yaml, line 1: the course setting file is a YAML mapping')
    expect(() => readCourseSettings('a: &x nb\nlanguage: *x\n')).toThrow("line 2: aliases (*name) aren't supported")
  })
})
