import { defineConfig, type Plugin } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slidesPlugin } from './vite-plugin-slides'
import { lecturePlugin } from './vite-plugin-lecture'
import { coursePlugin } from './vite-plugin-course'
import { sceneFilesPlugin, scenesPlugin } from './vite-plugin-scenes'
import { apiPlugin } from './vite-plugin-api'

// The engine's own folder: index.html, src/, and the scenes live here, also
// when the engine is installed under a course's node_modules.
const ENGINE_ROOT = dirname(fileURLToPath(import.meta.url))

// Set by bin/lysark.mjs (lysark-v2.md §3). Without them, the engine's own
// lectures/ folder is used, which is what the engine's tests and dev use.
const LECTURES_ROOT = process.env.LYSARK_LECTURES_ROOT || join(ENGINE_ROOT, 'lectures')
const LECTURE = process.env.LYSARK_LECTURE || null
const COURSE_ROOT = process.env.LYSARK_COURSE_ROOT || ENGINE_ROOT

/**
 * The browser tab's icon (docs/logo.md): the logo, written into index.html as a
 * data: address. Vite would make a <link rel="icon" href> a file of its own next
 * to the page, which the one-file student build can't have.
 */
function favicon(): Plugin {
  return {
    name: 'lysark-favicon',
    transformIndexHtml(html) {
      const svg = readFileSync(join(ENGINE_ROOT, 'src', 'assets', 'brand', 'lysark-logo.svg'), 'utf8')
      const link = `<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(svg.trim())}" />`
      return html.replace(/<!--\s*lysark-favicon:[^>]*-->/, link)
    },
  }
}

/**
 * Size pass (spec §11): KaTeX ships every glyph as woff2 + woff + ttf, and the
 * offline build base64-inlines whatever the CSS references — so all three formats
 * would ride along, tripling the font payload. Every browser that can open the
 * deck supports woff2, so drop the woff/ttf fallbacks from each @font-face src
 * before Vite resolves the url()s (applies to all targets; harmless in dev).
 */
function katexWoff2Only(): Plugin {
  return {
    name: 'lysark-katex-woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('katex') || !id.endsWith('.css')) return null
      // Match the src value up to its terminator — `;` OR the `}` that closes an
      // @font-face (minified katex.min.css omits the trailing `;`). Excluding
      // `{}` from the value keeps the match inside one block, and re-emitting the
      // captured terminator preserves the block boundary. A bare `[^;]+;` here
      // swallows the `}` and merges every @font-face into one broken rule.
      const out = code.replace(/src:([^;{}]+)([;}])/g, (whole, list: string, term: string) => {
        const kept = list
          .split(',')
          .map((s) => s.trim())
          .filter((s) => /woff2/i.test(s))
        return kept.length > 0 ? `src:${kept.join(',')}${term}` : whole
      })
      return out === code ? null : { code: out, map: null }
    },
  }
}

// `lysark build` produces one self-contained HTML file per lecture, the student
// file (lysark-v2.md §2). vite-plugin-singlefile folds every JS/CSS chunk into
// one inline <script>/<style>, and KaTeX fonts inline as base64 data URIs, so
// the file has no runtime fetch or dynamic import (lysark-design.md §9).
//
// `--mode editor` builds the editor runtime instead (lysark-v2.md §5, step 3): a
// normal multi-file site, published at _lysark/editor/ on the course's Pages site
// and shown inside the VS Code extension's panel. It compiles lecture text in the
// browser (src/editor/deck-from-source.ts stands in for the generated deck), so it
// never goes into the student file.
export default defineConfig(({ command, mode }) => {
  const editor = mode === 'editor'
  return {
    root: ENGINE_ROOT,
    base: './',
    publicDir: false,
    cacheDir: join(COURSE_ROOT, 'node_modules', '.vite'),
    // the scene catalogue before the plugins that compile slides, which ask it (vite-plugin-scenes.ts);
    // `lysark/api` is this engine's own src/api.ts wherever the importer is (vite-plugin-api.ts, which
    // only sets config, so its place doesn't matter)
    plugins: editor
      ? [
          apiPlugin({ engineRoot: ENGINE_ROOT }),
          scenesPlugin({ engineRoot: ENGINE_ROOT, courseRoot: COURSE_ROOT }),
          sceneFilesPlugin({ courseRoot: COURSE_ROOT }),
          coursePlugin({ courseRoot: COURSE_ROOT, engineRoot: ENGINE_ROOT }),
          katexWoff2Only(),
        ]
      : [
          apiPlugin({ engineRoot: ENGINE_ROOT }),
          scenesPlugin({ engineRoot: ENGINE_ROOT, courseRoot: COURSE_ROOT }),
          sceneFilesPlugin({ courseRoot: COURSE_ROOT }),
          coursePlugin({ courseRoot: COURSE_ROOT, engineRoot: ENGINE_ROOT }),
          slidesPlugin({ courseRoot: COURSE_ROOT }),
          lecturePlugin({ engineRoot: ENGINE_ROOT, courseRoot: COURSE_ROOT, lecturesRoot: LECTURES_ROOT, lecture: LECTURE }),
          katexWoff2Only(),
          favicon(),
          ...(command === 'build'
            ? [viteSingleFile({ removeViteModuleLoader: true, useRecommendedBuildConfig: true })]
            : []),
        ],
    ...(editor
      ? {
          // the scene meshes make one large chunk; it loads once, from the course site
          build: { rollupOptions: { input: join(ENGINE_ROOT, 'editor.html') }, chunkSizeWarningLimit: 8000 },
        }
      : {}),
    // one three.js, the engine's, wherever the importer is: a course's scene that
    // imports three (or three/addons) itself gets the engine's copy, not one in the
    // course's own node_modules, which would make a second three.js whose objects
    // the engine's renderer doesn't know (docs/course-scenes.md)
    resolve: {
      dedupe: ['three'],
      ...(editor ? { alias: { 'virtual:lysark-deck': join(ENGINE_ROOT, 'src', 'editor', 'deck-from-source.ts') } } : {}),
    },
    // a course's scene code is made as the engine's own: TypeScript's class fields as JavaScript's
    // (useDefineForClassFields, as the engine's tsconfig.json says), whatever tsconfig.json the
    // course has or hasn't. Given as a string, so this transform reads no tsconfig.json for any
    // file: a course's, which extends lysark/tsconfig.course.json, is for type-checking only, and a
    // copy of a course without node_modules, where that can't be found, still builds. Loading this
    // file, esbuild still reads the tsconfig.json where lysark runs, but applies nothing from it
    // (docs/api.md, "How course code is type-checked")
    esbuild: { tsconfigRaw: JSON.stringify({ compilerOptions: { useDefineForClassFields: true } }) },
    // the engine runs from inside the course's node_modules, so its own source
    // isn't crawled for dependencies; list them so dev doesn't re-optimize mid-load
    // (the STL and GLB loaders are src/scene/models.ts's, which lysark/api hands out loadModel
    // from, so dev loads them with any code that imports the API)
    optimizeDeps: {
      include: [
        'three',
        'three/addons/controls/OrbitControls.js',
        'three/addons/loaders/ColladaLoader.js',
        'three/addons/loaders/GLTFLoader.js',
        'three/addons/loaders/STLLoader.js',
        'three/addons/utils/BufferGeometryUtils.js',
        'urdf-loader',
        'uplot',
      ],
    },
    // vitest: every test file starts with the scene catalogue filled (src/test-setup.ts), and the
    // engine's stylesheet reads as its text, for the tests that check a class has its CSS
    test: { setupFiles: [join(ENGINE_ROOT, 'src', 'test-setup.ts')], css: { include: [/\/src\/styles\.css(\?|$)/] } },
    server: {
      port: process.env.PORT ? Number(process.env.PORT) : 5173,
      strictPort: !!process.env.PORT,
      fs: { allow: [ENGINE_ROOT, LECTURES_ROOT, COURSE_ROOT] },
    },
  }
})
