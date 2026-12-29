import pluginVue from 'eslint-plugin-vue'
import vueTsEslintConfig from '@vue/eslint-config-typescript'
import prettierConfig from 'eslint-config-prettier'

export default [
  {
    name: 'app/files-to-lint',
    files: ['**/*.{ts,mts,tsx,vue}'],
  },
  {
    name: 'app/files-to-ignore',
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/node_modules/**',
      'android/**',
      'ios/**',
      'tests/app/stores/**',
      '.claude/**',
      '.gitnexus/**',
      'tests/steps/support/raw-require.cjs',
      '**/*.vue.js',
      '**/*.vue.d.ts',
      'playwright.config.ts',
      'src/**/*.js',
      'src/**/*.d.ts',
    ],
  },
  ...pluginVue.configs['flat/recommended'],
  ...vueTsEslintConfig({
    extends: ['recommendedTypeChecked'],
    rootDir: import.meta.dirname,
  }),
  {
    name: 'app/type-aware-parser',
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            '*.js',
            'tests/helpers/seeded-db-browser.js',
            'tests/app/android-signal-watch.js',
            'scripts/*.mjs',
            'public/boot.js',
          ],
          // The scripts are small and few, so more than eight of them cost no time.
          maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING: 16,
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    name: 'app/strict-rules',
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
    },
  },
  {
    name: 'app/test-overrides',
    files: ['tests/**/*.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      'vue/one-component-per-file': 'off',
    },
  },
  {
    name: 'app/vue-component-test-overrides',
    files: ['src/**/__tests__/**/*.ts'],
    rules: {
      'vue/one-component-per-file': 'off',
    },
  },
  prettierConfig,
]
