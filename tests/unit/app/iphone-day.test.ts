// @vitest-environment node
import { expect, it, vi } from 'vitest'
import { setTimeout as wait } from 'node:timers/promises'
import { checkDayPicture } from '@test/app/walk/day-picture'

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }))

it('accepts a map at both limits without taking another picture', async () => {
  const read = vi.fn(() => ({ colours: 250, largest: 0.75 }))
  const keep = vi.fn()
  await checkDayPicture('sample', read, keep)
  expect(read).toHaveBeenCalledExactlyOnceWith('day')
  expect(keep).not.toHaveBeenCalled()
  expect(wait).not.toHaveBeenCalled()
})

it.each([
  { colours: 1, largest: 1 },
  { colours: 249, largest: 0.5 },
  { colours: 300, largest: 0.76 },
])(
  'keeps a blank first picture as a failure even if the day comes later, %j',
  async (first) => {
    const events: string[] = []
    vi.mocked(wait).mockImplementationOnce((ms) => {
      events.push(String(ms))
      return Promise.resolve()
    })
    const read = (part: string) => {
      events.push(part)
      return part === 'day' ? first : { colours: 500, largest: 0.45 }
    }
    const keep = () => {
      events.push('log')
    }
    await expect(checkDayPicture('sample', read, keep)).rejects.toThrow(
      'The map is empty: sample',
    )
    expect(events).toEqual(['day', 'log', '40000', 'day-later', 'log'])
  },
)
