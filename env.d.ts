/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ORS_API_KEY?: string
  readonly VITE_PMTILES_URL?: string
  readonly VITE_FSQ_API_KEY?: string
  readonly VITE_MAPILLARY_TOKEN?: string
  readonly VITE_WALK_SERVER?: string
  readonly VITE_PLACE_SERVER?: string
  readonly VITE_CONTACT?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

// Vue SFC shim — allows plain tsc to resolve *.vue imports.
// vue-tsc provides real type information; this shim prevents TS2307 errors.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>>
  export default component
}

// wa-sqlite ships example VFS implementations without TypeScript declarations.
// These declarations silence TS7016 while keeping strict mode enabled.
declare module 'wa-sqlite/src/examples/OriginPrivateFileSystemVFS.js' {
  export class OriginPrivateFileSystemVFS {
    get name(): string
    close(): Promise<void>
  }
}

declare module 'wa-sqlite/dist/wa-sqlite-async.mjs' {
  // Returns the Emscripten module that wa-sqlite wraps.
  const factory: () => Promise<unknown>
  export default factory
}
