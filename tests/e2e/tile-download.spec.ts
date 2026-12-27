import { test, expect } from '@playwright/test'
import { build } from 'vite'

test('the browser sends only the origin for metadata, sizes and tiles', async ({
  page,
}) => {
  const bundle = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: 'src/domains/map/services/tile-download.ts',
        name: 'tiles',
        formats: ['iife'],
      },
    },
  })
  if (!Array.isArray(bundle)) throw new Error('Missing browser bundle')
  const refs: string[] = []
  await page.route('https://app.example/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html></html>' }),
  )
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    refs.push(route.request().headers().referer)
    const meta = route.request().url().endsWith('/planet')
    const body = meta
      ? JSON.stringify({
          tiles: [
            'https://tiles.openfreemap.org/planet/20261220_080001_pt/{z}/{x}/{y}.pbf',
          ],
        })
      : 'abc'
    return route.fulfill({
      headers: {
        'access-control-allow-origin': '*',
        'content-length': String(body.length),
      },
      body: route.request().method() === 'HEAD' ? undefined : body,
    })
  })
  await page.goto('https://app.example/trips/sample?query=private#details')
  await page.addScriptTag({ content: bundle[0].output[0].code })
  expect(refs).toEqual([])
  await page.evaluate("tiles.downloadTiles(['0/0/0'], () => {})")
  expect(refs).toEqual(Array<string>(3).fill('https://app.example/'))
})
