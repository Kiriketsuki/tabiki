import { beforeAll, describe, expect, it } from 'vitest'
import {
  CONSOLE,
  live,
  newPerson,
  newPlanner,
  newShareId,
  send,
  stopped,
  write,
  type Fields,
  type Person,
} from './emulator'

const OK = 200
const REFUSED = 403

describe('Firestore rules', () => {
  let planner: Person
  let secondPlanner: Person
  let stranger: Person

  beforeAll(async () => {
    ;[planner, secondPlanner, stranger] = await Promise.all([
      newPlanner(),
      newPlanner(),
      newPerson(),
    ])
  })

  const newShare = async (): Promise<string> => {
    const id = newShareId()
    expect(await write(planner, id, live(planner.id, 1))).toBe(OK)
    return id
  }

  /** Makes sure that a refused write also changed nothing. */
  const versionOf = async (id: string): Promise<unknown> => {
    const { data } = await send('GET', `/shares/${id}`)
    return data.fields?.['v']['integerValue']
  }

  describe('a planner', () => {
    it('makes, publishes and stops a share', async () => {
      const id = await newShare()
      expect(await write(planner, id, live(planner.id, 2))).toBe(OK)
      expect(await write(planner, id, stopped(planner.id, 3))).toBe(OK)
    })

    it('loses the right when the host owner removes the planner', async () => {
      const removed = await newPlanner()
      const id = newShareId()
      expect(await write(removed, id, live(removed.id, 1))).toBe(OK)
      await send('DELETE', `/planners/${removed.id}`, { token: CONSOLE })
      expect(await write(removed, id, live(removed.id, 2))).toBe(REFUSED)
      expect(await write(removed, id, stopped(removed.id, 2))).toBe(REFUSED)
    })

    it('cannot give the share to another planner', async () => {
      const id = await newShare()
      for (const fields of [
        live(secondPlanner.id, 2),
        stopped(secondPlanner.id, 2),
      ]) {
        expect(await write(planner, id, fields)).toBe(REFUSED)
      }
      expect(await versionOf(id)).toBe('1')
    })

    it('cannot delete a share', async () => {
      const id = await newShare()
      const { status } = await send('DELETE', `/shares/${id}`, {
        token: planner.token,
      })
      expect(status).toBe(REFUSED)
      expect(await versionOf(id)).toBe('1')
    })
  })

  describe('a viewer', () => {
    it('reads a share with no sign-in', async () => {
      const id = await newShare()
      expect((await send('GET', `/shares/${id}`)).status).toBe(OK)
    })

    it('gets a 404 for a share that does not exist', async () => {
      expect((await send('GET', `/shares/${newShareId()}`)).status).toBe(404)
    })

    it('cannot make, change, stop or delete a share', async () => {
      const id = await newShare()
      expect(await write(null, newShareId(), live(planner.id, 1))).toBe(REFUSED)
      expect(await write(null, id, live(planner.id, 2))).toBe(REFUSED)
      expect(await write(null, id, stopped(planner.id, 2))).toBe(REFUSED)
      expect((await send('DELETE', `/shares/${id}`)).status).toBe(REFUSED)
      expect(await versionOf(id)).toBe('1')
    })
  })

  describe('a stranger with an account', () => {
    it('cannot make a share', async () => {
      const status = await write(stranger, newShareId(), live(stranger.id, 1))
      expect(status).toBe(REFUSED)
    })

    it('cannot join the list of planners or read it', async () => {
      const path = `/planners/${stranger.id}`
      const token = stranger.token
      const join = await send('PATCH', path, { token, body: { fields: {} } })
      expect(join.status).toBe(REFUSED)
      expect((await send('GET', path, { token })).status).toBe(REFUSED)
      expect((await send('GET', '/planners', { token })).status).toBe(REFUSED)
    })
  })

  describe('a second planner', () => {
    it('cannot change, stop or take over the share', async () => {
      const id = await newShare()
      for (const fields of [
        live(planner.id, 2),
        live(secondPlanner.id, 2),
        stopped(planner.id, 2),
        stopped(secondPlanner.id, 2),
      ]) {
        expect(await write(secondPlanner, id, fields)).toBe(REFUSED)
      }
      expect(await versionOf(id)).toBe('1')
    })

    it('cannot make a share in the name of the first one', async () => {
      const status = await write(
        secondPlanner,
        newShareId(),
        live(planner.id, 1),
      )
      expect(status).toBe(REFUSED)
    })
  })

  describe('nobody', () => {
    it('lists, searches or counts the shares', async () => {
      const from = [{ collectionId: 'shares' }]
      for (const token of [undefined, planner.token]) {
        const list = await send('GET', '/shares', { token })
        const search = await send('POST', ':runQuery', {
          token,
          body: { structuredQuery: { from } },
        })
        const count = await send('POST', ':runAggregationQuery', {
          token,
          body: {
            structuredAggregationQuery: {
              structuredQuery: { from },
              aggregations: [{ count: {} }],
            },
          },
        })
        expect([list.status, search.status, count.status]).toEqual([
          REFUSED,
          REFUSED,
          REFUSED,
        ])
      }
    })

    it('writes to another collection', async () => {
      const { status } = await send('PATCH', '/other/document', {
        token: planner.token,
        body: { fields: {} },
      })
      expect(status).toBe(REFUSED)
    })
  })

  describe('a version', () => {
    it.each([0, 2])('cannot start at %i', async (version) => {
      const status = await write(
        planner,
        newShareId(),
        live(planner.id, version),
      )
      expect(status).toBe(REFUSED)
    })

    it.each([1, 2, 4])('cannot go from 2 to %i', async (version) => {
      const id = await newShare()
      expect(await write(planner, id, live(planner.id, 2))).toBe(OK)
      expect(await write(planner, id, live(planner.id, version))).toBe(REFUSED)
      expect(await versionOf(id)).toBe('2')
    })

    it('goes to one of two phones that publish at the same moment', async () => {
      const id = await newShare()
      const results = await Promise.all([
        write(planner, id, live(planner.id, 2)),
        write(planner, id, live(planner.id, 2)),
      ])
      expect(results.filter((status) => status === OK)).toHaveLength(1)
      expect(await versionOf(id)).toBe('2')
    })
  })

  describe('a stopped share', () => {
    it('never comes back', async () => {
      const id = await newShare()
      expect(await write(planner, id, stopped(planner.id, 2))).toBe(OK)
      expect(await write(planner, id, live(planner.id, 3))).toBe(REFUSED)
      expect(await write(planner, id, stopped(planner.id, 3))).toBe(REFUSED)
    })

    it('can be new, so that a first publish on its way finds a closed link', async () => {
      const id = newShareId()
      expect(await write(planner, id, stopped(planner.id, 2))).toBe(REFUSED)
      expect(await write(null, id, stopped(planner.id, 1))).toBe(REFUSED)
      expect(await write(planner, id, stopped(planner.id, 1))).toBe(OK)
      expect(await write(planner, id, live(planner.id, 1))).toBe(REFUSED)
      expect(await write(planner, id, live(planner.id, 2))).toBe(REFUSED)
    })
  })

  describe('a share', () => {
    it('holds at most 900,000 bytes', async () => {
      const id = newShareId()
      expect(await write(planner, id, live(planner.id, 1, 900_001))).toBe(
        REFUSED,
      )
      expect(await write(planner, id, live(planner.id, 1, 900_000))).toBe(OK)
    })

    const base = (): Fields => live(planner.id, 1)
    it.each<[string, () => Fields]>([
      ['one more field', () => ({ ...base(), name: { stringValue: 'Trip' } })],
      [
        'text in place of bytes',
        () => ({ ...base(), body: { stringValue: 'Trip' } }),
      ],
      ['another state', () => ({ ...base(), state: { stringValue: 'open' } })],
      [
        'a stopped state and a body',
        () => ({ ...base(), state: { stringValue: 'stopped' } }),
      ],
      [
        'no body',
        () => ({ ...stopped(planner.id, 1), state: { stringValue: 'live' } }),
      ],
    ])('cannot have %s', async (_, fields) => {
      expect(await write(planner, newShareId(), fields())).toBe(REFUSED)
    })

    it.each(['trip', 'A'.repeat(32), 'a'.repeat(31), 'a'.repeat(33)])(
      'cannot have the name %s',
      async (id) => {
        expect(await write(planner, id, live(planner.id, 1))).toBe(REFUSED)
      },
    )
  })
})
