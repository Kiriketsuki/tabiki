import { build } from 'vite'

/** Puts the page of the test and all its parts into one text. */
export async function bundlePage(
  entry = 'tests/app/database/page.ts',
): Promise<string> {
  const result = await build({
    configFile: false,
    logLevel: 'warn',
    resolve: { alias: { '@': `${process.cwd()}/src` } },
    build: {
      write: false,
      lib: {
        entry,
        formats: ['iife'],
        name: 'databaseTest',
      },
    },
  })
  const [bundle] = [result].flat()
  if (!bundle || !('output' in bundle)) throw new Error('Vite made no page.')
  return bundle.output[0].code
}
