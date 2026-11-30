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
}

export const DEFAULT_SETTINGS: CourseSettings = { language: 'en' }

const KEYS = ['language'] as const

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
  return settings
}
