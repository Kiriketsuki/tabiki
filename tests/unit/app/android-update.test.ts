// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { adb } from '@test/app/android-phone'
import { chooseBackup } from '@test/app/update/screen'

vi.mock('@test/app/android-phone', () => ({ adb: vi.fn(), START_LIMIT: 0 }))
vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }))

it('closes the comparison with Done before looking for the trip', async () => {
  // Build 7 also has a row called Trips. Tapping it leaves the table open.
  const screens = [
    '<node text="Open the backup" bounds="[0,0][20,20]" />',
    '<node text="update-trip.zip" bounds="[0,20][20,40]" />',
    `<node text="Trips" bounds="[0,40][20,60]" />
     <node text="All numbers are equal." bounds="[0,60][20,80]" />
     <node text="Done" bounds="[0,80][20,100]" />`,
    '<node text="Portugal Sample · Europe" bounds="[0,100][20,120]" />',
  ]
  const taps: string[] = []
  let last = -1
  vi.mocked(adb).mockImplementation((command, ...args) => {
    if (command === 'cat') {
      last = taps.length
      return screens[last] ?? ''
    }
    if (command === 'input') taps.push(args.join(' '))
    return ''
  })

  await chooseBackup()
  expect(taps).toEqual(['tap 10 10', 'tap 10 30', 'tap 10 90'])
  expect(last).toBe(3)
})
