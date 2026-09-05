import { resolve } from 'node:path'

export default {
  requireModule: [resolve('tests/steps/support/raw-require.cjs'), 'tsx'],
  require: [
    'tests/steps/support/world.ts',
    'tests/steps/support/hooks.ts',
    'tests/steps/**/*.steps.ts',
  ],
  paths: ['features/**/*.feature'],
  tags: 'not @legacy',
  format: ['progress-bar'],
  formatOptions: { snippetInterface: 'async-await' },
}
