import { describe, it, expect, vi, beforeEach } from 'vitest'

// Mock Vue and dependencies before importing main
const mockApp = {
  use: vi.fn().mockReturnThis(),
  provide: vi.fn().mockReturnThis(),
  mount: vi.fn(),
}

vi.mock('vue', () => ({
  createApp: vi.fn(() => mockApp),
}))

vi.mock('pinia', () => ({
  createPinia: vi.fn(() => ({ install: vi.fn() })),
}))

const updateBeforeStartup = vi.fn().mockResolvedValue(false)
vi.mock('@/app/app-update', () => ({ updateBeforeStartup }))
const watchAppCopy = vi.fn()
vi.mock('@/app/app-copy', () => ({ watchAppCopy }))

const startTheme = vi.fn()
vi.mock('@/shared/theme/useThemeStore', () => ({
  useThemeStore: startTheme,
}))

// The app must start even when this step fails.
const openOnToday = vi.fn().mockRejectedValue(new Error('No trips table'))
vi.mock('@/domains/today/open-on-today', () => ({ openOnToday }))

vi.mock('@/domains/booking/services/ticket-preparation', () => ({
  keepTicketsReady: vi.fn(() => vi.fn()),
}))

vi.mock('@/app/App.vue', () => ({ default: {} }))

const router = {
  install: vi.fn(),
  isReady: vi.fn().mockResolvedValue(undefined),
  afterEach: vi.fn(),
}
vi.mock('@/app/router', () => ({ router }))

const watchPageFiles = vi.fn()
const loadPagesEarly = vi.fn()
vi.mock('@/app/page-files', () => ({ watchPageFiles, loadPagesEarly }))

vi.mock('@/shared/db/SqliteAdapter', () => ({
  SqliteAdapter: vi.fn(() => ({
    init: vi.fn().mockResolvedValue(undefined),
  })),
}))

vi.mock('@/shared/db/MigrationRunner', () => ({
  MigrationRunner: vi.fn(() => ({
    run: vi.fn().mockResolvedValue(undefined),
  })),
}))

vi.mock('@/domains/trip/repositories/TripRepository', () => ({
  TripRepository: vi.fn(() => ({
    findWithEverything: vi.fn(),
    findById: vi.fn(),
  })),
}))

vi.mock('@/shared/install-prompt', () => ({}))
vi.mock('@/shared/unsaved-words', () => ({ lookForLostWords: vi.fn() }))
vi.mock('@/shared/incoming-file', () => ({ lookForLostFiles: vi.fn() }))
vi.mock('@/app/lost-files', () => ({ checkLostFiles: vi.fn() }))

const startSharing = vi.fn()
vi.mock('@/domains/sharing/sharing', () => ({ startSharing }))

// The first test loads the whole app, and a busy machine needs more than 5 seconds.
vi.setConfig({ testTimeout: 20_000 })

describe('main.ts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The start runs once for each import.
    vi.resetModules()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('leaves the database closed when startup loads the new app', async () => {
    updateBeforeStartup.mockResolvedValueOnce(true)
    await import('@/main')
    const { SqliteAdapter } = await import('@/shared/db/SqliteAdapter')
    expect(updateBeforeStartup).toHaveBeenCalledOnce()
    expect(SqliteAdapter).not.toHaveBeenCalled()
    expect(mockApp.mount).not.toHaveBeenCalled()
  })

  it('creates the app, installs pinia and router, and mounts to #app', async () => {
    await import('@/main')
    await vi.waitFor(() => expect(mockApp.mount).toHaveBeenCalled())

    const { createApp } = await import('vue')
    const { createPinia } = await import('pinia')

    expect(createApp).toHaveBeenCalledTimes(1)
    expect(mockApp.use).toHaveBeenCalledTimes(2)
    expect(createPinia).toHaveBeenCalledTimes(1)
    expect(mockApp.mount).toHaveBeenCalledWith('#app')
    expect(startTheme).toHaveBeenCalledBefore(mockApp.mount)
    expect(openOnToday).toHaveBeenCalledBefore(mockApp.mount)
    // The app waits one second with this, and waitFor alone gives up after one second.
    await vi.waitFor(() => expect(startSharing).toHaveBeenCalledTimes(1), {
      timeout: 4000,
    })
  })

  it('watches the page files before the router opens the first page', async () => {
    await import('@/main')
    await vi.waitFor(() => expect(loadPagesEarly).toHaveBeenCalled())

    expect(watchPageFiles).toHaveBeenCalledBefore(router.isReady)
    expect(mockApp.mount).toHaveBeenCalledBefore(loadPagesEarly)
  })

  it('starts when the first page has no file', async () => {
    router.isReady.mockRejectedValueOnce(new Error('No file'))
    await import('@/main')
    await vi.waitFor(() => expect(mockApp.mount).toHaveBeenCalled())

    expect(openOnToday).not.toHaveBeenCalled()
  })
})
