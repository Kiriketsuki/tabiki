import { readdirSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Page, Route } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { build } from 'vite'

/** No server answers here. Playwright serves the files. */
export const SITE = 'https://tabiki.example'

const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
}

interface HeaderRule {
  readonly source: string
  readonly headers: readonly { readonly key: string; readonly value: string }[]
}

const { hosting } = JSON.parse(readFileSync('firebase.json', 'utf8')) as {
  hosting: { headers: readonly HeaderRule[] }
}
const HEADERS = Object.fromEntries(
  hosting.headers
    .filter((rule) => rule.source === '**')
    .flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])),
)

/** Builds the app with these settings, which the normal test build does not have. */
export async function buildSite(
  outDir: string,
  settings: Readonly<Record<string, string>>,
): Promise<void> {
  const before = { ...process.env }
  Object.assign(process.env, settings)
  try {
    await build({ logLevel: 'silent', build: { outDir } })
  } finally {
    for (const key of Object.keys(settings)) {
      if (before[key] === undefined) delete process.env[key]
      else process.env[key] = before[key]
    }
  }
}

/** Serves the built app with the headers of the live site. */
export function serveSite(route: Route, site: string): Promise<void> {
  const { pathname } = new URL(route.request().url())
  const file = extname(pathname) ? pathname : '/index.html'
  try {
    return route.fulfill({
      headers: { ...HEADERS, 'Content-Type': TYPES[extname(file)] ?? '' },
      body: readFileSync(join(site, file)),
    })
  } catch {
    return route.fulfill({ status: 404 })
  }
}

export async function importSample(page: Page): Promise<void> {
  const files = readdirSync(SAMPLE_DIR).map((name) => [
    name,
    strToU8(readFileSync(join(SAMPLE_DIR, name), 'utf8')),
  ])
  await page.goto(`${SITE}/import`)
  await page.getByRole('button', { name: 'File', exact: true }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'portugal-sample.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync(Object.fromEntries(files) as Record<string, Uint8Array>),
    ),
  })
  // The page also holds a disabled button with a similar name.
  for (const name of [/^next/i, /^import/i]) {
    await page.getByRole('button', { name, disabled: false }).last().click()
  }
  await page.waitForURL(/\/trips\/portugal/)
}
