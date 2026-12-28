import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import MoveIn from '@/domains/trip-data/components/MoveIn.vue'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'

const shell = vi.hoisted(() => ({ appId: '' }))
vi.mock('../../../../../capacitor.config', () => ({ default: shell }))

const NOTHING = { trips: [], files: [] }
const AMOUNTS = { trips: 2, stops: 40, bookings: 4, files: 3 }

async function openBackup(
  answer: () => ReturnType<BackupService['moveIn']>,
  appId = 'app.tabiki',
) {
  shell.appId = appId
  vi.spyOn(BackupService.prototype, 'moveIn').mockImplementation(answer)
  const page = mount(MoveIn, {
    global: { provide: { [DB_KEY as symbol]: {} as ISqliteAdapter } },
  })
  const input = page.get('input')
  Object.defineProperty(input.element, 'files', {
    value: [{ arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) }],
  })
  await input.trigger('change')
  await flushPromises()
  return page
}

describe('The way over from the browser', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows equal numbers and names the place for the next change', async () => {
    const page = await openBackup(() =>
      Promise.resolve({ leftOut: NOTHING, inBackup: AMOUNTS, inApp: AMOUNTS }),
    )
    const rows = page.findAll('tbody tr').map((row) => row.text())
    expect(rows).toEqual(['Trips22', 'Stops4040', 'Bookings44', 'Files33'])
    expect(page.get('[role=status]').text()).toContain('only here')
    expect(page.emitted('moved')).toHaveLength(1)
    await page.get('button').trigger('click')
    expect(page.emitted('done')).toHaveLength(1)
  })

  it('keeps the trips in the browser while this is the test app', async () => {
    const page = await openBackup(
      () =>
        Promise.resolve({
          leftOut: NOTHING,
          inBackup: AMOUNTS,
          inApp: AMOUNTS,
        }),
      'app.tabiki.test',
    )
    const text = page.get('[role=status]').text()
    expect(text).toContain('go on with your trips in the browser')
    expect(text).not.toContain('only here')
  })

  it('sends the person back to the browser when a file is missing', async () => {
    const page = await openBackup(() =>
      Promise.resolve({
        leftOut: NOTHING,
        inBackup: AMOUNTS,
        inApp: { ...AMOUNTS, files: 2 },
      }),
    )
    expect(page.get('[role=alert]').text()).toContain('numbers differ')
    expect(page.find('[role=status]').exists()).toBe(false)
  })

  it('names what the browser could not read', async () => {
    const page = await openBackup(() =>
      Promise.resolve({
        inBackup: AMOUNTS,
        inApp: AMOUNTS,
        leftOut: { trips: ['Weekend'], files: ['ticket.pdf'] },
      }),
    )
    expect(page.get('h2').text()).toBe('Something is missing here')
    expect(page.get('[role=alert]').text()).toContain('could not read these')
    expect(
      page.findAll('.move-in__missing li').map((row) => row.text()),
    ).toEqual(['Weekend', 'ticket.pdf'])
  })

  it('keeps the button when the file is not a backup', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const page = await openBackup(() =>
      Promise.reject(new BackupError('This is not a backup.')),
    )
    expect(page.get('[role=alert]').text()).toBe('This is not a backup.')
    expect(page.get('button').text()).toBe('Open the backup')
    expect(page.emitted('moved')).toBeUndefined()
  })
})
