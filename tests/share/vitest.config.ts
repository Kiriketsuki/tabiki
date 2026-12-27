import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// These tests need the Firebase emulators. `npm run test:share` starts them.
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../src', import.meta.url)),
      '@test': fileURLToPath(new URL('..', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/share/**/*.test.ts'],
    testTimeout: 20_000,
    fileParallelism: false,
  },
})
