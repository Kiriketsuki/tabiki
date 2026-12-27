// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FirebaseShareStore } from '@/domains/sharing/services/firebase-share-store'
import { ShareStoreError } from '@/domains/sharing/services/share-store'

// tests/share holds the tests against the emulators. The cases here need answers
// that the emulators do not give.

const ID = 'a'.repeat(32)
const SESSION = { plannerId: 'planner', refreshToken: 'refresh-1' }
const STOP = { version: 2, state: 'stopped' } as const
const HOUR_MS = 3_600_000

const answer = (status: number, body: unknown = {}): Response =>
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
        { error: { message: 'INVALID_LOGIN_CREDENTIALS' } },
        'wrong-password',
      ],
      [
        400,
        { error: { message: 'TOO_MANY_ATTEMPTS_TRY_LATER : wait' } },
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
        answer(200),
        answer(200),
        token('id-2'),
        answer(200),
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
        answer(200),
        answer(200),
      )
      const next = await store.put(SESSION, ID, STOP)
      expect(next).toEqual({ plannerId: 'planner', refreshToken: 'refresh-2' })
      expect(await store.put(next, ID, STOP)).toEqual(next)
    })

    it('does not use the token of another planner', async () => {
      const { store, bearer } = setup(
        token('id-1'),
        answer(200),
        token('id-2', 'other'),
        answer(200),
      )
      await store.put(SESSION, ID, STOP)
      await store.put({ plannerId: 'b', refreshToken: 'other' }, ID, STOP)
      expect(bearer(3)).toBe('Bearer id-2')
    })

    it.each([
      [401, 'sign-in-needed'],
      [403, 'refused'],
      [409, 'refused'],
      [429, 'unavailable'],
      [500, 'unavailable'],
    ])('turns the status %i into a reason', async (status, reason) => {
      const { store } = setup(token('id-1'), answer(status))
      expect(await reasonOf(store.put(SESSION, ID, STOP))).toBe(reason)
    })

    it('gets a new token after the server refused the old one', async () => {
      const { store, bearer } = setup(
        token('id-1'),
        answer(401),
        token('id-2'),
        answer(200),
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

    it('sends nothing when the trip is too large', async () => {
      const { store, fetchImpl } = setup()
      const body = new Uint8Array(900_001)
      const work = store.put(SESSION, ID, { version: 1, state: 'live', body })
      expect(await reasonOf(work)).toBe('too-large')
      expect(fetchImpl).not.toHaveBeenCalled()
    })
  })
})
