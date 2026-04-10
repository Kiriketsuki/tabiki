import { loadConfiguration, runCucumber } from '@cucumber/cucumber/api'

async function main(): Promise<void> {
  const featurePaths = process.argv.slice(2)
  const { runConfiguration } = await loadConfiguration({
    file: false,
    provided: {
      paths: featurePaths.length > 0 ? featurePaths : ['features/**/*.feature'],
      require: [
        'tests/steps/support/world.ts',
        'tests/steps/support/hooks.ts',
        'tests/steps/**/*.steps.ts',
      ],
      requireModule: ['tsx'],
      format: ['progress-bar'],
      formatOptions: {
        snippetInterface: 'async-await',
      },
    },
  })

  const result = await runCucumber(runConfiguration)
  process.exit(result.success ? 0 : 1)
}

void main()
