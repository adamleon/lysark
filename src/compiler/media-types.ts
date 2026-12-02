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

/**
 * the attribute a <video> or <audio> has in place of its src: the number of its
 * file in the lecture's media. Here, in a file that imports nothing, so the
 * page (src/overlay/media.ts) can use it without bringing in the compiler.
 */
export const MEDIA_ATTR = 'data-lysark-media'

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

/** files a Markdown image may name that are video or audio, though not of a type the lecture builds in */
const OTHER_VIDEO = ['.mov', '.m4v', '.avi', '.mkv', '.wmv', '.ogv']
const OTHER_AUDIO = ['.mp3', '.wav', '.ogg', '.oga', '.opus', '.flac', '.aac', '.wma']

/**
 * the kind a Markdown image (`![…](x.mp4)`) of this file is: a video, audio, or
 * not media. A video or audio file of a type the lecture can't build in (an
 * iPhone's .mov, an .mp3) is that kind too, so its message is about video or audio.
 */
export function mediaKindOf(path: string): MediaKind | undefined {
  const ext = extensionOf(path)
  const types = MEDIA_TYPES[ext]
  if (types) return types.video ? 'video' : 'audio'
  if (OTHER_VIDEO.includes(ext)) return 'video'
  if (OTHER_AUDIO.includes(ext)) return 'audio'
  return undefined
}
