import { slideKeys } from '../compiler/compile-slides'
import type { SlideKey } from '../compiler/slide-keys'

/**
 * How a slide's keys move the robot, as the editor asks them
 * (docs/registries.md): whether the panel may pose the slide (movesItself),
 * and what a save changes (robotShown, and pose-edit.ts motionOf). The keys
 * answer for themselves (slide-keys.ts: `moves`, `drives`, `inPlace`): the
 * engine's `idle:` and robotics' `trajectory:`, which the editor doesn't name.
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

/** the slide's value under each key that drives joints (null without one), in the keys' order */
export function drivingValues(slide: object): unknown[] {
  return slideKeys()
    .filter((key) => key.drives)
    .map((key) => valueOf(slide, key) ?? null)
}

/**
 * What a slide shows of the robot, to tell whether a save changes it: the
 * joints the engine puts (the scene's `defaults` under the slide's, in any
 * order; those its keys drive left out, a trajectory's), and the values of the
 * keys that drive it.
 */
export function robotShown(slide: { effective: { joints?: Record<string, number> } }, defaults: Record<string, number>): string {
  const joints: Record<string, number> = { ...defaults, ...slide.effective.joints }
  const driven = new Set(
    slideKeys().flatMap((key) => {
      const value = valueOf(slide, key)
      return key.drives && value !== undefined ? key.drives(value) : []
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
