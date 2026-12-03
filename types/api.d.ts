// Made by scripts/api-types.mjs from src/ (docs/api.md, "How course code is type-checked"):
// change src/ and run it again, never this file.
/// <reference path="./imports.d.ts" />
/**
 * `lysark/api`, the engine's public door (step 16 of lysark-for-others-proposal.md,
 * docs/api.md): what code outside the engine core may use of it. Robotics
 * (src/robotics/) imports the engine through this file and api-internal.ts only,
 * and course code (steps 17 and 18) will import this file alone.
 *
 * It holds what robotics needed when it moved, and the types of what those take
 * and give, so code can name them; nothing designed ahead of a user. The
 * engine's tags version it (docs/api.md): removing or renaming an export, or
 * changing what one takes or gives in a way that can break code using it, is a
 * major tag; adding one is a minor tag. The names are pinned by
 * src/api.test.ts, which reads only the two export forms used below.
 */
export * as THREE from 'three';
export type { GainDefaults, SceneInstance, SceneModule } from './engine/scene-types';
export { PID } from './engine/pid';
export type { PidParams } from './engine/pid';
export { PidChannel } from './engine/motion-system';
export type { PidChannelOptions } from './engine/motion-system';
export { buildStage, disposeSceneGraph } from './scenes/stage';
export { channelNamed } from './engine/channel-binding';
export { loadModel } from './scene/models';
export { themeColor, themeFont } from './theme';
export { sceneColor } from './scene/scene-color';
export { inLanguage } from './course/language.js';
export type { EngineHost, EngineModule } from './engine/modules';
export type { Feature, Features, SlideEntry } from './engine/features';
export type { WidgetBuilder, WidgetBuilders, WidgetContext } from './overlay/widgets';
export type { WidgetHandle } from './overlay/overlay';
export { createSlider } from './overlay/widgets/slider';
export type { Slider, SliderOptions } from './overlay/widgets/slider';
export type { CompiledSlide, SlideTargets, WidgetSpec, WidgetSpecs } from './engine/slide-types';
