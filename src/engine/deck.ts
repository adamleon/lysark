import type { ModelLoader, SceneObject } from './object-types'
import type { MediaEntry } from '../overlay/media'
import type { CompiledSlide } from './slide-types'
import type { SceneModule } from './scene-types'
import type { EngineModule } from './modules'
import type { WidgetBuilder } from '../overlay/widgets'
import type { Script } from './script-types'

export interface Deck {
  scenes: Record<string, SceneModule>
  slides: CompiledSlide[]
  /** the lecture's objects, by the scene they are in (docs/scene-files.md) */
  objects?: Record<string, SceneObject[]>
  /**
   * builds the objects' models (src/scene/models.ts). Only a deck with a model
   * in a scene it runs has one, so three.js's loaders stay out of every other
   * lecture file (vite-plugin-lecture.ts)
   */
  models?: ModelLoader
  /**
   * the lecture's video and audio files, by their number in the slides' HTML
   * (docs/media.md); only a deck with some has them
   */
  media?: MediaEntry[]
  /**
   * what the description of each scene the deck runs says it has (docs/scene-catalogue.md):
   * lysark check compares it with the scene as it runs
   */
  described?: Record<string, { path: string; joints: { name: string; min: number; max: number }[]; channels: string[]; anchors: string[] }>
  /**
   * the builders of the engine's described widgets the slides use, by type
   * (docs/widgets.md): plot's only in a deck with a plot (vite-plugin-lecture.ts)
   */
  widgets?: Record<string, WidgetBuilder>
  /**
   * the engine modules the page installs, after its own features and widgets
   * (docs/features.md): robotics' trajectories and their widgets
   */
  modules?: EngineModule[]
  /**
   * the course's scripts the slides run, by name, each with the joints its
   * description says it drives (docs/course-scripts.md); only a deck whose
   * slides run one has them (vite-plugin-lecture.ts)
   */
  scripts?: Record<string, DeckScript>
}

/** a course's script as a deck has it: its code, and the joints it drives, from its description */
export interface DeckScript {
  /** its settings are its own, checked by the build: a Script<SwaySettings> is one of these, as its hooks are methods */
  script: Script<{ name: string }>
  drives: readonly string[]
}

/** deck manifest (spec §7): static imports only — no dynamic import() (§9b) */
export function defineDeck(deck: Deck): Deck {
  for (const [key, module] of Object.entries(deck.scenes)) {
    if (module.id !== key) {
      throw new Error(`deck: scene registered as '${key}' but its module id is '${module.id}'`)
    }
  }
  for (const slide of deck.slides) {
    if (slide.scene && !deck.scenes[slide.scene]) {
      throw new Error(`deck: slide '${slide.id}' references unknown scene '${slide.scene}'`)
    }
    if (slide.script && !Object.hasOwn(deck.scripts ?? {}, slide.script.name)) {
      throw new Error(`deck: slide '${slide.id}' runs the script '${slide.script.name}', which the deck doesn't have`)
    }
  }
  for (const [scene, objects] of Object.entries(deck.objects ?? {})) {
    if (!deck.scenes[scene]) throw new Error(`deck: objects for unknown scene '${scene}'`)
    // without a loader its models would be left out without a word
    const model = deck.models ? undefined : objects.find((object) => object.shape === 'model')
    if (model) throw new Error(`deck: object '${model.name}' has a model, but the deck has no model loader`)
  }
  const names = (deck.modules ?? []).map((module) => module.name)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice) throw new Error(`deck: the module '${twice}' is there twice`)
  return deck
}
