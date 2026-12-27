/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ORS_API_KEY?: string
  readonly VITE_PMTILES_URL?: string
  readonly VITE_FSQ_API_KEY?: string
  readonly VITE_MAPILLARY_TOKEN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

// Vue SFC shim — allows plain tsc to resolve *.vue imports.
// vue-tsc provides real type information; this shim prevents TS2307 errors.
declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  // The two `any` cover what a component exposes to its parent and to a test.
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const component: DefineComponent<Record<string, unknown>, any, any>
  /* eslint-enable @typescript-eslint/no-explicit-any */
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
