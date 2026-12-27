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

const startTheme = vi.fn()
vi.mock('@/shared/theme/useThemeStore', () => ({
  useThemeStore: startTheme,
}))

vi.mock('@/app/App.vue', () => ({ default: {} }))

vi.mock('@/app/router', () => ({
  router: { install: vi.fn() },
}))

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

const startSharing = vi.fn()
vi.mock('@/domains/sharing/sharing', () => ({ startSharing }))

describe('main.ts', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('creates the app, installs pinia and router, and mounts to #app', async () => {
    await import('@/main')

    const { createApp } = await import('vue')
    const { createPinia } = await import('pinia')

    expect(createApp).toHaveBeenCalledTimes(1)
    expect(mockApp.use).toHaveBeenCalledTimes(2)
    expect(createPinia).toHaveBeenCalledTimes(1)
    expect(mockApp.mount).toHaveBeenCalledWith('#app')
    expect(startTheme).toHaveBeenCalledBefore(mockApp.mount)
    await vi.waitFor(() => expect(startSharing).toHaveBeenCalledTimes(1))
  })
})
