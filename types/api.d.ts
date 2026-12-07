// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/// <reference path="./imports.d.ts" />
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
export * as THREE from 'three';
export type { GainDefaults, SceneInstance, SceneModule } from './engine/scene-types.js';
export { PID } from './engine/pid.js';
export type { PidParams } from './engine/pid.js';
export { PidChannel } from './engine/motion-system.js';
export type { PidChannelOptions } from './engine/motion-system.js';
export { buildStage, disposeSceneGraph } from './scenes/stage.js';
export { channelNamed } from './engine/channel-binding.js';
export { parseBinding, readField } from './engine/channel-binding.js';
export type { ChannelField, ParsedBinding } from './engine/channel-binding.js';
export { loadModel } from './scene/models.js';
export { themeColor, themeFont } from './theme.js';
export { sceneColor } from './scene/scene-color.js';
export { inLanguage } from './course/language.js';
export type { EngineHost, EngineModule } from './engine/modules.js';
export type { Feature, Features, SlideEntry } from './engine/features.js';
export type { WidgetBuilder, WidgetBuilders, WidgetContext } from './overlay/widgets.js';
export type { WidgetHandle } from './overlay/overlay.js';
export { createSlider } from './overlay/widgets/slider.js';
export type { Slider, SliderOptions } from './overlay/widgets/slider.js';
export type { CompiledSlide, SlideTargets, WidgetSpec, WidgetSpecs } from './engine/slide-types.js';
export type { Script, ScriptEntry, ScriptSpec } from './engine/script-types.js';
