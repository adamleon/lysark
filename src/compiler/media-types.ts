/**
 * The video and audio files a lecture can build in (docs/media.md), by
 * extension: the type a browser is told for each, as a video or as audio. The
 * compiler (compile-slides.ts) checks a file's kind against these, and the
 * build (vite-plugin-slides.ts) stores each file with its type.
 *
 * MP3 is left out until it has been tried in Firefox ESR, which some students'
 * computers still run (lysark-for-others-proposal.md, "Video and audio").
 */
export type MediaKind = 'video' | 'audio'

export const MEDIA_TYPES: Record<string, Partial<Record<MediaKind, string>>> = {
  '.mp4': { video: 'video/mp4', audio: 'audio/mp4' },
  '.webm': { video: 'video/webm', audio: 'audio/webm' },
  '.m4a': { audio: 'audio/mp4' },
}

/** the extensions each kind can have, for messages */
export const MEDIA_EXTENSIONS: Record<MediaKind, string[]> = {
  video: Object.keys(MEDIA_TYPES).filter((ext) => MEDIA_TYPES[ext].video),
  audio: Object.keys(MEDIA_TYPES).filter((ext) => MEDIA_TYPES[ext].audio),
}

/** the extension of `path`, lower case, or '' */
export function extensionOf(path: string): string {
  const clean = path.split(/[?#]/)[0]
  const dot = clean.lastIndexOf('.')
  return dot > clean.lastIndexOf('/') ? clean.slice(dot).toLowerCase() : ''
}

/** the type of the file at `path` as a video or audio, or undefined if it can't be one */
export function mediaType(path: string, kind: MediaKind): string | undefined {
  return MEDIA_TYPES[extensionOf(path)]?.[kind]
}

/** the kind a Markdown image (`![…](x.mp4)`) of this file is: a video, audio, or not media */
export function mediaKindOf(path: string): MediaKind | undefined {
  const types = MEDIA_TYPES[extensionOf(path)]
  if (!types) return undefined
  return types.video ? 'video' : 'audio'
}
