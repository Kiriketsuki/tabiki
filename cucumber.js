export default {
  requireModule: ['tsx'],
  require: ['tests/steps/**/*.ts'],
  paths: ['features/**/*.feature'],
  format: ['progress-bar'],
  formatOptions: { snippetInterface: 'async-await' },
}
