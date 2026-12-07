/**
 * A slide's keys beyond the built-in ones (docs/registries.md): each is an
 * entry that says whether it needs a scene and how to read its value. The
 * engine's own is `idle:`; a module gives its own in its compile half
 * (src/compiler/modules.ts, useModules: robotics' `trajectory:`).
 * compileLecture asks them in order, after the built-in keys, and puts what
 * they give in the compiled slide under their name, in the same order, right
 * after `anchored`. A key's parse returns undefined for a value that says
 * nothing (an empty `idle: {}`), so the slide doesn't carry it.
 */

/** what a key's reader gets for one slide */
export interface SlideKeyContext {
  slideNo: number
  /** the line a key is written on in slides.md; 'trajectory.from' for a key one level down in a `nested` key */
  lineOf(key: string): number
  /** a pose of the slide's scene by name, as the joints it sets (docs/scene-files.md); an unknown one is an error at `line` */
  pose(name: string, line: number): Record<string, number>
  /**
   * checks a channel the value names against the slide's scene (docs/scene-catalogue.md): one
   * the scene doesn't have is an error at the line of `key` ('idle.joint_1', as lineOf takes
   * it), naming the key it is under, or `where` ("slide N's <where> names the channel …"). A
   * scene without a description has nothing to check against
   */
  channel(name: string, key: string, where?: string): void
  /** whether the slide's scene has this channel; true for a scene without a description, as channel passes it */
  hasChannel(name: string): boolean
  /**
   * the joints the slide sets itself in `joints:`, by a block or a named pose (`pose`, its
   * name); not those the slides before set, which it carries
   */
  ownJoints: { names: readonly string[]; pose?: string }
}

export interface SlideKey {
  name: string
  /** only a slide with a scene may have it (spec §3) */
  sceneOnly: boolean
  /** its own keys get their lines too, for its errors */
  nested?: boolean
  /** reads the value written (never undefined); returns what the compiled slide carries, or undefined for nothing */
  parse(raw: unknown, ctx: SlideKeyContext): unknown
  /**
   * The editor's questions, for a key that moves the robot
   * (src/editor/slide-motion.ts). `moves`: why the panel can't pose a slide
   * with this value, the note the joint sliders show ("this slide moves the
   * robot itself (idle:)"). `drives`: the joints the value sets, which a pose
   * saved on the slide leaves to it. `inPlace`: the parts of the value that may
   * change without the panel loading afresh (a trajectory's ends, which may
   * name poses).
   */
  moves?(value: unknown): string
  drives?(value: unknown): string[]
  /**
   * For a key whose `drives` are its own while the slide runs (a script, docs/course-scripts.md),
   * and not `moves`: the note those joints' sliders show, which are off while the others stay
   * posable ("The script 'sway' drives x, so it can't be posed here."). `joints` are those of its
   * `drives` the panel has sliders for, the scene's joints. Such a key starts from the joints the
   * slides before set, so they still count in what the slide shows (robotShown)
   */
  drivesNote?(value: unknown, joints: readonly string[]): string
  inPlace?: string[]
}

/** the keys compileLecture reads itself, in the order the error lists them */
export const BUILT_IN_KEYS = ['id', 'scene', 'layout', 'joints', 'camera', 'widgets', 'anchored']

/** of those, the ones only a slide with a scene may have (spec §3) */
export const SCENE_ONLY_BUILT_INS = ['joints', 'camera', 'widgets', 'anchored']

let moduleKeys: SlideKey[] = []

/** the modules' keys, after the engine's own (src/compiler/modules.ts); replaces the ones before */
export function useSlideKeys(keys: SlideKey[]): void {
  moduleKeys = [...keys]
}

/** the modules' keys, in the order they were given */
export function moduleSlideKeys(): SlideKey[] {
  return moduleKeys
}

/**
 * the fields of a compiled slide the compiler writes itself, besides the
 * built-in keys' (engine/slide-types.ts CompiledSlide): a key named so would
 * overwrite the compiler's value, or be overwritten by it
 */
export const COMPILED_FIELDS = ['title', 'columns', 'effective', 'render', 'fragments']

/**
 * every key after the built-in ones: the engine's, then the modules'. A name
 * given twice, or a built-in one, is an error, so a module can't take a key;
 * so is the name of a field the compiler writes itself
 */
export function allSlideKeys(engine: SlideKey[]): SlideKey[] {
  const keys = [...engine, ...moduleKeys]
  const names = [...BUILT_IN_KEYS]
  for (const key of keys) {
    if (COMPILED_FIELDS.includes(key.name)) throw new Error(`the slide key '${key.name}' is a field the compiler writes itself`)
    if (names.includes(key.name)) throw new Error(`the slide key '${key.name}' is there twice`)
    names.push(key.name)
  }
  return keys
}
