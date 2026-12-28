import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { blockFunctions } from '@test/helpers/block-functions'

/**
 * The first visit loads all these files, often on mobile data in another country.
 * A larger limit is a decision, so say in the pull request what the person gets for it.
 * Issue 533 added 245 KB for the list of 20,000 places. With it, "New trip" finds its goal
 * without a signal, also on the phone of a friend.
 */
const LIMIT_KB = 1845

function offlineFiles() {
  const worker = readFileSync('dist/sw.js', 'utf8')
  const names = [...worker.matchAll(/url:\s*"([^"]+)"/g)].map(
    ([, name]) => name,
  )
  return [...new Set(names)].map((name) => {
    const bytes = readFileSync(`dist/${name}`)
    return {
      name,
      kilobytes: gzipSync(bytes).length / 1000,
      content: createHash('sha256').update(bytes).digest('hex'),
    }
  })
}

// No browser of Playwright shows this fault, so this test reads the built files. With it,
// the worker never installs in Safari 16.4, and Tabiki does not start in flight mode.
test('Issue 521: no classic script has a function in a block', () => {
  expect(blockFunctions('{ const A = 1; function f() { return A } }')).toEqual([
    'f',
  ])
  expect(blockFunctions('if (x) { async function g() {} }')).toEqual(['g'])
  expect(
    blockFunctions('(() => { { function h() {} } })(); function i() {}'),
  ).toEqual([])

  const page = readFileSync('dist/index.html', 'utf8')
  const scripts = [...page.matchAll(/<script(?![^>]*type="module")[^>]*>/g)]
  const names = scripts.map(([tag]) => /src="\/([^"]+)"/.exec(tag)?.[1])
  expect(names).toEqual(['boot.js'])
  for (const name of ['sw.js', 'boot.js']) {
    const code = readFileSync(`dist/${name}`, 'utf8')
    expect(blockFunctions(code), name).toEqual([])
  }
})

test('the offline copy stays small and holds each file once', () => {
  const files = offlineFiles()
  const largest = files
    .toSorted((a, b) => b.kilobytes - a.kilobytes)
    .slice(0, 8)
    .map(({ name, kilobytes }) => `${Math.round(kilobytes)} KB ${name}`)
  const total = files.reduce((sum, { kilobytes }) => sum + kilobytes, 0)
  expect(total, `The largest files:\n${largest.join('\n')}`).toBeLessThan(
    LIMIT_KB,
  )

  const names = new Map<string, string[]>()
  for (const { content, name } of files) {
    names.set(content, [...(names.get(content) ?? []), name])
  }
  expect([...names.values()].filter((same) => same.length > 1)).toEqual([])
})

test('the offline copy holds what a start without a signal needs', () => {
  const names = offlineFiles().map(({ name }) => name)
  for (const needed of [
    /^index\.html$/,
    /wa-sqlite-async.*\.wasm$/,
    /source-sans-3-latin-400-normal.*\.woff2$/,
    /source-sans-3-latin-600-normal.*\.woff2$/,
    /tabiki-hand\.woff2$/,
  ]) {
    expect(names).toContainEqual(expect.stringMatching(needed))
  }
  // The viewer comes with the first PDF. A friend with a shared trip never has one.
  expect(names.filter((name) => /\.woff$|pdf.*min.*\.mjs$/.test(name))).toEqual(
    [],
  )
})

test('a start without a signal has its database and its fonts', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  const later = await context.newPage()
  await later.goto('/')
  await expect(later.getByText('No trips yet')).toBeVisible()
  const fonts = await later.evaluate(async () => {
    const names = ['400 16px "Source Sans 3"', '600 16px "Source Sans 3"']
    const found = await Promise.all(
      [...names, '400 16px "Tabiki Hand"'].map((name) =>
        document.fonts.load(name, 'Trip'),
      ),
    )
    return found.map((faces) => faces.map(({ status }) => status))
  })
  expect(fonts).toEqual([['loaded'], ['loaded'], ['loaded']])
})
