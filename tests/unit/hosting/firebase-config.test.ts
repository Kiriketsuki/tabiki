// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import viteConfig from '../../../vite.config'

interface HeaderRule {
  source: string
  headers: { key: string; value: string }[]
}

interface FirebaseConfig {
  hosting: {
    public: string
    headers: HeaderRule[]
    rewrites: { source: string; destination: string }[]
  }
}

const { hosting } = JSON.parse(
  readFileSync(new URL('../../../firebase.json', import.meta.url), 'utf8'),
) as FirebaseConfig

const headersFor = (source: string): Record<string, string> =>
  Object.fromEntries(
    hosting.headers
      .filter((rule) => rule.source === source)
      .flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])),
  )

describe('firebase.json', () => {
  it('sends the same security headers as vite.config.ts on every path', () => {
    const security = Object.fromEntries(
      Object.entries(headersFor('**')).filter(
        ([key]) => key !== 'Cache-Control',
      ),
    )

    expect(Object.keys(security)).toHaveLength(3)
    expect(security).toEqual(viteConfig.server?.headers)
    expect(security).toEqual(viteConfig.preview?.headers)
  })

  it('sets a security header in one rule only', () => {
    const otherKeys = hosting.headers
      .filter((rule) => rule.source !== '**')
      .flatMap((rule) => rule.headers.map(({ key }) => key))

    expect(new Set(otherKeys)).toEqual(new Set(['Cache-Control']))
  })

  it('keeps only the files with a hash in the name for a long time', () => {
    // Firebase applies the rules in order, so the general rule must come first.
    expect(hosting.headers.map((rule) => rule.source)).toEqual([
      '**',
      '/assets/**',
    ])
    expect(headersFor('**')['Cache-Control']).toBe('no-cache')
    expect(headersFor('/assets/**')['Cache-Control']).toBe(
      'public, max-age=31536000, immutable',
    )
  })

  it('sends app paths to index.html, but not a missing asset', () => {
    expect(hosting.public).toBe('dist')
    expect(hosting.rewrites).toEqual([
      { source: '!/assets/**', destination: '/index.html' },
    ])
  })
})
