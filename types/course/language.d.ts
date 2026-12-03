// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/**
 * the deck's language, set once at start-up (src/main.ts), before any widget is made
 * @param {Language} language
 */
export function setLanguage(language: Language): void;
/**
 * a table's entry for the deck's language
 * @template T
 * @param {Record<Language, T>} table
 * @returns {T}
 */
export function inLanguage<T>(table: Record<Language, T>): T;
/** the languages the engine's words come in, by their code in course.yaml */
export const LANGUAGES: readonly ["en", "nb"];
/** @typedef {(typeof LANGUAGES)[number]} Language */
/** each language's name, for the error that lists them */
export const LANGUAGE_NAMES: Record<Language, string>;
export type Language = (typeof LANGUAGES)[number];
