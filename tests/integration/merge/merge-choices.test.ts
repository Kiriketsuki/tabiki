// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useMerge } from '@/domains/trip-data/composables/use-merge'
import { useImportStore } from '@/domains/trip-data/stores/import-store'
import { FakeIndexedDb } from '@test/helpers/fake-indexed-db'

// These tests use the same steps as the merge page: the real import, the real
// choices and the real SQLite. They count the stops that the trip has after it.

const SQLITE_MODULE = 'wa-sqlite/dist/wa-sqlite-async.mjs'
const SAMPLE_DIR = 'tests/fixtures/portugal-sample'
const DAY_1 = '2027-05-10'
const DAY_2 = '2027-05-11'

const OWN_NAME = 'Arrive in Lisbon on EX101'
const NEW_NAME = 'Land in Lisbon'
const FIRST_STOP = 'arrive-lisbon'

type Files = Map<string, string>
type Merge = ReturnType<typeof useMerge>

interface Stop {
  readonly id: string
  readonly name: string
}

async function openDatabase(): Promise<ISqliteAdapter> {
  for (const [name, value] of Object.entries(new FakeIndexedDb().globals())) {
    vi.stubGlobal(name, value)
  }
  vi.doMock(SQLITE_MODULE, async () => {
    const actual = await vi.importActual<{
      default: (options: object) => Promise<unknown>
    }>(SQLITE_MODULE)
    const wasmBinary = readFileSync(
      'node_modules/wa-sqlite/dist/wa-sqlite-async.wasm',
    )
    return { default: () => actual.default({ wasmBinary }) }
  })
  const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
  const db = new SqliteAdapter()
  await db.init()
  await new MigrationRunner(db).run(migrations)
  return db
}

const readSample = (): Files =>
  new Map(
    readdirSync(SAMPLE_DIR).map((name) => [
      name,
      readFileSync(join(SAMPLE_DIR, name), 'utf8'),
    ]),
  )

const ANOTHER_ID = expect.not.stringMatching(/^arrive-lisbon$/) as string

const itemBlocks = (text: string): string[] =>
  text.match(/^ {2}- id: [\s\S]*?(?=^ {2}- id: |^\S)/gm) ?? []

/** The copy from the issue: a new name for the first stop, and no last stop. */
function changeDay1(files: Files): Files {
  const text = files.get('day-1.trkip')!
  const last = itemBlocks(text).at(-1)!
  return new Map(files).set(
    'day-1.trkip',
    text.replace(OWN_NAME, NEW_NAME).replace(last, ''),
  )
}

describe('A merge of a changed copy of the sample trip', () => {
  let db: ISqliteAdapter
  let ownStops: Stop[]
  let ownLinks: unknown[]

  const stopsOf = async (date: string): Promise<Stop[]> => {
    const rows = await db.execute(
      `SELECT items.id, items.name FROM items JOIN days ON days.id = items.day_id
       WHERE days.date = ? ORDER BY items.sort_order`,
      [date],
    )
    return rows.map((row) => ({
      id: String(row['id']),
      name: String(row['name']),
    }))
  }
  const countStops = async (): Promise<number> =>
    (await db.execute('SELECT id FROM items')).length
  const linksOf = async (stops: readonly Stop[]): Promise<unknown[]> => {
    const ids = new Set(stops.map((stop) => stop.id))
    const links = await db.execute(
      `SELECT item_id, booking_id FROM booking_item_links
       JOIN items ON items.id = item_id ORDER BY 1, 2`,
    )
    return links.filter((link) => ids.has(String(link['item_id'])))
  }

  async function startImport(files: Files) {
    const store = useImportStore()
    const trips = new TripRepository(db)
    store.reset()
    await store.startImport(
      files,
      db,
      (slug) => trips.findWithEverything(slug),
      async (slug) => (await trips.findById(slug)) !== null,
    )
    return store
  }

  async function mergeFiles(
    files: Files,
    choose: (merge: Merge) => void = () => {},
  ): Promise<void> {
    const store = await startImport(files)
    if (store.importResult?.status !== 'conflict') throw new Error('No merge.')
    const { incoming, existing } = store.importResult
    store.prepareMerge(incoming, existing)
    const merge = useMerge()
    merge.initFromPlan(store.mergePlan!)
    choose(merge)
    await store.executeMerge(merge.buildChoices(), db)
    expect(store.error).toBeNull()
  }

  beforeEach(async () => {
    setActivePinia(createPinia())
    db = await openDatabase()
    expect((await startImport(readSample())).phase).toBe('done')
    ownStops = await stopsOf(DAY_1)
    ownLinks = await linksOf(ownStops)
    expect(ownStops).toHaveLength(6)
    expect(ownLinks.length).toBeGreaterThan(0)
    expect(await countStops()).toBe(40)
  })

  afterEach(() => vi.unstubAllGlobals())

  it('keeps all own stops when the person makes no choice', async () => {
    await mergeFiles(changeDay1(readSample()))

    expect(await stopsOf(DAY_1)).toEqual(ownStops)
    expect(await countStops()).toBe(40)
    expect(await linksOf(ownStops)).toEqual(ownLinks)
  })

  it('keeps all own stops after "Keep yours"', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) => {
      merge.keepBoth()
      merge.keepYours()
    })

    expect(await stopsOf(DAY_1)).toEqual(ownStops)
    expect(await countStops()).toBe(40)
    expect(await linksOf(ownStops)).toEqual(ownLinks)
  })

  it('has the stops of the file after "Take incoming"', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) => merge.takeIncoming())

    const [first, ...others] = ownStops
    expect(await stopsOf(DAY_1)).toEqual([
      { ...first, name: NEW_NAME },
      ...others.slice(0, -1),
    ])
    expect(await countStops()).toBe(39)
    expect(await linksOf(ownStops)).toEqual(ownLinks)
  })

  it('has each equal stop once after "Keep both"', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) => merge.keepBoth())

    const stops = await stopsOf(DAY_1)
    expect(stops).toEqual([...ownStops, { id: ANOTHER_ID, name: NEW_NAME }])
    expect(await countStops()).toBe(41)
    expect(await linksOf(stops)).toEqual(ownLinks)
  })

  describe('with another ID for each stop of the file', () => {
    /** A planner can write the same day again. Then only the IDs are new. */
    const giveNewIds = (files: Files): Files =>
      new Map(
        [...files].map(([name, text]) => [
          name,
          ownStops.reduce(
            (result, { id }) =>
              result
                .replaceAll(`- id: ${id}\n`, `- id: file-${id}\n`)
                .replaceAll(`- ${id}\n`, `- file-${id}\n`),
            text,
          ),
        ]),
      )
    const changedFiles = () => giveNewIds(changeDay1(readSample()))

    it('has each equal stop once after "Keep both"', async () => {
      await mergeFiles(changedFiles(), (merge) => merge.keepBoth())

      expect(await stopsOf(DAY_1)).toEqual([
        ...ownStops,
        { id: `file-${FIRST_STOP}`, name: NEW_NAME },
      ])
      expect(await countStops()).toBe(41)
      expect(await linksOf(ownStops)).toEqual(ownLinks)
    })

    it('adds nothing when a person does it again', async () => {
      await mergeFiles(changedFiles(), (merge) => merge.keepBoth())
      await mergeFiles(changedFiles(), (merge) => merge.keepBoth())

      expect(await stopsOf(DAY_1)).toHaveLength(7)
      expect(await countStops()).toBe(41)
    })

    it('keeps the ID and the bookings of an equal stop after "Take incoming"', async () => {
      await mergeFiles(changedFiles(), (merge) => merge.takeIncoming())

      expect(await stopsOf(DAY_1)).toEqual([
        { id: `file-${FIRST_STOP}`, name: NEW_NAME },
        ...ownStops.slice(1, -1),
      ])
      expect(await linksOf(ownStops)).toEqual([
        { item_id: 'drop-bags', booking_id: 'sample-hotel-lisbon' },
      ])
    })

    it('leaves a day without a visible difference as it is', async () => {
      const store = await startImport(giveNewIds(readSample()))
      if (store.importResult?.status !== 'conflict') throw new Error('No merge')
      const { incoming, existing } = store.importResult
      store.prepareMerge(incoming, existing)
      expect(store.mergePlan!.conflictingDays).toEqual([])

      await store.executeMerge(new Map(), db)

      expect(await stopsOf(DAY_1)).toEqual(ownStops)
      expect(await linksOf(ownStops)).toEqual(ownLinks)
    })
  })

  it('writes no equal stop twice for a choice that names both sides', async () => {
    const store = await startImport(changeDay1(readSample()))
    if (store.importResult?.status !== 'conflict') throw new Error('No merge')
    const { incoming, existing } = store.importResult
    store.prepareMerge(incoming, existing)
    const [conflict] = store.mergePlan!.conflictingDays
    const all = {
      yours: conflict.existingItems.map((item) => item.id),
      incoming: conflict.incomingItems.map((item) => item.id),
    }

    await store.executeMerge(new Map([[DAY_1, all]]), db)

    expect(store.error).toBeNull()
    expect(await countStops()).toBe(41)
  })

  it.each<[string, (block: string) => string]>([
    ['a note', (block) => `${block}    notes: Ring the bell\n`],
    ['the state "Skipped"', (block) => `${block}    skipped: true\n`],
    ['a price', (block) => block.replace(/amount: \d+/, 'amount: 95')],
  ])('shows a stop that differs only in %s', async (_name, change) => {
    const files = readSample()
    const text = files.get('day-1.trkip')!
    const last = itemBlocks(text).at(-1)!
    expect(change(last)).not.toBe(last)
    files.set('day-1.trkip', text.replace(last, change(last)))

    await mergeFiles(files, (merge) => {
      expect(merge.stopCounts.value).toEqual({ same: 39, different: 1 })
      merge.keepBoth()
    })

    expect(await stopsOf(DAY_1)).toHaveLength(7)
    expect(await countStops()).toBe(41)
  })

  it('adds one stop of the file to the own stops', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) =>
      merge.toggleItem('incoming', FIRST_STOP),
    )

    expect(await stopsOf(DAY_1)).toEqual([
      ...ownStops,
      { id: ANOTHER_ID, name: NEW_NAME },
    ])
    expect(await countStops()).toBe(41)
    expect(await linksOf(ownStops)).toEqual(ownLinks)
  })

  it('drops one own stop and keeps the other own stops', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) =>
      merge.toggleItem('yours', FIRST_STOP),
    )

    expect(await stopsOf(DAY_1)).toEqual(ownStops.slice(1))
    expect(await countStops()).toBe(39)
    expect(await linksOf(ownStops)).toEqual([
      { item_id: 'drop-bags', booking_id: 'sample-hotel-lisbon' },
    ])
  })

  it('swaps one own stop for the stop of the file with the same ID', async () => {
    await mergeFiles(changeDay1(readSample()), (merge) => {
      merge.toggleItem('yours', FIRST_STOP)
      merge.toggleItem('incoming', FIRST_STOP)
    })

    expect(await stopsOf(DAY_1)).toEqual([
      { id: FIRST_STOP, name: NEW_NAME },
      ...ownStops.slice(1),
    ])
    expect(await countStops()).toBe(40)
    expect(await linksOf(ownStops)).toEqual(ownLinks)
  })

  it('keeps an own stop that the file has on another day', async () => {
    const files = readSample()
    const day1 = files.get('day-1.trkip')!
    const moved = itemBlocks(day1).at(-1)!
    files.set('day-1.trkip', day1.replace(moved, ''))
    files.set(
      'day-2.trkip',
      files.get('day-2.trkip')!.replace('items:\n', `items:\n${moved}`),
    )
    const day2Stops = await stopsOf(DAY_2)

    await mergeFiles(files, (merge) => {
      merge.nextDay()
      merge.takeIncoming()
    })

    expect(await stopsOf(DAY_1)).toEqual(ownStops)
    expect((await stopsOf(DAY_2)).slice(1)).toEqual(day2Stops)
    expect(await countStops()).toBe(41)
  })

  it('takes a stop that the file moves to an earlier day', async () => {
    const files = readSample()
    const day2 = files.get('day-2.trkip')!
    const moved = itemBlocks(day2).at(-1)!
    files.set('day-2.trkip', day2.replace(moved, ''))
    files.set(
      'day-1.trkip',
      files.get('day-1.trkip')!.replace('items:\n', `items:\n${moved}`),
    )
    await mergeFiles(files, (merge) => {
      merge.takeIncoming()
      merge.nextDay()
      merge.takeIncoming()
    })
    expect(await stopsOf(DAY_1)).toHaveLength(7)
    expect(await stopsOf(DAY_2)).toHaveLength(5)
    expect(await countStops()).toBe(40)
  })

  it.each(['none', 'keepYours', 'keepBoth', 'takeIncoming'] as const)(
    'keeps a booking that only the app has, with the choice "%s"',
    async (choice) => {
      await db.executeBatch([
        {
          sql: `INSERT INTO bookings (id, trip_id, type, name, extra_fields, created_at, updated_at)
                VALUES ('own', 'portugal-sample', 'generic', 'Own', '{"details":{"custom_fields":{}}}', '', '')`,
        },
        {
          sql: `INSERT INTO booking_item_links VALUES ('own', 'metro-to-hotel')`,
        },
      ])
      const linksBefore = await linksOf(ownStops)
      expect(linksBefore).toHaveLength(ownLinks.length + 1)

      await mergeFiles(changeDay1(readSample()), (merge) => {
        if (choice !== 'none') merge[choice]()
      })

      expect(await linksOf(ownStops)).toEqual(linksBefore)
    },
  )

  describe('with a new booking of the file on a stop that both sides have', () => {
    const NEW_BOOKING = 'sample-flight-in'
    const OWN_LINK = ['sample-flight-out', OWN_NAME]

    const addBooking = (files: Files): Files =>
      new Map(files).set(
        'trip.trkip',
        files.get('trip.trkip')!.replace(
          'bookings:\n',
          `bookings:
  - id: ${NEW_BOOKING}
    type: generic
    name: 'Flight to Lisbon on EX102'
    details:
      custom_fields: {}
    item_ids:
      - ${FIRST_STOP}
`,
        ),
      )

    /** Returns the name of the stop that each of the two flights belongs to. */
    const flights = async (): Promise<unknown[][]> => {
      const rows = await db.execute(
        `SELECT bookings.id, items.name FROM bookings
         LEFT JOIN booking_item_links AS link ON link.booking_id = bookings.id
         LEFT JOIN items ON items.id = link.item_id
         WHERE bookings.id IN ('${NEW_BOOKING}', 'sample-flight-out')
         ORDER BY 1, 2`,
      )
      return rows.map((row) => [row['id'], row['name']])
    }

    it.each<[string, (merge: Merge) => void]>([
      ['"Keep both"', (merge) => merge.keepBoth()],
      ['one added stop', (merge) => merge.toggleItem('incoming', FIRST_STOP)],
    ])('hangs it on the stop of the file after %s', async (_name, choose) => {
      await mergeFiles(addBooking(changeDay1(readSample())), choose)

      expect(await flights()).toEqual([[NEW_BOOKING, NEW_NAME], OWN_LINK])
    })

    it('hangs it on the own stop when both sides have the same stop', async () => {
      const files = addBooking(changeDay1(readSample()))
      const text = files.get('trip.trkip')!
      files.set(
        'trip.trkip',
        text.replace(
          `item_ids:\n      - ${FIRST_STOP}`,
          'item_ids:\n      - drop-bags',
        ),
      )

      await mergeFiles(files, (merge) => merge.keepBoth())

      expect(await countStops()).toBe(41)
      expect(await linksOf(ownStops)).toContainEqual({
        item_id: 'drop-bags',
        booking_id: NEW_BOOKING,
      })
    })

    it('hangs it on the stop of the file on another day', async () => {
      const files = addBooking(changeDay1(readSample()))
      const day1 = files.get('day-1.trkip')!
      const moved = itemBlocks(day1)[0]
      files.set('day-1.trkip', day1.replace(moved, ''))
      files.set(
        'day-2.trkip',
        files.get('day-2.trkip')!.replace('items:\n', `items:\n${moved}`),
      )

      await mergeFiles(files, (merge) => {
        merge.nextDay()
        merge.takeIncoming()
      })

      expect((await stopsOf(DAY_2))[0].name).toBe(NEW_NAME)
      expect(await flights()).toEqual([[NEW_BOOKING, NEW_NAME], OWN_LINK])
    })

    it('hangs both flights on the stop that replaces the own stop', async () => {
      await mergeFiles(addBooking(changeDay1(readSample())), (merge) =>
        merge.takeIncoming(),
      )

      expect(await flights()).toEqual([
        [NEW_BOOKING, NEW_NAME],
        ['sample-flight-out', NEW_NAME],
      ])
    })

    it.each<[string, (merge: Merge) => void]>([
      ['no choice', () => {}],
      ['"Keep yours"', (merge) => merge.keepYours()],
      ['another stop', (merge) => merge.toggleItem('yours', 'sunset-view')],
    ])('keeps it without a stop after %s', async (_name, choose) => {
      await mergeFiles(addBooking(changeDay1(readSample())), choose)

      expect(await flights()).toEqual([[NEW_BOOKING, null], OWN_LINK])
    })
  })

  describe('with a flight that the file links to other stops', () => {
    const linkFlight = (files: Files, list: string): Files =>
      new Map(files).set(
        'trip.trkip',
        files
          .get('trip.trkip')!
          .replace(`item_ids:\n      - ${FIRST_STOP}\n`, `item_ids:${list}\n`),
      )
    const addStopOnDay2 = (files: Files): Files =>
      new Map(files).set(
        'day-2.trkip',
        files
          .get('day-2.trkip')!
          .replace(
            'items:\n',
            'items:\n  - id: new-stop\n    type: activity\n    name: New stop\n',
          ),
      )

    it.each<[string, (merge: Merge) => void]>([
      ['no choice', () => {}],
      ['"Keep yours"', (merge) => merge.keepYours()],
    ])('keeps the saved link after %s', async (_name, choose) => {
      const files = addStopOnDay2(readSample())

      await mergeFiles(linkFlight(files, '\n      - new-stop'), choose)

      expect(await countStops()).toBe(40)
      expect(await linksOf(ownStops)).toEqual(ownLinks)
    })

    it('removes the saved link when the list of the file is empty', async () => {
      await mergeFiles(linkFlight(readSample(), ' []'))

      expect(await linksOf(ownStops)).toEqual([
        { item_id: 'drop-bags', booking_id: 'sample-hotel-lisbon' },
      ])
    })
  })
})
