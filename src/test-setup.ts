// Run before every test file (vite.config.ts, test.setupFiles): the engine's
// scenes, from their descriptions (docs/scene-catalogue.md), as the build and
// the editor runtime fill the catalogue before they compile.
import { descriptions } from 'virtual:lysark-scene-descriptions'
import { useScenes } from './scenes/catalogue'

useScenes(descriptions)
