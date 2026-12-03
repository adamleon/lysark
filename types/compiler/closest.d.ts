// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/** the known word closest to `word`, if it is close enough to be a typo of it */
export declare function closest(word: string, known: readonly string[]): string | undefined;
