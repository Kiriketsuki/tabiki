import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      globals: true,
      environment: 'jsdom',
      include: [
        'src/**/*.{test,spec}.ts',
        'tests/integration/**/*.ts',
        'tests/unit/**/*.ts',
        'tests/component/**/*.ts',
      ],
      coverage: {
        provider: 'v8',
        reporter: ['text', 'lcov'],
        // NOTE: Vue SFCs are intentionally excluded from coverage instrumentation.
        // Expand to ['src/**/*.ts', 'src/**/*.vue'] in Epic 1 when component tests are added.
        include: ['src/**/*.ts'],
        thresholds: {
          lines: 80,
          branches: 80,
          functions: 80,
          statements: 80,
        },
      },
      alias: {
        '@test': fileURLToPath(new URL('./tests', import.meta.url)),
      },
    },
  }),
)
