/**
 * The engine's internal door (docs/api.md): what the engine's own modules use
 * besides `lysark/api`, for their compile half (run by the slide compiler, in
 * Node and in the panel) and their editor half (the VS Code panel). It is
 * outside the versioning promise and isn't in package.json's exports: it may
 * change in any release, and only engine code imports it.
 */

export type { CompileModule } from './compiler/modules'
export type { SlideKeyContext } from './compiler/slide-keys'
export { isFiniteNumber, isMapping } from './compiler/checks'
export type { EditorModule, ToolDrag } from './editor/modules'
