// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.

/** a file a scene brings as its bytes, as a data: URL (a model is read with loadModel) */
declare module '*?inline' {
  const dataUrl: string
  export default dataUrl
}

/** a file a scene brings as its text */
declare module '*?raw' {
  const text: string
  export default text
}
