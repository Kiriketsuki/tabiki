import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  createLinkSecret,
  deriveShareKeys,
  lockShare,
  unlockShare,
} from '@/domains/sharing/services/share-lock'
import type { ShareStoreError } from '@/domains/sharing/services/share-store'
import {
  newPerson,
  newPlanner,
  newShareId,
  newStore,
  send,
  type Person,
} from './emulator'

const newBody = (size = 5_000) => new Uint8Array(randomBytes(size))

const reasonOf = (work: Promise<unknown>): Promise<string> =>
  work.then(
    () => 'no error',
    (error: ShareStoreError) => error.reason,
  )

describe('ShareStore on the emulator', () => {
  let planner: Person
  beforeAll(async () => {
    planner = await newPlanner()
  })

  it('makes, publishes and stops a share that a viewer follows', async () => {
    const viewer = newStore()
    const store = newStore()
    const session = await store.signIn(planner.email, planner.password)
    const id = newShareId()
    expect(await viewer.check(id)).toBeNull()
    expect(await viewer.get(id)).toBeNull()

    const first = { version: 1, state: 'live', body: newBody() } as const
    await store.put(session, id, first)
    expect(await viewer.check(id)).toEqual({ version: 1, state: 'live' })
    expect(await viewer.get(id)).toEqual(first)

    const second = { version: 2, state: 'live', body: newBody() } as const
    await store.put(session, id, second)
    expect(await viewer.get(id)).toEqual(second)

    const stop = { version: 3, state: 'stopped' } as const
    await store.put(session, id, stop)
    expect(await viewer.check(id)).toEqual(stop)
    expect(await viewer.get(id)).toEqual(stop)
  })

  it('stores four fields and removes the body after a stop', async () => {
    const store = newStore()
    const session = await store.signIn(planner.email, planner.password)
    const id = newShareId()
    const body = newBody()
    await store.put(session, id, { version: 1, state: 'live', body })
    expect((await send('GET', `/shares/${id}`)).data.fields).toEqual({
      owner: { stringValue: planner.id },
      v: { integerValue: '1' },
      state: { stringValue: 'live' },
      body: { bytesValue: Buffer.from(body).toString('base64') },
    })

    await store.put(session, id, { version: 2, state: 'stopped' })
    expect((await send('GET', `/shares/${id}`)).data.fields).toEqual({
      owner: { stringValue: planner.id },
      v: { integerValue: '2' },
      state: { stringValue: 'stopped' },
    })
  })

  it('holds no readable trip text, and only the link opens it', async () => {
    const store = newStore()
    const session = await store.signIn(planner.email, planner.password)
    const file = 'tests/fixtures/portugal-sample/trip.trkip'
    const files = new Map([['trip.trkip', readFileSync(file, 'utf8')]])
    const keys = await deriveShareKeys(createLinkSecret())
    const body = await lockShare(files, keys, 1)
    await store.put(session, keys.shareId, { version: 1, state: 'live', body })

    const { data } = await send('GET', `/shares/${keys.shareId}`)
    const stored = Buffer.from(
      String(data.fields?.['body']['bytesValue']),
      'base64',
    ).toString('latin1')
    for (const word of ['Portugal', 'Lisbon', 'EXAMPLE1', 'trip.trkip']) {
      expect(stored).not.toContain(word)
      expect(JSON.stringify(data)).not.toContain(word)
    }

    const share = await newStore().get(keys.shareId)
    if (share?.state !== 'live') throw new Error('The share is not live')
    expect(await unlockShare(share.body, keys, share.version)).toEqual(files)
  })

  it('carries a share of the largest size', async () => {
    const store = newStore()
    const session = await store.signIn(planner.email, planner.password)
    const id = newShareId()
    const body = newBody(900_000)
    await store.put(session, id, { version: 1, state: 'live', body })
    const share = await newStore().get(id)
    expect(share?.state === 'live' && Buffer.compare(share.body, body)).toBe(0)
  })

  it('publishes with a saved session and no password', async () => {
    const session = await newStore().signIn(planner.email, planner.password)
    const saved = JSON.parse(JSON.stringify(session)) as typeof session
    const id = newShareId()
    const next = await newStore().put(saved, id, {
      version: 1,
      state: 'live',
      body: newBody(),
    })
    expect(next.plannerId).toBe(planner.id)
    expect(await newStore().check(id)).toEqual({ version: 1, state: 'live' })
  })

  it('names the reason when the server refuses', async () => {
    const store = newStore()
    const session = await store.signIn(planner.email, planner.password)
    const id = newShareId()
    const share = { version: 1, state: 'live', body: newBody() } as const
    await store.put(session, id, share)
    expect(await reasonOf(store.put(session, id, share))).toBe('refused')

    const stranger = await newPerson()
    const other = newStore()
    const notPlanner = await other.signIn(stranger.email, stranger.password)
    expect(await reasonOf(other.put(notPlanner, newShareId(), share))).toBe(
      'refused',
    )
  })

  it('names the reason when the sign-in fails', async () => {
    const store = newStore()
    expect(await reasonOf(store.signIn(planner.email, 'wrong'))).toBe(
      'wrong-password',
    )
    expect(
      await reasonOf(store.signIn('nobody@example.com', planner.password)),
    ).toBe('wrong-password')
    expect(
      await reasonOf(
        store.put(
          {
            plannerId: planner.id,
            email: planner.email,
            refreshToken: 'old',
            signInId: 'old',
          },
          newShareId(),
          { version: 1, state: 'stopped' },
        ),
      ),
    ).toBe('sign-in-needed')
  })
})
