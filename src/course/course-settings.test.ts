import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, readCourseSettings } from './course-settings'

describe('the course setting file (lysark/course.yaml)', () => {
  it('is the defaults when empty, or only comments', () => {
    expect(readCourseSettings('')).toEqual(DEFAULT_SETTINGS)
    expect(readCourseSettings('# nothing set yet\n')).toEqual({ language: 'en', mediaLimit: 100 })
    expect(readCourseSettings('language:\nmedia-limit:\n')).toEqual({ language: 'en', mediaLimit: 100 })
  })

  it('reads the language', () => {
    expect(readCourseSettings('language: nb\n').language).toBe('nb')
    expect(readCourseSettings('﻿language: en # English\n').language).toBe('en')
  })

  it('refuses a language the engine has no words in, with a guess and the list', () => {
    expect(() => readCourseSettings('# the course\nlanguage: no\n')).toThrow(
      "lysark/course.yaml, line 2: language 'no' isn't one the engine's words come in. Did you mean 'nb'? " +
        'The languages are: en (English), nb (Norwegian Bokmål)',
    )
    expect(() => readCourseSettings('language: 3\n')).toThrow("line 1: language '3' isn't one")
    expect(() => readCourseSettings('language: [en]\n')).toThrow("line 1: 'language' is a language's code: en (English), nb (Norwegian Bokmål)")
  })

  it('reads the limit on video and audio: megabytes per lecture, or off', () => {
    expect(readCourseSettings('media-limit: 250\n').mediaLimit).toBe(250)
    expect(readCourseSettings('media-limit: 12.5\n').mediaLimit).toBe(12.5)
    expect(readCourseSettings('media-limit: off\n').mediaLimit).toBe('off')
    for (const bad of ['0', '-5', 'lots', '200MB', '[100]']) {
      expect(() => readCourseSettings(`media-limit: ${bad}\n`), bad).toThrow('lysark/course.yaml, line 1: media-limit is')
    }
    expect(() => readCourseSettings('media-limit: 200MB\n')).toThrow(
      "media-limit is '200MB': give the most megabytes of video and audio one lecture may build in, such as media-limit: 200, or media-limit: off for no limit",
    )
  })

  it('refuses a setting it does not know, with a guess', () => {
    expect(() => readCourseSettings('langauge: nb\n')).toThrow(
      "lysark/course.yaml, line 1: 'langauge' isn't a course setting. Did you mean 'language'? They are: language, media-limit",
    )
    expect(() => readCourseSettings('language: nb\ntheme: dark\n')).toThrow("line 2: 'theme' isn't a course setting. They are")
  })

  it('names the line of a YAML mistake, and refuses a file that is not a mapping', () => {
    expect(() => readCourseSettings('language: nb\n  bad: [\n')).toThrow(/^lysark\/course\.yaml, line \d+: /)
    expect(() => readCourseSettings('- language\n')).toThrow('lysark/course.yaml, line 1: the course setting file is a YAML mapping')
    expect(() => readCourseSettings('a: &x nb\nlanguage: *x\n')).toThrow("line 2: aliases (*name) aren't supported")
  })
})
