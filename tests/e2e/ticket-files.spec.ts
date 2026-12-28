import { expect, test } from '@playwright/test'
import { bundlePage } from '../app/database/bundle'
import { FILE_RULES } from '../app/database/file-rules'

test('the store of the browser keeps each ticket as the phone does', async ({
  page,
}) => {
  const code = await bundlePage('tests/app/database/browser-files.ts')
  await page.goto('/source-sans-license.txt')
  const kept = await page.evaluate<string[]>(`${code}\ndatabaseTest.kept`)
  expect(kept).toEqual(FILE_RULES.map(({ name }) => name))
})
