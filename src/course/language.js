// The language of the engine's own words: on slides (the robotics widgets'
// buttons and default titles) and on the course site's index page. A course
// sets it in its setting file, lysark/course.yaml (docs/course-files.md);
// English without one. Plain JavaScript, like src/editor/panel-page.js, so
// scripts/site.mjs can import it in Node as well as the deck in the browser.

/** the languages the engine's words come in, by their code in course.yaml */
export const LANGUAGES = /** @type {const} */ (['en', 'nb'])

/** @typedef {(typeof LANGUAGES)[number]} Language */

/** each language's name, for the error that lists them */
export const LANGUAGE_NAMES = /** @type {Record<Language, string>} */ ({ en: 'English', nb: 'Norwegian Bokmål' })

/** @type {Language} */
let current = 'en'

/**
 * the deck's language, set once at start-up (src/main.ts), before any widget is made
 * @param {Language} language
 */
export function setLanguage(language) {
  current = LANGUAGES.includes(language) ? language : 'en'
}

/**
 * a table's entry for the deck's language
 * @template T
 * @param {Record<Language, T>} table
 * @returns {T}
 */
export function inLanguage(table) {
  return table[current]
}
