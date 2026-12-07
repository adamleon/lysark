import { slideKeys } from '../compiler/compile-slides'
import type { SlideKey } from '../compiler/slide-keys'
import { sceneJoints } from '../scenes/catalogue'

/**
 * How a slide's keys move the robot, as the editor asks them
 * (docs/registries.md): whether the panel may pose the slide (movesItself),
 * which joints it may not (drivenJoints), and what a save changes
 * (robotShown, and pose-edit.ts motionOf). The keys answer for themselves
 * (slide-keys.ts: `moves`, `drives`, `drivesNote`, `inPlace`): the engine's
 * `idle:` and `script:`, and robotics' `trajectory:`, which the editor doesn't
 * name.
 */

/** a compiled slide's value under a key, if it has one */
export function valueOf(slide: object, key: SlideKey): unknown {
  return (slide as Record<string, unknown>)[key.name]
}

/**
 * why the panel can't pose the slide, the note the joint sliders show: the
 * first of the slide's keys, in the keys' order, that moves the robot itself;
 * null if none does
 */
export function movesItself(slide: object): string | null {
  for (const key of slideKeys()) {
    const value = valueOf(slide, key)
    if (value !== undefined && key.moves) return key.moves(value)
  }
  return null
}

/**
 * the joints a key drives as the slide runs while the others stay posable (a course's script,
 * docs/course-scripts.md: slide-keys.ts `drivesNote`), and the note their sliders show; null if
 * the slide has none. Their sliders are off, P never writes them, and Save pose as offers nothing
 * that would set them (runtime.ts). Only the scene's joints, which have sliders and which poses
 * set: a script may drive another of its channels too (agilus-duo's ghost joints), which no pose
 * sets and the panel doesn't pose
 */
export function drivenJoints(slide: object): { names: string[]; note: string } | null {
  const scene = (slide as { scene?: unknown }).scene
  const posable = new Set(typeof scene === 'string' ? sceneJoints(scene).map((j) => j.name) : [])
  const names: string[] = []
  const notes: string[] = []
  for (const key of slideKeys()) {
    const value = valueOf(slide, key)
    if (value === undefined || !key.drivesNote || !key.drives) continue
    const joints = key.drives(value).filter((name) => posable.has(name))
    if (joints.length === 0) continue
    names.push(...joints)
    notes.push(key.drivesNote(value, joints))
  }
  return names.length > 0 ? { names, note: notes.join(' ') } : null
}

/** the slide's value under each key that drives joints (null without one), in the keys' order */
export function drivingValues(slide: object): unknown[] {
  return slideKeys()
    .filter((key) => key.drives)
    .map((key) => valueOf(slide, key) ?? null)
}

/**
 * What a slide shows of the robot, to tell whether a save changes it: the
 * joints the engine puts (the scene's `defaults` under the slide's, in any
 * order; those a key drives from its own values left out, a trajectory's,
 * whose ends are its own), and the values of the keys that drive it. A
 * script's joints count: it starts from where the slides before put them
 * (slide-keys.ts `drivesNote`, docs/course-scripts.md), so a save that moves
 * one changes its slide.
 */
export function robotShown(slide: { effective: { joints?: Record<string, number> } }, defaults: Record<string, number>): string {
  const joints: Record<string, number> = { ...defaults, ...slide.effective.joints }
  const driven = new Set(
    slideKeys().flatMap((key) => {
      const value = valueOf(slide, key)
      return key.drives && !key.drivesNote && value !== undefined ? key.drives(value) : []
    }),
  )
  const put = Object.keys(joints)
    .filter((name) => !driven.has(name))
    .sort()
    .map((name) => [name, joints[name]])
  return JSON.stringify([put, ...drivingValues(slide)])
}

/** whether the two slides differ under a key whose parts may change in place (a trajectory, whose ends may be poses) */
export function inPlaceDiffers(a: object | undefined, b: object | undefined): boolean {
  return slideKeys().some((key) => key.inPlace && JSON.stringify(valueOf(a ?? {}, key)) !== JSON.stringify(valueOf(b ?? {}, key)))
}
