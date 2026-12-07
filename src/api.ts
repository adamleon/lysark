/**
 * `lysark/api`, the engine's public door (step 16 of lysark-for-others-proposal.md,
 * docs/api.md): what code outside the engine core may use of it. Robotics
 * (src/robotics/) imports the engine through this file and api-internal.ts only,
 * and course code (steps 17 and 18) imports this file alone.
 *
 * It holds what robotics needed when it moved, what the test course's own
 * scene, widget and script needed since (steps 17 and 18), and the types of what those
 * take and give, so code can name them; nothing designed ahead of a user. The
 * engine's tags version it (docs/api.md): removing or renaming an export, or
 * changing what one takes or gives in a way that can break code using it, is a
 * major tag; adding one is a minor tag. The names are pinned by
 * src/api.test.ts, which reads only the two export forms used below.
 */

// three.js, the engine's own copy: a course's code draws with the three.js the
// engine was tested with, and its objects are the ones the engine's renderer knows
export * as THREE from 'three'

// a scene: what a scene's code builds, its channels and its stage
export type { GainDefaults, SceneInstance, SceneModule } from './engine/scene-types'
export { PID } from './engine/pid'
export type { PidParams } from './engine/pid'
export { PidChannel } from './engine/motion-system'
export type { PidChannelOptions } from './engine/motion-system'
export { buildStage, disposeSceneGraph } from './scenes/stage'
export { channelNamed } from './engine/channel-binding'
// a channel a widget shows, as a slide names it (`joint2.error`, docs/course-widgets.md)
export { parseBinding, readField } from './engine/channel-binding'
export type { ChannelField, ParsedBinding } from './engine/channel-binding'
// a model the scene brings, imported with ?inline (docs/course-scenes.md)
export { loadModel } from './scene/models'

// colours and words, read when drawn (theme tokens; the course's language)
export { themeColor, themeFont } from './theme'
export { sceneColor } from './scene/scene-color'
export { inLanguage } from './course/language.js'

// a module's page half: its features and its widgets
export type { EngineHost, EngineModule } from './engine/modules'
export type { Feature, Features, SlideEntry } from './engine/features'
export type { WidgetBuilder, WidgetBuilders, WidgetContext } from './overlay/widgets'
export type { WidgetHandle } from './overlay/overlay'
export { createSlider } from './overlay/widgets/slider'
export type { Slider, SliderOptions } from './overlay/widgets/slider'

// a compiled slide, as a feature and a widget get it
export type { CompiledSlide, SlideTargets, WidgetSpec, WidgetSpecs } from './engine/slide-types'

// a course's script (docs/course-scripts.md): what it is, what it is started with, and the settings a slide gives it
export type { Script, ScriptEntry, ScriptSpec } from './engine/script-types'
