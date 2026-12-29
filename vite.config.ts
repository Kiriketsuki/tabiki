import { fileURLToPath, URL } from 'node:url'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import pdfjs from 'pdfjs-dist/package.json' with { type: 'json' }
import { defineConfig, type HtmlTagDescriptor, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { webLicences } from './scripts/web-licences'

// The page holds the secret of each shared trip. These lists name each service that
// the app uses, so that foreign code in the page cannot send a secret anywhere else.
const SERVICES = [
  'https://tiles.openfreemap.org',
  'https://overpass-api.de',
  'https://api.openrouteservice.org',
  'https://api.frankfurter.dev',
  'https://api.foursquare.com',
  'https://graph.mapillary.com',
  'https://firestore.googleapis.com',
  'https://identitytoolkit.googleapis.com',
  'https://securetoken.googleapis.com',
]

// Mapillary sends its photos from changing hosts of fbcdn.net.
const PHOTO_HOSTS = ['https://fastly.4sqi.net', 'https://*.fbcdn.net']

const contentPolicy = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${PHOTO_HOSTS.join(' ')}`,
  `connect-src 'self' ${SERVICES.join(' ')}`,
  "worker-src blob: 'self'",
  "font-src 'self' data:",
  "frame-src 'none'",
  "object-src 'none'",
  "form-action 'self'",
  "base-uri 'self'",
].join('; ')

const coopCoepHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  // CSP header supplements the meta tag in index.html — worker-src cannot be
  // set via <meta> tag so it must live here. firebase.json holds the same three
  // headers for the live site, and a unit test compares the two files.
  'Content-Security-Policy': contentPolicy,
}

/**
 * The address must be a bare origin, because the app compares it with its own. A wrong
 * value would send each group link to a page that does not exist.
 */
function moveTags(address: string | undefined): HtmlTagDescriptor[] {
  if (!address) return []
  const { protocol, origin } = new URL(address)
  if (protocol !== 'https:' || origin !== address)
    throw new Error(
      'VITE_NEW_ADDRESS must look like https://tabiki.app, with no slash at the end.',
    )
  return [
    {
      tag: 'meta',
      attrs: { name: 'tabiki-new-address', content: address },
      injectTo: 'head-prepend',
    },
  ]
}

let newAddress: string | undefined

function testTraces(): Plugin {
  let measured = false
  return {
    name: 'test-traces',
    apply: 'build',
    enforce: 'pre',
    config(_, { mode }) {
      measured = mode === 'measure'
      if (measured) {
        return {
          build: { outDir: 'out/measure' },
          resolve: {
            alias: [
              {
                find: /^@\/shared\/measure$/,
                replacement: resolve('tests/measure/browser.ts'),
              },
            ],
          },
        }
      }
    },
    // Vue hashes the whole source to name a style. Remove trace lines before that hash.
    transform(source, id) {
      if (measured || !/\.(ts|vue)$/.test(id)) return
      if (!source.includes("from '@/shared/measure'")) return
      const code = source
        .replace(/^\/\/ #measure\r?\n[\s\S]*?^\/\/ #end-measure\r?\n/gm, '')
        .replace(/^.* \/\/ @measure\r?\n/gm, '')
      if (
        /\/\/ (?:#(?:end-)?|@)measure\b/.test(code) ||
        code.includes("from '@/shared/measure'")
      )
        this.error('An incomplete test trace remains in ' + id)
      return { code, map: null }
    },
    generateBundle(_, bundle) {
      const modules = Object.values(bundle).flatMap((file) =>
        file.type === 'chunk' ? Object.keys(file.modules) : [],
      )
      if (!measured && modules.some((id) => id.includes('/@opentelemetry/')))
        this.error('The normal build must exclude OpenTelemetry.')
      if (
        measured &&
        !modules.some((id) =>
          id.includes('/@opentelemetry/exporter-trace-otlp-http/'),
        )
      )
        this.error('The test build needs the trace exporter.')
    },
  }
}

/** The line between the parts of Tabiki and the worker of Workbox. */
const WORKER_STARTS = '// workbox'
const PDF_VIEWER = /^assets\/pdf\.(?:worker\.)?min-[\w-]+\.mjs$/
const PLANNER_ROOTS = [
  '/src/domains/trip/places/places.txt?raw',
  '/src/domains/trip-data/views/ImportView.vue',
  '/src/domains/sharing/views/ShareView.vue',
  '/src/domains/trip-data/services/backup-service.ts',
  '/src/domains/trip/services/open-example.ts',
  '/src/domains/trip-data/components/MoveIn.vue',
  '/src/domains/trip-data/components/RestoredTrips.vue',
] as const

interface BundledChunk {
  readonly type: 'chunk'
  readonly fileName: string
  readonly isEntry: boolean
  readonly facadeModuleId: string | null
  readonly moduleIds: readonly string[]
  readonly imports: readonly string[]
  readonly dynamicImports: readonly string[]
  readonly viteMetadata?: {
    readonly importedCss: ReadonlySet<string>
    readonly importedAssets: ReadonlySet<string>
  }
}

const normalizeModuleId = (id: string): string => id.replace(/\\/g, '/')

function isPlannerRoot(chunk: BundledChunk): boolean {
  const facade = chunk.facadeModuleId
    ? normalizeModuleId(chunk.facadeModuleId)
    : ''
  if (PLANNER_ROOTS.some((root) => facade.endsWith(root))) return true
  return chunk.moduleIds.some((id) =>
    normalizeModuleId(id).endsWith('/src/domains/trip/places/places.txt?raw'),
  )
}

/**
 * Splits Rollup chunks into core offline files and planner-only files.
 * Core follows every static import unconditionally and stops at planner roots
 * on dynamic imports, so no core screen can ever miss a static dependency.
 */
function collectPlannerFiles(bundle: Record<string, unknown>): Set<string> {
  const chunks = new Map<string, BundledChunk>()
  for (const item of Object.values(bundle)) {
    if (
      item &&
      typeof item === 'object' &&
      (item as { type?: unknown }).type === 'chunk'
    ) {
      const chunk = item as BundledChunk
      chunks.set(chunk.fileName, chunk)
    }
  }

  const plannerRoots = new Set<string>()
  for (const chunk of chunks.values()) {
    if (isPlannerRoot(chunk)) plannerRoots.add(chunk.fileName)
  }

  const coreFiles = new Set<string>()
  const coreVisited = new Set<string>()
  const coreQueue = [...chunks.values()]
    .filter((chunk) => chunk.isEntry)
    .map((chunk) => chunk.fileName)

  while (coreQueue.length > 0) {
    const name = coreQueue.pop()!
    if (coreVisited.has(name)) continue
    coreVisited.add(name)
    coreFiles.add(name)
    const chunk = chunks.get(name)
    if (!chunk) continue
    for (const css of chunk.viteMetadata?.importedCss ?? []) coreFiles.add(css)
    for (const asset of chunk.viteMetadata?.importedAssets ?? [])
      coreFiles.add(asset)
    for (const dep of chunk.imports) coreQueue.push(dep)
    for (const dep of chunk.dynamicImports) {
      if (!plannerRoots.has(dep)) coreQueue.push(dep)
    }
  }

  const plannerFiles = new Set<string>()
  const plannerVisited = new Set<string>()
  const plannerQueue = [...plannerRoots]
  while (plannerQueue.length > 0) {
    const name = plannerQueue.pop()!
    if (plannerVisited.has(name) || coreFiles.has(name)) continue
    plannerVisited.add(name)
    plannerFiles.add(name)
    const chunk = chunks.get(name)
    if (!chunk) continue
    for (const css of chunk.viteMetadata?.importedCss ?? []) {
      if (!coreFiles.has(css)) plannerFiles.add(css)
    }
    for (const dep of chunk.imports) plannerQueue.push(dep)
    for (const dep of chunk.dynamicImports) plannerQueue.push(dep)
  }

  return plannerFiles
}

let currentPlannerFiles = new Set<string>()

/**
 * Puts the functions that an old browser lacks at the top of both viewer files. The rest
 * of the files stays as it came.
 */
function pdfViewerFiles(): Plugin {
  return {
    name: 'pdf-viewer-files',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const [, path, name] =
        /^(.*\/(pdf\.(?:worker\.)?min\.mjs))\?url$/.exec(id) ?? []
      if (!path) return undefined
      const functions = new URL(
        './src/shared/young-functions.js',
        import.meta.url,
      )
      this.addWatchFile(fileURLToPath(functions))
      const file = this.emitFile({
        type: 'asset',
        name,
        source: `${readFileSync(functions, 'utf8')}\n${readFileSync(path, 'utf8')}`,
      })
      return `export default new URL(import.meta.ROLLUP_FILE_URL_${file}).pathname`
    },
  }
}

/** The text of a part of the offline worker, with its open values. */
function workerPart(name: string, values: Record<string, unknown>): string {
  const path = new URL(`./src/shared/${name}.js`, import.meta.url)
  return Object.entries(values).reduce(
    (text, [key, value]) => text.replace(key, JSON.stringify(value)),
    readFileSync(path, 'utf8'),
  )
}

/**
 * Puts the parts of Tabiki at the top of the offline worker. They must be in the same
 * file. A browser can keep an old copy of a second file, and a new version then starts
 * with the viewer of the version before.
 */
function workerParts(): Plugin {
  let folder = ''
  let files: string[] = []
  return {
    name: 'worker-parts',
    apply: 'build',
    enforce: 'post',
    configResolved({ root, build }) {
      folder = resolve(root, build.outDir)
    },
    writeBundle(_options, bundle) {
      files = Object.keys(bundle).filter((name) => PDF_VIEWER.test(name))
      currentPlannerFiles = collectPlannerFiles(bundle)
    },
    closeBundle: {
      sequential: true,
      order: 'post',
      handler(error?: Error) {
        // A build that broke before must show its own error.
        if (error) return
        if (files.length !== 2)
          throw new Error(`The PDF viewer has two files, not ${files.length}.`)
        if (currentPlannerFiles.size === 0)
          throw new Error('The planner-only file list must not be empty.')
        const page = readFileSync(resolve(folder, 'index.html'), 'utf8')
        const [, entry] =
          /<script type="module"[^>]* src="([^"]+)"/.exec(page) ?? []
        if (!entry) throw new Error('The page has no start file.')
        const parts = [
          workerPart('offline-files-worker', { __ENTRY__: entry }),
          workerPart('pdf-viewer-worker', {
            __VIEWER_FILES__: files.map((name) => `/${name}`),
          }),
          workerPart('planner-files-worker', {
            __PLANNER_FILES__: [...currentPlannerFiles]
              .sort()
              .map((name) => `/${name}`),
          }),
        ].join('\n')
        const path = resolve(folder, 'sw.js')
        const worker = readFileSync(path, 'utf8')
        // See inlineWorkboxRuntime below. A worker of two files can lose its code.
        if (worker.includes('importScripts'))
          throw new Error('The offline worker must be one file.')
        // The names inside these parts must not meet the names of the worker. A plain
        // block is not enough: in Safari 16.4, its functions do not see its constants.
        writeFileSync(
          path,
          `;(() => {\n${parts}})();\n${WORKER_STARTS}\n${worker}`,
        )
      },
    },
  }
}

export default defineConfig({
  plugins: [
    testTraces(),
    vue(),
    tailwindcss(),
    {
      // docs/hosting.md says how the move to a new address works.
      name: 'new-address',
      configResolved({ env }) {
        newAddress = env.VITE_NEW_ADDRESS as string | undefined
      },
      transformIndexHtml: () => moveTags(newAddress?.trim()),
    },
    {
      name: 'ticket-resources',
      apply: 'build',
      generateBundle() {
        // Keep the resource names that PDF.js requests, along with their licenses.
        for (const folder of ['cmaps', 'standard_fonts', 'wasm']) {
          const dir = new URL(
            `./node_modules/pdfjs-dist/${folder}/`,
            import.meta.url,
          )
          for (const name of readdirSync(dir)) {
            if (
              folder === 'wasm' &&
              !/^(?:LICENSE_(?:PDFJS_)?(?:JBIG2|OPENJPEG)|(?:jbig2|openjpeg)\.wasm)$/.test(
                name,
              )
            )
              continue
            this.emitFile({
              type: 'asset',
              fileName: `assets/pdfjs/${pdfjs.version}/${folder}/${name}`,
              source: readFileSync(new URL(name, dir)),
            })
          }
        }
      },
    },
    {
      // Firebase sends each compressed file of a type that it does not know as
      // text/html. The browser tests use this server, so it does the same.
      name: 'firebase-font-maps',
      configurePreviewServer({ config, middlewares }) {
        middlewares.use((request, response, next) => {
          const path = new URL(request.url ?? '/', 'http://localhost').pathname
          const file = resolve(config.root, config.build.outDir, `.${path}`)
          if (!/^\/assets\/pdfjs\/[\w./-]+\.bcmap$/.test(path)) return next()
          if (!existsSync(file)) return next()
          response.setHeader('Content-Type', 'text/html; charset=UTF-8')
          response.setHeader('Content-Encoding', 'gzip')
          response.end(gzipSync(readFileSync(file)))
        })
      },
    },
    VitePWA({
      registerType: 'prompt',
      // The startup check registers the worker and watches it for updates.
      injectRegister: false,
      includeAssets: ['favicon.ico', 'source-sans-license.txt'],
      manifest: {
        name: 'Tabiki',
        short_name: 'Tabiki',
        description: 'Your offline-first trip planning companion',
        theme_color: '#f8f3e4',
        background_color: '#f8f3e4',
        display: 'standalone',
        orientation: 'portrait-primary',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // The worker is one file. With a second file, a signal that goes away between
        // the two installs a worker without any code. It never starts, and the browser
        // does not load it again, because the first file stays the same.
        inlineWorkboxRuntime: true,
        // The PDF viewer comes with the first PDF. See pdf-viewer-worker.js.
        globIgnores: ['assets/pdfjs/**', 'assets/pdf.*min-*.mjs'],
        // Planner-only chunks come with the first own trip. See planner-files-worker.js.
        manifestTransforms: [
          (entries) => ({
            manifest: entries.filter(
              (entry) => !currentPlannerFiles.has(entry.url.replace(/^\//, '')),
            ),
          }),
        ],
        // Each browser that can run Tabiki reads woff2, so nobody needs the woff files.
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff2,wasm}'],
        runtimeCaching: [
          {
            // A window of the version before can still open a page of that version. The
            // server does not have its file any more, but the phone has it.
            urlPattern: ({ sameOrigin, url }) =>
              sameOrigin && /^\/assets\/[^/]+$/.test(url.pathname),
            handler: async ({ request }) =>
              (await caches.match(request.url)) ?? fetch(request),
          },
        ],
      },
    }),
    pdfViewerFiles(),
    webLicences(),
    workerParts(),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['wa-sqlite'],
  },
  server: {
    headers: coopCoepHeaders,
  },
  preview: {
    headers: coopCoepHeaders,
  },
})
