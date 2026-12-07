// Run before every test file (vite.config.ts, test.setupFiles): the engine's
// scenes, from their descriptions (docs/scene-catalogue.md), its described
// widgets (docs/widgets.md), the course's scripts (docs/course-scripts.md: the
// engine has no course, so none; a test gives its own) and its modules' compile
// halves (docs/registries.md), as the build and the editor runtime give the
// compiler before they compile.
import { descriptions } from 'virtual:lysark-scene-descriptions'
import { descriptions as widgets } from 'virtual:lysark-widget-descriptions'
import { descriptions as scripts } from 'virtual:lysark-script-descriptions'
import { modules } from 'virtual:lysark-modules/compile'
import { useModules } from './compiler/modules'
import { useWidgetDescriptions } from './compiler/widget-descriptions'
import { useScriptDescriptions } from './compiler/script-descriptions'
import { useScenes } from './scenes/catalogue'

useScenes(descriptions)
useWidgetDescriptions(widgets)
useScriptDescriptions(scripts)
useModules(modules)
