import { createApp } from 'vue'
import { measure, traceWrites } from '@/shared/measure' // @measure
import { createPinia } from 'pinia'
import App from './app/App.vue'
import { router } from './app/router'
import { watchAppCopy } from './app/app-copy'
import { updateBeforeStartup } from './app/app-update'
import { announceBoot } from './app/boot-announcer'
import '@/shared/install-prompt'
import { untilPageStays } from './app/leaving'
import { loadPagesEarly, watchPageFiles } from './app/page-files'
import { openOnToday } from '@/domains/today/open-on-today'
import { forgetUnconfirmedBackup } from '@/domains/trip-data/adapters/backup-notes'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import {
  DB_KEY,
  EXISTS_BY_SLUG_KEY,
  FIND_EXISTING_TRIP_KEY,
} from '@/domains/trip-data/injection-keys'
import { deleteLateTraces } from '@/shared/db/delete-traces'
import { MigrationRunner } from '@/shared/db/MigrationRunner'
import { migrations } from '@/shared/db/migrations'
import { SqliteAdapter, type ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { keepTripsAtStart } from '@/shared/db/persistent-storage'
import { logger } from '@/shared/logger'
import { recordFault, recordTime } from '@/shared/report-log'
import { isPhoneApp } from '@/shared/phone-app'
import { lookForLostFiles } from '@/shared/incoming-file'
import { checkLostFiles } from './app/lost-files'
import { lookForLostWords } from '@/shared/unsaved-words'
import { DATABASE_FAILED_KEY } from '@/shared/db/database-status'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { cleanAttachments } from '@/domains/booking/services/attachment-cleanup'

import './styles/tokens.css'
import './styles/base.css'
import './styles/boot.css'

/**
 * The database does one thing at a time, and Safari is slow at each. The first
 * screen reads first, so all other work waits for a moment.
 */
const WORK_AFTER_MS = 1_000
const afterFirstScreen = (work: () => void): void => {
  setTimeout(work, WORK_AFTER_MS)
}

/** Loads the sharing code after the start, so that the first screen stays fast. */
function sendWaitingPublishes(db: ISqliteAdapter): void {
  import('@/domains/sharing/sharing')
    .then(({ startSharing }) => startSharing(db))
    .catch((error: unknown) => {
      console.error('Tabiki could not start sharing', error)
    })
}

/** Gets the font maps of PDF tickets, so that they also open in the plane. */
function prepareTicketsBeforeTrips(db: ISqliteAdapter): void {
  import('@/domains/booking/services/ticket-preparation')
    .then(({ keepTicketsReady }) => {
      const openTripId = () => {
        const { slug } = router.currentRoute.value.params
        return typeof slug === 'string' ? slug : undefined
      }
      const prepare = keepTicketsReady(db, openTripId)
      router.afterEach((to, from) => {
        if (to.params.slug !== from.params.slug) prepare()
      })
    })
    .catch((error: unknown) => {
      logger.error('[tickets] the preparation did not start', error)
    })
}

/** The bars, the back button, files and links. The web app never loads this. */
function startPhoneParts(): void {
  Promise.all([
    import('./app/phone-back'),
    import('./app/phone-bars'),
    import('./app/phone-incoming'),
    import('./app/phone-links'),
  ])
    .then(
      ([
        { watchBackButton },
        { keepBarsReadable },
        { receiveFiles },
        { receiveLinks },
      ]) => {
        keepBarsReadable()
        return Promise.all([
          watchBackButton(router),
          receiveFiles(router),
          receiveLinks(router),
        ])
      },
    )
    .catch((error: unknown) => {
      logger.error('[phone] a part of the phone app did not start', error)
    })
}

/** The phone app keeps the trips in the database of the phone (#262). */
async function openDatabase() {
  if (isPhoneApp()) {
    const { PhoneSqliteAdapter, tripDatabase } =
      await import('@/shared/db/PhoneSqliteAdapter')
    const { startPhoneChoices } =
      await import('@/domains/sharing/services/planner-session')
    const db = new PhoneSqliteAdapter()
    try {
      await db.init()
    } finally {
      // The native open first finishes any interrupted decision. Even a damaged
      // database must leave the recovery screen a way to delete the old trips.
      if (await startPhoneChoices(tripDatabase)) readPhoneNotes()
    }
    return db
  }
  const db = new SqliteAdapter()
  await db.init()
  return db
}

function readPhoneNotes() {
  forgetUnconfirmedBackup()
  lookForLostFiles()
}

/** The list of trips tells it to the person, so the app must open there and not on Today. */
async function cameBackFromACopy(): Promise<boolean> {
  if (!isPhoneApp()) return false
  try {
    const { phoneBackupState } = await import('@/shared/phone-backup')
    return (await phoneBackupState()).wasRestored === true
  } catch (error) {
    logger.error('[backup] the phone does not tell about its copy', error)
    return false
  }
}

async function provideDatabase(
  app: ReturnType<typeof createApp>,
): Promise<ISqliteAdapter> {
  // E2E test hook — Playwright injects a mock in-memory DB via window.__e2e_db__
  // before any page scripts run, allowing full UI testing without real OPFS/wa-sqlite.
  const e2eDb = (window as unknown as Record<string, unknown>)['__e2e_db__'] as
    | ISqliteAdapter
    | undefined

  if (e2eDb) {
    readPhoneNotes()
    app.provide(DB_KEY, e2eDb)
    return e2eDb
  }

  const db = await openDatabase()
  traceWrites?.(db) // @measure

  const migrationRunner = new MigrationRunner(db)
  await migrationRunner.run(migrations)
  if ('ticketCheck' in db && db.ticketCheck)
    afterFirstScreen(() => {
      import('@/domains/booking/services/phone-ticket-cleanup')
        .then(({ checkPhoneTickets }) => checkPhoneTickets(db))
        .catch(() => logger.error('[phone] could not check the tickets'))
    })
  else afterFirstScreen(() => void cleanAttachments(db, { startup: true }))
  if (isPhoneApp())
    afterFirstScreen(() => {
      import('./app/phone-trip-notes')
        .then(({ forgetMissingTripNotes }) => forgetMissingTripNotes(db))
        .catch(() => logger.error('[phone] could not check the trip notes'))
    })
  keepTripsAtStart()

  const tripRepo = new TripRepository(db)

  app.provide(DB_KEY, db)
  app.provide(FIND_EXISTING_TRIP_KEY, (slug: string) =>
    tripRepo.findWithEverything(slug),
  )
  app.provide(EXISTS_BY_SLUG_KEY, async (slug: string) => {
    const trip = await tripRepo.findById(slug)
    return trip !== null
  })
  return db
}

async function bootstrap(): Promise<void> {
  if (await updateBeforeStartup()) return
  const started = measure?.('start') // @measure
  await deleteLateTraces()
  lookForLostWords()
  const app = createApp(App)

  const pinia = createPinia()
  app.use(pinia)
  // The store sets the colours when it starts, so start it before the first page.
  useThemeStore(pinia)
  watchPageFiles(router)
  app.use(router)
  // The router reports a first page without a file only once, and the database
  // often opens later. A question after that report never gets an answer.
  const firstPage = router.isReady()
  void firstPage.catch(() => undefined)
  const stopAnnouncing = announceBoot()
  const opened = measure?.('database.open') // @measure

  try {
    const db = await provideDatabase(app)
    opened?.() // @measure
    await checkLostFiles(db)
    afterFirstScreen(() => sendWaitingPublishes(db))
    prepareTicketsBeforeTrips(db)
    await firstPage
      .then(async () => {
        if (!(await cameBackFromACopy())) await openOnToday(router, db)
      })
      .catch((error: unknown) => {
        // The app then starts on its normal first page.
        logger.error('[today] the app did not open on Today', error)
      })
  } catch (error) {
    opened?.(true) // @measure
    await untilPageStays()
    recordFault('fault:database')
    console.error('Failed to initialize SQLite adapter at startup', error)
    app.provide(DATABASE_FAILED_KEY, true)
  }

  stopAnnouncing()
  app.mount('#app')
  recordTime('start', performance.now())
  started?.() // @measure
  void watchAppCopy()
  if (isPhoneApp()) startPhoneParts()
  loadPagesEarly(router)
}

const { documentElement: page } = document
// boot.js found a reason not to start, or it opens the link at the new address.
if (
  !page.hasAttribute('data-browser-issue') &&
  !page.hasAttribute('data-moving')
) {
  void bootstrap()
}
