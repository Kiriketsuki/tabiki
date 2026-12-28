// @vitest-environment node
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest'
import type {
  ISqliteAdapter,
  SqliteAdapterRow,
} from '@/shared/db/SqliteAdapter'
import { ItemRepository } from '@/domains/itinerary/repositories/ItemRepository'
import { RouteRepository } from '@/domains/route/repositories/RouteRepository'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import type { RestoreQuestion } from '@/domains/trip-data/services/backup-comparison'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import {
  openAppDatabase,
  readDatabaseFile,
  type AppDatabase,
} from '@test/helpers/app-database'
import {
  OTHER_TRIP,
  saveFullSampleTrip,
  TRIP,
} from '@test/helpers/full-sample-trip'

// The restore runs through the real adapter, so the rules of the database are on.

type Tables = Record<string, SqliteAdapterRow[]>

const TICKET = 'sample-flight-out/ticket.pdf'
const sampleFiles = (): Map<string, Blob> =>
  new Map([
    [TICKET, new Blob(['abc'])],
    ['other-booking/a.png', new Blob(['def'])],
  ])

/** Attachments live outside the database, so a map takes the place of the files. */
function deviceFiles(files: Map<string, Blob>) {
  return {
    listAttachmentPaths: () => Promise.resolve([...files.keys()]),
    readAttachment: (path: string) => {
      const file = files.get(path)
      return file
        ? Promise.resolve(file)
        : Promise.reject(new DOMException('Missing file', 'NotFoundError'))
    },
    writeAttachment: (path: string, file: Blob) => {
      files.set(path, file)
      return Promise.resolve()
    },
    deleteAttachment: (path: string) => {
      files.delete(path)
      return Promise.resolve()
    },
  }
}

const backupService = (app: AppDatabase, files = sampleFiles()) =>
  new BackupService(app.db, deviceFiles(files))

async function editTrip(app: AppDatabase): Promise<void> {
  await new ItemRepository(app.db).delete('metro-to-hotel')
  await app.db.executeBatch([
    { sql: `UPDATE trips SET name = 'Edited' WHERE id = '${TRIP}'` },
    { sql: `UPDATE bookings SET notes = 'Edited' WHERE trip_id = '${TRIP}'` },
    { sql: `UPDATE budget_plans SET total_amount = 1 WHERE id = 'plan'` },
    { sql: `DELETE FROM pins WHERE id = 'trip-pin'` },
  ])
}

describe('A restore with the rules of the database on', () => {
  let app: AppDatabase
  let backup: BackupService
  let archive: Uint8Array
  let saved: Tables
  let edited: Tables

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    backup = backupService(app)
    saved = await app.tables()
    archive = await backup.create()
    await editTrip(app)
    edited = await app.tables()
    app.storage.commits = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('puts each row of the backup back over a trip', async () => {
    expect(await backup.restore(archive, () => true)).toBe(1)

    expect(await app.tables()).toEqual(saved)
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('changes nothing when the user keeps the trip', async () => {
    expect(await backup.restore(archive, () => false)).toBe(0)

    expect(await app.tables()).toEqual(edited)
  })

  it('brings a deleted trip back and keeps the edited one', async () => {
    await new TripRepository(app.db).delete(OTHER_TRIP)
    expect(await app.rowsWithoutParent()).toEqual({})

    expect(await backup.restore(archive, () => false)).toBe(1)

    expect(await app.tables()).toEqual(edited)
  })

  it('changes nothing when a statement in the middle fails', async () => {
    await app.db.execute(
      `CREATE TRIGGER fail BEFORE INSERT ON budget_categories
       BEGIN SELECT RAISE(ABORT, 'No space'); END`,
    )
    await expect(backup.restore(archive, () => true)).rejects.toThrow(
      'No space',
    )

    expect(await app.tables()).toEqual(edited)
    expect(await app.rowsWithoutParent()).toEqual({})
  })

  it('changes nothing when the browser refuses the write', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    app.storage.failCommit = (written) => written.length > 0
    await expect(backup.restore(archive, () => true)).rejects.toThrow()
    app.storage.failCommit = () => false

    expect(await app.tables()).toEqual(edited)
  })

  it('leaves the old or the new trip when the page dies at any point', async () => {
    await backup.restore(archive, () => true)
    const states = app.storage.commits

    expect(states).toHaveLength(1)
    const next = await openAppDatabase({ state: states[0] })
    expect(await next.tables()).toEqual(saved)
  })
})

describe('A trip that another window changes during the question', () => {
  type Ask = (question: RestoreQuestion) => boolean | Promise<boolean>

  let app: AppDatabase
  let files: Map<string, Blob>
  let backup: BackupService
  let archive: Uint8Array
  let saved: Tables
  /** A second connection to the same database, as a second window has it. */
  let second: ISqliteAdapter

  beforeEach(async () => {
    app = await openAppDatabase()
    await saveFullSampleTrip(app.db)
    files = sampleFiles()
    backup = backupService(app, files)
    saved = await app.tables()
    archive = await backup.create()
    await editTrip(app)
    const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
    second = new SqliteAdapter()
    await second.init()
    app.storage.commits = []
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const run = (sql: string) => () => second.execute(sql)
  const namesIn = (question: RestoreQuestion): string[] =>
    question.sections.flatMap(({ lines }) =>
      lines.flatMap(({ names }) => names),
    )

  /** Answers "replace" and changes something while the first question is open. */
  async function restoreWhile(change: () => unknown, last = false) {
    const questions: RestoreQuestion[] = []
    let changed: Tables = {}
    const ask: Ask = async (question) => {
      questions.push(question)
      if (questions.length > 1) return last
      await change()
      changed = await app.tables()
      return true
    }
    const result = await backup.restore(archive, ask)
    return { questions, changed, result }
  }

  const edits: Array<[string, () => unknown, string]> = [
    [
      'a stop',
      run(`UPDATE items SET name = 'New name' WHERE id = 'arrive-lisbon'`),
      'New name (day 1)',
    ],
    [
      'a booking',
      run(
        `UPDATE bookings SET name = 'New hotel' WHERE id = 'sample-hotel-porto'`,
      ),
      'New hotel',
    ],
    [
      'a ticket',
      run(`INSERT INTO booking_attachments VALUES ('new', 'sample-flight-out',
             'document', 'new.pdf', 'application/pdf', 'sample-flight-out/new.pdf',
             NULL, 3, '')`),
      'new.pdf',
    ],
    [
      'the content of a ticket',
      () => files.set(TICKET, new Blob(['new content'])),
      'ticket.pdf',
    ],
    [
      'a ticket that got a new file at a new path',
      async () => {
        files.set('sample-flight-out/other.pdf', new Blob(['new content']))
        await second.execute(
          `UPDATE booking_attachments SET file_path = 'sample-flight-out/other.pdf'
           WHERE file_path = '${TICKET}'`,
        )
      },
      'ticket.pdf',
    ],
    [
      'the budget',
      run(`UPDATE budget_plans SET total_amount = 77 WHERE id = 'plan'`),
      'Device: SGD\u00a077 · Backup: SGD\u00a02,500',
    ],
    [
      'the choice for the budget',
      run(
        `DELETE FROM booking_budget_overrides WHERE booking_id = 'sample-flight-out'`,
      ),
      '',
    ],
  ]

  it.each(edits)(
    'loses no change of %s, and asks again with the new differences',
    async (_name, change, name) => {
      const { questions, changed, result } = await restoreWhile(change)

      expect(result).toBe(0)
      expect(questions.map(({ isRepeat }) => isRepeat)).toEqual([false, true])
      if (name) expect(namesIn(questions[1])).toContain(name)
      expect(questions[1].sections).not.toEqual(questions[0].sections)
      expect(await app.tables()).toEqual(changed)
    },
  )

  it.each(edits)(
    'replaces the trip after a change of %s when the person agrees again',
    async (_name, change) => {
      const { questions, result } = await restoreWhile(change, true)

      expect(result).toBe(1)
      expect(questions).toHaveLength(2)
      const after = await app.tables()
      const withoutPaths = (tables: Tables) =>
        tables['booking_attachments'].map((row) => ({ ...row, file_path: '' }))
      expect(withoutPaths(after)).toEqual(withoutPaths(saved))
      expect({ ...after, booking_attachments: [] }).toEqual({
        ...saved,
        booking_attachments: [],
      })
    },
  )

  it.each<[string, () => unknown]>([
    [
      'a new date alone',
      run(`UPDATE trips SET updated_at = '2030-01-01T00:00:00.000Z'`),
    ],
    ['a computed route', run(`UPDATE routes SET distance_m = 999`)],
    ['a removed route', run(`DELETE FROM routes WHERE id = 'route-1'`)],
    [
      'the coordinates that a route lookup finds',
      async () => {
        const stop = await new ItemRepository(second).findById('arrive-lisbon')
        if (!stop) throw new Error('The stop is gone.')
        const location = { name: 'Airport', lat: 1, lng: 2 }
        await new RouteRepository(second).saveComputed(
          'route-1',
          null,
          [stop],
          [{ ...stop, location }],
        )
      },
    ],
    [
      'another trip',
      run(`UPDATE items SET name = 'X' WHERE id = 'other-stop-1'`),
    ],
  ])('asks only once after %s', async (name, change) => {
    const { questions, result } = await restoreWhile(change)

    expect(questions).toHaveLength(1)
    expect(result).toBe(1)
    const after = await app.tables()
    if (name !== 'another trip') expect(after['items']).toEqual(saved['items'])
    expect(after['bookings']).toEqual(saved['bookings'])
  })

  it('loses no change that comes between two reads of the trip', async () => {
    const execute = app.db.execute.bind(app.db)
    let isChanged = false
    vi.spyOn(app.db, 'execute').mockImplementation(async (sql, params) => {
      const rows = await execute(sql, params)
      // Restore reads routes after the trip transaction releases its lock.
      if (!isChanged && sql.includes('FROM routes WHERE trip_id')) {
        isChanged = true
        await second.execute(
          `UPDATE booking_budget_overrides SET excluded = 1 - excluded
           WHERE booking_id = 'sample-flight-out'`,
        )
      }
      return rows
    })
    const { questions, changed, result } = await restoreWhile(() => undefined)

    expect(isChanged).toBe(true)
    expect(questions).toHaveLength(2)
    expect(result).toBe(0)
    expect(await app.tables()).toEqual(changed)
  })

  describe('with a test day', () => {
    const STOPPED = 'A test day of Edited is open, so Tabiki restored nothing.'
    const moveTo = (time: string) =>
      second.execute(
        `UPDATE items SET time_start = '${time}' WHERE id = 'arrive-lisbon'`,
      )
    const timeNow = async () =>
      (await new ItemRepository(second).findById('arrive-lisbon'))?.time_start
    const testDay = () =>
      new TestPlanService(new PlanSnapshotRepository(second))
    const start = () => testDay().start(TRIP, 'Edited', '2027-05-10')

    it('stops before the write when the test day starts during the question', async () => {
      const before = (await timeNow()) ?? ''
      // The trip looks the same again, and only the saved plan has the change.
      const restore = restoreWhile(async () => {
        await moveTo('05:55')
        await start()
        await moveTo(before)
      })
      await expect(restore).rejects.toThrow(STOPPED)

      expect(await testDay().putBack(TRIP)).toBe('restored')
      expect(await timeNow()).toBe('05:55')
    })

    it('asks nothing while a test day is open, and restores after its end', async () => {
      await start()
      await moveTo('05:55')
      const ask = vi.fn(() => true)
      await expect(backup.restore(archive, ask)).rejects.toThrow(STOPPED)
      expect(ask).not.toHaveBeenCalled()
      expect(await timeNow()).toBe('05:55')

      await testDay().keepChanges(TRIP)
      expect(await backup.restore(archive, ask)).toBe(1)
    })

    it('restores another trip and never touches the trip of the test day', async () => {
      await new TripRepository(app.db).delete(OTHER_TRIP)
      await backup.restore(archive, () => true)
      await start()
      await new TripRepository(app.db).delete(OTHER_TRIP)

      expect(await backup.restore(archive, () => false)).toBe(1)
      expect(await testDay().saved(TRIP)).toBeDefined()
    })
  })

  describe('the files of the tickets', () => {
    const START = 'content on this device'
    const paths = (method: 'readAttachment' | 'writeAttachment') =>
      calls[method].mock.calls.map(([path]) => path)
    let calls: {
      readAttachment: MockInstance<(path: string) => Promise<Blob>>
      writeAttachment: MockInstance<(path: string, file: Blob) => Promise<void>>
    }

    beforeEach(() => {
      const service = deviceFiles(files)
      calls = {
        readAttachment: vi.spyOn(service, 'readAttachment'),
        writeAttachment: vi.spyOn(service, 'writeAttachment'),
      }
      backup = new BackupService(app.db, service)
    })

    /** Another window changes the trip during each of the first questions. */
    const restoreInRounds = (rounds: number, last: boolean) => {
      let question = 0
      return backup.restore(archive, async () => {
        question += 1
        if (question > rounds) return last
        await second.execute(
          `UPDATE items SET name = 'Name ${question}' WHERE id = 'arrive-lisbon'`,
        )
        return true
      })
    }

    it('writes each ticket once, also after three repeated questions', async () => {
      files.set(TICKET, new Blob([START]))
      expect(await restoreInRounds(3, true)).toBe(1)

      expect(paths('writeAttachment')).toHaveLength(1)
      expect([...files.keys()].sort()).toEqual(
        [paths('writeAttachment')[0], 'other-booking/a.png'].sort(),
      )
      const rows = (await app.tables())['booking_attachments']
      expect(rows.map((row) => row['file_path'])).toContain(
        paths('writeAttachment')[0],
      )
    })

    it('leaves no new file when the person keeps the trip in the end', async () => {
      files.set(TICKET, new Blob([START]))
      const before = [...files.keys()]
      expect(await restoreInRounds(3, false)).toBe(0)

      expect(paths('writeAttachment')).toHaveLength(1)
      expect([...files.keys()]).toEqual(before)
      expect(await files.get(TICKET)?.text()).toBe(START)
    })

    it('reads a ticket once for a trip that matches the backup', async () => {
      await backup.restore(archive, () => true)
      calls.readAttachment.mockClear()
      expect(await backup.restore(archive, () => true)).toBe('identical')
      expect(paths('readAttachment').sort()).toEqual(
        [TICKET, 'other-booking/a.png'].sort(),
      )
    })

    it('reads a ticket twice to replace a trip', async () => {
      expect(await backup.restore(archive, () => true)).toBe(1)
      const reads = paths('readAttachment').filter((path) => path === TICKET)
      expect(reads).toHaveLength(2)
      expect(paths('writeAttachment')).toEqual([])
    })

    it('never writes to the path of a file that does not open', async () => {
      calls.readAttachment.mockImplementation((path) =>
        path === TICKET
          ? Promise.reject(new DOMException('Broken', 'NotReadableError'))
          : Promise.resolve(files.get(path) as Blob),
      )
      expect(await backup.restore(archive, () => true)).toBe(1)
      expect(paths('writeAttachment')).toHaveLength(1)
      expect(paths('writeAttachment')).not.toContain(TICKET)
    })
  })

  it('brings the trip back when the other window deleted it', async () => {
    // A delete in the app waits for the lock of the files, and the restore holds it.
    const { questions, result } = await restoreWhile(
      run(`DELETE FROM trips WHERE id = '${TRIP}'`),
    )
    expect(questions).toHaveLength(1)
    expect(result).toBe(1)
    expect((await app.tables())['items']).toEqual(saved['items'])
  })

  describe('with several trips', () => {
    beforeEach(() =>
      app.db.execute(
        `UPDATE trips SET name = 'Other name' WHERE id = '${OTHER_TRIP}'`,
      ),
    )
    const nameOf = async (id: string) =>
      (await app.tables())['trips'].find((row) => row['id'] === id)?.['name']
    const nameInBackup = (id: string) =>
      saved['trips'].find((row) => row['id'] === id)?.['name']

    /** Runs the answers in their order. The key is the name of the trip here. */
    async function restoreWith(steps: Ask[]) {
      const asked: string[] = []
      const result = await backup.restore(archive, (question) => {
        const { device, position, total, isRepeat } = question
        asked.push(`${device} ${position}/${total}${isRepeat ? ' again' : ''}`)
        const step = steps[asked.length - 1]
        if (!step) throw new Error('One question too many.')
        return step(question)
      })
      return { asked, result }
    }

    it('asks again only about the changed trip, and writes all in one act', async () => {
      const { asked, result } = await restoreWith([
        () => true,
        async () => {
          await second.execute(
            `UPDATE trips SET name = 'Newer', updated_at = 'x' WHERE id = '${TRIP}'`,
          )
          return true
        },
        () => false,
      ])
      expect(asked).toHaveLength(3)
      expect(asked[2]).toBe('Newer 1/1 again')
      expect(result).toBe(1)
      expect(await nameOf(TRIP)).toBe('Newer')
      expect(await nameOf(OTHER_TRIP)).toBe(nameInBackup(OTHER_TRIP))
    })

    it('never touches a trip that the person keeps', async () => {
      const { asked, result } = await restoreWith([
        ({ device }) => device === 'Other name',
        async ({ device }) => {
          await second.execute(`DELETE FROM trips WHERE id = '${TRIP}'`)
          await second.execute(
            `UPDATE items SET name = 'X' WHERE id = 'other-stop-1'`,
          )
          return device === 'Other name'
        },
        () => true,
      ])
      expect(asked[2]).toBe('Other name 1/1 again')
      expect(result).toBe(1)
      expect(await nameOf(TRIP)).toBeUndefined()
      expect(await nameOf(OTHER_TRIP)).toBe(nameInBackup(OTHER_TRIP))
    })

    it('asks about a trip that another window made meanwhile', async () => {
      await new TripRepository(app.db).delete(OTHER_TRIP)
      const { asked, result } = await restoreWith([
        async () => {
          await second.execute(
            `INSERT INTO trips SELECT '${OTHER_TRIP}', format_version, 'Made here',
               start_date, end_date, home_currency, status, body, NULL, created_at,
               updated_at FROM trips WHERE id = '${TRIP}'`,
          )
          return true
        },
        () => false,
      ])
      expect(asked[1]).toBe('Made here 1/1')
      expect(result).toBe(1)
      expect(await nameOf(OTHER_TRIP)).toBe('Made here')
      expect(await nameOf(TRIP)).toBe(nameInBackup(TRIP))
    })
  })
})

describe('A backup of a database that an older version made', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('restores to an empty device with the pins on their days', async () => {
    const old = await openAppDatabase({
      state: readDatabaseFile('version-6-rows-left-behind.db.gz'),
    })
    const expected = await old.tables()
    const archive = await backupService(old).create()

    const target = await openAppDatabase()
    await backupService(target).restore(archive, () => false)
    expect(await target.tables()).toEqual(expected)
  })

  it('is identical when the same backup comes twice', async () => {
    const old = await openAppDatabase()
    await saveFullSampleTrip(old.db)
    // Older versions kept a second copy of the tags and the budget here.
    await old.db.execute('UPDATE trips SET extra_fields = ? WHERE id = ?', [
      JSON.stringify({ tags: ['sample'], budget: { total_amount: 1 } }),
      TRIP,
    ])
    const archive = await backupService(old).create()

    const target = await openAppDatabase()
    const restore = backupService(target)
    expect(await restore.restore(archive, () => false)).toBe(2)
    const ask = vi.fn(() => false)
    expect(await restore.restore(archive, ask)).toBe('identical')
    expect(ask).not.toHaveBeenCalled()
  })
})
