// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FirebaseShareStore } from '@/domains/sharing/services/firebase-share-store'
import { ShareStoreError } from '@/domains/sharing/services/share-store'

// tests/share holds the tests against the emulators. The cases here need answers
// that the emulators do not give.

const ID = 'a'.repeat(32)
const SESSION = {
  plannerId: 'planner',
  email: 'a@example.com',
  refreshToken: 'refresh-1',
  signInId: 'sign-in-1',
}
const STOP = { version: 2, state: 'stopped' } as const
const HOUR_MS = 3_600_000

const HOTEL_PAGE = '<html>Sign in to the hotel network</html>'

const answer = (
  status: number,
  body: unknown = status === 200 ? {} : { error: { code: status } },
): Response =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
  })

const token = (id: string, refresh = SESSION.refreshToken): Response =>
  answer(200, {
    user_id: 'planner',
    id_token: id,
    refresh_token: refresh,
    expires_in: '3600',
  })

const head = (version: number, state: string): Response =>
  answer(200, {
    name: 'share',
    fields: {
      v: { integerValue: String(version) },
      state: { stringValue: state },
    },
  })

const stored = (version: number, bytes: number[]): Response =>
  answer(200, {
    fields: {
      v: { integerValue: String(version) },
      state: { stringValue: 'live' },
      body: { bytesValue: Buffer.from(bytes).toString('base64') },
    },
  })

function setup(...answers: (Response | Error)[]) {
  const queue = [...answers]
  const clock = { now: 0 }
  const fetchImpl = vi.fn<typeof fetch>(() => {
    const next = queue.shift()
    if (!next) throw new Error('The test expects no more requests')
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
  })
  const store = new FirebaseShareStore({
    projectId: 'demo-tabiki',
    apiKey: 'made-up-key',
    fetchImpl,
    now: () => clock.now,
  })
  const urls = () => fetchImpl.mock.calls.map(([url]) => url as string)
  const bearer = (call: number) =>
    new Headers(fetchImpl.mock.calls[call][1]?.headers).get('Authorization')
  return { store, fetchImpl, clock, urls, bearer }
}

const reasonOf = async (work: Promise<unknown>): Promise<string> => {
  const error: unknown = await work.then(
    () => undefined,
    (caught: unknown) => caught,
  )
  expect(error).toBeInstanceOf(ShareStoreError)
  return (error as ShareStoreError).reason
}

afterEach(() => vi.unstubAllGlobals())

describe('FirebaseShareStore', () => {
  describe('check and get', () => {
    it('asks only for the version and the state, with no sign-in', async () => {
      const { store, urls, bearer, fetchImpl } = setup(
        answer(200, {
          fields: { v: { integerValue: '7' }, state: { stringValue: 'live' } },
        }),
      )
      expect(await store.check(ID)).toEqual({ version: 7, state: 'live' })
      expect(urls()).toEqual([
        `https://firestore.googleapis.com/v1/projects/demo-tabiki/databases/(default)/documents/shares/${ID}?mask.fieldPaths=v&mask.fieldPaths=state`,
      ])
      expect(bearer(0)).toBeNull()
      expect(fetchImpl.mock.calls[0][1]?.cache).toBe('no-store')
    })

    it.each([403, 429, 500, 503])(
      'does not take the status %i for a missing share',
      async (status) => {
        const { store } = setup(answer(status), answer(status))
        expect(await reasonOf(store.check(ID))).toBe('unavailable')
        expect(await reasonOf(store.get(ID))).toBe('unavailable')
      },
    )

    it.each([
      ['a login page of a hotel network', '<html>Sign in</html>'],
      ['no fields', {}],
      ['no version', { fields: { state: { stringValue: 'stopped' } } }],
      [
        'an unknown state',
        {
          fields: { v: { integerValue: '1' }, state: { stringValue: 'gone' } },
        },
      ],
    ])('does not trust an answer with %s', async (_, body) => {
      const { store } = setup(answer(200, body))
      expect(await reasonOf(store.check(ID))).toBe('unavailable')
    })

    it('does not take a live share with no body', async () => {
      const { store } = setup(
        answer(200, {
          fields: { v: { integerValue: '1' }, state: { stringValue: 'live' } },
        }),
      )
      expect(await reasonOf(store.get(ID))).toBe('unavailable')
    })

    it('says when there is no signal', async () => {
      const { store } = setup(new TypeError('Failed to fetch'))
      expect(await reasonOf(store.check(ID))).toBe('offline')
    })

    it('calls the browser fetch as a plain function', async () => {
      const contexts: unknown[] = []
      vi.stubGlobal('fetch', function (this: unknown) {
        contexts.push(this)
        return Promise.resolve(answer(404))
      })
      const store = new FirebaseShareStore({ projectId: 'p', apiKey: 'k' })
      expect(await store.check(ID)).toBeNull()
      expect(contexts).toEqual([globalThis])
    })
  })

  describe('sign-in', () => {
    it.each([
      [
        400,
        { error: { code: 400, message: 'INVALID_LOGIN_CREDENTIALS' } },
        'wrong-password',
      ],
      [
        400,
        { error: { code: 400, message: 'TOO_MANY_ATTEMPTS_TRY_LATER : wait' } },
        'unavailable',
      ],
      [400, 'no JSON', 'unavailable'],
      [503, {}, 'unavailable'],
      [200, {}, 'unavailable'],
    ])(
      'turns the status %i with %o into a reason',
      async (status, body, reason) => {
        const { store } = setup(answer(status, body))
        expect(await reasonOf(store.signIn('a@example.com', 'x'))).toBe(reason)
      },
    )

    it('gives two sign-ins with the same token two names', async () => {
      const body = { localId: 'p', idToken: 'i', refreshToken: 'same' }
      const { store } = setup(answer(200, body), answer(200, body))
      const first = await store.signIn('a@example.com', 'x')
      const second = await store.signIn('a@example.com', 'x')
      expect(second.refreshToken).toBe(first.refreshToken)
      expect(second.signInId).not.toBe(first.signInId)
    })

    it('puts the password in no address and no error', async () => {
      const { store, urls } = setup(answer(400, {}))
      const error: unknown = await store
        .signIn('a@example.com', 'my-password')
        .catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(ShareStoreError)
      expect(urls().join() + (error as Error).message).not.toContain(
        'my-password',
      )
    })
  })

  describe('put', () => {
    it('uses one token for an hour and then gets a new one', async () => {
      const { store, clock, bearer, urls } = setup(
        token('id-1'),
        head(2, 'stopped'),
        head(2, 'stopped'),
        token('id-2'),
        head(2, 'stopped'),
      )
      await store.put(SESSION, ID, STOP)
      await store.put(SESSION, ID, STOP)
      clock.now = HOUR_MS - 1000
      await store.put(SESSION, ID, STOP)
      expect([bearer(1), bearer(2), bearer(4)]).toEqual([
        'Bearer id-1',
        'Bearer id-1',
        'Bearer id-2',
      ])
      expect(urls().filter((url) => url.includes('/v1/token'))).toHaveLength(2)
    })

    it('returns the new session when the server changes it', async () => {
      const { store } = setup(
        token('id-1', 'refresh-2'),
        head(2, 'stopped'),
        head(2, 'stopped'),
      )
      const next = await store.put(SESSION, ID, STOP)
      expect(next).toEqual({ ...SESSION, refreshToken: 'refresh-2' })
      expect(await store.put(next, ID, STOP)).toEqual(next)
    })

    it('does not use the token of another planner', async () => {
      const { store, bearer } = setup(
        token('id-1'),
        head(2, 'stopped'),
        token('id-2', 'other'),
        head(2, 'stopped'),
      )
      await store.put(SESSION, ID, STOP)
      await store.put({ ...SESSION, refreshToken: 'other' }, ID, STOP)
      expect(bearer(3)).toBe('Bearer id-2')
    })

    it.each([
      [401, 'sign-in-needed'],
      [403, 'refused'],
      [409, 'refused'],
      [429, 'unavailable'],
    ])('turns the status %i into a reason', async (status, reason) => {
      const { store } = setup(token('id-1'), answer(status))
      expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe(reason)
    })

    it('gets a new token after the server refused the old one', async () => {
      const { store, bearer } = setup(
        token('id-1'),
        answer(401),
        token('id-2'),
        head(2, 'stopped'),
      )
      await reasonOf(store.put(SESSION, ID, STOP))
      await store.put(SESSION, ID, STOP)
      expect(bearer(3)).toBe('Bearer id-2')
    })

    it.each([
      [400, 'sign-in-needed'],
      [503, 'unavailable'],
    ])('sends no share when the token gets a %i', async (status, reason) => {
      const { store, fetchImpl } = setup(answer(status))
      expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe(reason)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    })

    it('sends no share that the planner replaced while the token came', async () => {
      const cancelled = setup(token('id-1'))
      const signal = AbortSignal.abort()
      const work = cancelled.store.put(SESSION, ID, STOP, { signal })
      expect(await reasonOf(work)).toBe('cancelled')
      expect(cancelled.urls().every((url) => url.includes('/token'))).toBe(true)

      const unwanted = setup(token('id-1'))
      const leave = () => Promise.reject(new Error('Held back'))
      await expect(
        unwanted.store.put(SESSION, ID, STOP, { leave }),
      ).rejects.toThrow('Held back')
      expect(unwanted.fetchImpl).toHaveBeenCalledTimes(1)
    })

    it('starts the request at the moment that the caller gives', async () => {
      const { store, fetchImpl } = setup(token('id-1'), head(2, 'stopped'))
      const calls: number[] = []
      const leave = (send: () => void) => {
        calls.push(fetchImpl.mock.calls.length)
        send()
        calls.push(fetchImpl.mock.calls.length)
        return Promise.resolve()
      }
      await store.put(SESSION, ID, STOP, { leave })
      expect(calls).toEqual([1, 2])
    })

    it('cancels a share that is on its way', async () => {
      const controller = new AbortController()
      const { store, fetchImpl } = setup(token('id-1'))
      const first = fetchImpl.getMockImplementation()!
      fetchImpl.mockImplementation((url, init) =>
        init?.method === 'PATCH'
          ? new Promise((_, reject) => {
              init.signal!.addEventListener('abort', () =>
                reject(new DOMException('Aborted', 'AbortError')),
              )
              controller.abort()
            })
          : first(url, init),
      )
      const work = store.put(SESSION, ID, STOP, { signal: controller.signal })
      expect(await reasonOf(work)).toBe('cancelled')
      expect(fetchImpl).toHaveBeenCalledTimes(2)
    })

    it('does not take the token of another planner for its own', async () => {
      const { store, fetchImpl } = setup(token('id-1'))
      const other = { ...SESSION, plannerId: 'someone-else' }
      expect(await reasonOf(store.put(other, ID, STOP))).toBe('sign-in-needed')
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    })

    it('sends nothing when the trip is too large', async () => {
      const { store, fetchImpl } = setup()
      const body = new Uint8Array(900_001)
      const work = store.put(SESSION, ID, { version: 1, state: 'live', body })
      expect(await reasonOf(work)).toBe('too-large')
      expect(fetchImpl).not.toHaveBeenCalled()
    })

    // A write counts only when the server repeats the version and the state.
    describe('with an answer that does not confirm the write', () => {
      const BYTES = [1, 2, 3]
      const LIVE = {
        version: 2,
        state: 'live',
        body: new Uint8Array(BYTES),
      } as const
      const bad: [string, () => Response | Error][] = [
        ['the page of a hotel network', () => answer(200, HOTEL_PAGE)],
        ['an empty answer', () => answer(200, '')],
        ['an empty document', () => answer(200)],
        ['another version', () => head(3, 'live')],
        ['the state that the share had before', () => head(1, 'live')],
        ['a lost answer', () => new TypeError('Failed to fetch')],
        ['a server error', () => answer(503)],
        ['a hotel page with an error', () => answer(403, HOTEL_PAGE)],
      ]

      it.each(bad)('does not stop or publish after %s', async (_, first) => {
        const stop = setup(token('id-1'), first(), head(1, 'live'))
        expect(await reasonOf(stop.store.put(SESSION, ID, STOP))).toBe(
          'unconfirmed',
        )
        const publish = setup(token('id-1'), first(), stored(1, [9]))
        expect(await reasonOf(publish.store.put(SESSION, ID, LIVE))).toBe(
          'unconfirmed',
        )
      })

      it.each(bad)(
        'asks the server and finds the write after %s',
        async (_, first) => {
          const stop = setup(token('id-1'), first(), head(2, 'stopped'))
          expect(await stop.store.put(SESSION, ID, STOP)).toEqual(SESSION)
          const publish = setup(token('id-1'), first(), stored(2, BYTES))
          expect(await publish.store.put(SESSION, ID, LIVE)).toEqual(SESSION)
        },
      )

      it('does not take the version of another phone for its own', async () => {
        const { store } = setup(token('id-1'), answer(503), stored(2, [9]))
        expect(await reasonOf(store.put(SESSION, ID, LIVE))).toBe('unconfirmed')
      })

      it('does not trust a hotel page that answers each request', async () => {
        const { store } = setup(
          token('id-1'),
          answer(200, HOTEL_PAGE),
          answer(200, HOTEL_PAGE),
        )
        expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe('unconfirmed')
      })

      it('says when the signal is gone', async () => {
        const { store } = setup(
          token('id-1'),
          new TypeError('Failed to fetch'),
          new TypeError('Failed to fetch'),
        )
        expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe('offline')
      })
    })
  })

  it('does not take a hotel page for a missing share or a wrong sign-in', async () => {
    const { store } = setup(
      answer(404, HOTEL_PAGE),
      answer(400, HOTEL_PAGE),
      answer(400, HOTEL_PAGE),
    )
    expect(await reasonOf(store.check(ID))).toBe('unavailable')
    expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe('unavailable')
    expect(await reasonOf(store.signIn('a@example.com', 'x'))).toBe(
      'unavailable',
    )
  })
})
