// @vitest-environment node
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cacheKey } from '@/shared/cache-key'

describe('Issue 452 & 644: planner-files and load-places cacheKey', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.resetModules()
  })

  function setupPhone(failure?: 'read' | 'write') {
    vi.stubGlobal('location', new URL('capacitor://localhost/'))
    vi.stubGlobal('navigator', { languages: ['de-DE'] })
    const fetchFile = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(readFileSync('public/places/de.txt', 'utf8')),
      )
    vi.stubGlobal('fetch', fetchFile)
    const kept = new Map<string, Response>()
    const refuse = () => Promise.reject(new Error('The cache is unavailable.'))
    vi.stubGlobal('caches', {
      open: () =>
        Promise.resolve({
          match: (key: string) =>
            failure === 'read'
              ? refuse()
              : Promise.resolve(kept.get(key)?.clone()),
          put: (key: string, answer: Response) => {
            if (failure === 'write') return refuse()
            const url = new URL(key, location.href)
            if (!['http:', 'https:'].includes(url.protocol))
              return Promise.reject(
                new TypeError('The cache needs a web address.'),
              )
            kept.set(key, answer)
            return Promise.resolve()
          },
        }),
    })
    return fetchFile
  }

  async function findLisbon() {
    const { loadPlaces } = await import('@/domains/trip/places/load-places')
    const list = await loadPlaces()
    await vi.waitFor(() => {
      expect(list.search('Lissabon')[0]).toMatchObject({
        alias: 'Lissabon',
        place: { name: 'Lisbon', country: 'PT' },
      })
    })
  }

  it('finds Lissabon on capacitor:// and reuses cached names on next start', async () => {
    const fetchFile = setupPhone()
    await findLisbon()
    vi.resetModules()
    await findLisbon()
    expect(fetchFile).toHaveBeenCalledOnce()
    expect(fetchFile).toHaveBeenCalledWith('/places/de.txt')
  })

  it.each(['read', 'write'] as const)(
    'still loads localized place names when cache %s fails',
    async (failure) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {})
      setupPhone(failure)
      await findLisbon()
      expect(log).toHaveBeenCalledOnce()
    },
  )

  it('uses a web URL via cacheKey for the planner marker', () => {
    vi.stubGlobal('location', new URL('capacitor://localhost/'))
    expect(cacheKey('/__tabiki-planner__')).toBe(
      'https://tabiki.local/__tabiki-planner__',
    )
  })

  it('checks both active and waiting workers via reply ports and blocks activation when a waiting file fails', async () => {
    vi.stubEnv('DEV', false)
    vi.stubGlobal('location', new URL('https://tabiki.app/'))
    const store = new Map<string, Map<string, Response>>()
    const openCache = (name: string) => {
      let bucket = store.get(name)
      if (!bucket) {
        bucket = new Map()
        store.set(name, bucket)
      }
      return Promise.resolve({
        match: (key: string) => Promise.resolve(bucket.get(key)?.clone()),
        put: (key: string, value: Response) => {
          bucket.set(key, value)
          return Promise.resolve()
        },
        keys: () =>
          Promise.resolve(
            [...bucket.keys()].map((url) => ({
              url: new URL(url, 'https://tabiki.app').href,
            })),
          ),
      })
    }
    vi.stubGlobal('caches', {
      open: openCache,
      keys: () => Promise.resolve([...store.keys()]),
    })

    const v1Files = [
      '/assets/places-v1.js',
      '/assets/ImportView-v1.js',
      '/assets/backup-service-v1.js',
    ]
    const v2Files = [
      '/assets/places-v2.js',
      '/assets/ImportView-v2.js',
      '/assets/backup-service-v2.js',
    ]
    let v2BackupAvailable = false

    const makeFakeWorker = (files: readonly string[]) =>
      ({
        postMessage(
          data: { type?: string },
          transfer?: readonly MessagePort[],
        ) {
          const port = transfer?.[0]
          void (async () => {
            try {
              const cache = await openCache('tabiki-planner-files')
              for (const file of files) {
                if (file.includes('backup-service-v2') && !v2BackupAvailable) {
                  throw new Error('network failed')
                }
                await cache.put(file, new Response('export {}'))
              }
              port?.postMessage({ ok: true })
            } catch {
              port?.postMessage({ ok: false })
            }
          })()
        },
      }) as unknown as ServiceWorker

    const activeWorker = makeFakeWorker(v1Files)
    const waitingWorker = makeFakeWorker(v2Files)
    vi.stubGlobal('navigator', {
      serviceWorker: {
        controller: activeWorker,
        getRegistration: () =>
          Promise.resolve({
            active: activeWorker,
            waiting: waitingWorker,
            installing: null,
          }),
      },
    })

    const { keepPlannerFiles, ensureWorkerPlannerFiles } =
      await import('@/shared/planner-files')

    // Reader starts their first trip while V2 waits; V2's backup file fails.
    expect(await keepPlannerFiles()).toBe(false)
    // Waiting worker must not activate with only 2 of 3 files.
    expect(await ensureWorkerPlannerFiles(waitingWorker)).toBe(false)

    // Once V2's third file becomes available, activation succeeds with all 3 files.
    v2BackupAvailable = true
    expect(await ensureWorkerPlannerFiles(waitingWorker)).toBe(true)
    const plannerCache = store.get('tabiki-planner-files')
    expect(plannerCache).toBeDefined()
    for (const file of v2Files) {
      expect(plannerCache?.has(file)).toBe(true)
    }
  })
})
