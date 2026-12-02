import { isScalar } from 'yaml'
import { closest } from '../compiler/closest'
import { LANGUAGES, LANGUAGE_NAMES, type Language } from './language.js'
import { isEmpty, knownPairs, openYaml } from './yaml-file'

/**
 * The course setting file, lysark/course.yaml in the course repo
 * (docs/course-files.md). The build reads it (vite-plugin-course.ts) and
 * passes its text here; a missing file means the defaults.
 */
export const COURSE_FILE = 'lysark/course.yaml'

export interface CourseSettings {
  /** the language of the engine's own words (src/course/language.js) */
  language: Language
  /**
   * the most megabytes of video and audio one lecture may build in, or 'off'
   * for no limit (docs/media.md); 100 when the file doesn't say
   */
  mediaLimit: number | 'off'
}

export const DEFAULT_SETTINGS: CourseSettings = { language: 'en', mediaLimit: 100 }

const KEYS = ['language', 'media-limit'] as const

const languageList = (): string => LANGUAGES.map((l) => `${l} (${LANGUAGE_NAMES[l]})`).join(', ')

/** the settings in a course.yaml's text, checked; throws `lysark/course.yaml, line N: …` */
export function readCourseSettings(text: string, path = COURSE_FILE): CourseSettings {
  const file = openYaml(text, path, 'the course setting file')
  const settings: CourseSettings = { ...DEFAULT_SETTINGS }
  if (!file.root) return settings
  const pairs = knownPairs(file, file.root, KEYS, 'a course setting')

  const language = pairs.get('language')
  if (language && !isEmpty(language.value)) {
    const value = isScalar(language.value) ? language.value.value : undefined
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') {
      file.fail(language.value, `'language' is a language's code: ${languageList()}`)
    }
    if (typeof value !== 'string' || !(LANGUAGES as readonly string[]).includes(value)) {
      const guess = typeof value === 'string' ? closest(value, LANGUAGES) : undefined
      file.fail(
        language.value,
        `language '${String(value)}' isn't one the engine's words come in.${guess ? ` Did you mean '${guess}'?` : ''} ` +
          `The languages are: ${languageList()}`,
      )
    }
    settings.language = value as Language
  }

  const limit = pairs.get('media-limit')
  if (limit && !isEmpty(limit.value)) {
    const value = isScalar(limit.value) ? limit.value.value : undefined
    if (value === 'off') settings.mediaLimit = 'off'
    else if (typeof value === 'number' && Number.isFinite(value) && value > 0) settings.mediaLimit = value
    else {
      file.fail(
        limit.value,
        `media-limit is '${String(value)}': give the most megabytes of video and audio one lecture may build in, ` +
          `such as media-limit: 200, or media-limit: off for no limit`,
      )
    }
  }
  return settings
}
