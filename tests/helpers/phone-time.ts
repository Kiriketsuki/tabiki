import { vi } from 'vitest'

/** Around midnight, the date on these phones is not the date in London. */
export const PHONES = [
  {
    place: '06:00 in Singapore',
    zone: 'Asia/Singapore',
    now: '2026-12-27T22:00:00Z',
    today: '2026-12-28',
    tomorrow: '2026-12-29',
  },
  {
    place: '22:00 in New York',
    zone: 'America/New_York',
    now: '2026-12-28T03:00:00Z',
    today: '2026-12-27',
    tomorrow: '2026-12-28',
  },
] as const

/** Sets the time and the time zone of the phone. End it with `resetPhone`. */
export function setPhone({ zone, now }: { zone: string; now: string }): void {
  vi.stubEnv('TZ', zone)
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(now) })
}

export function resetPhone(): void {
  vi.unstubAllEnvs()
  vi.useRealTimers()
}
