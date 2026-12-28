import { afterEach, expect, it } from 'vitest'
import { PHONES, resetPhone, setPhone } from '@test/helpers/phone-time'

afterEach(resetPhone)

it('gives the next test its own time zone back', () => {
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
  const before = zone()
  setPhone(PHONES[before === PHONES[0].zone ? 1 : 0])
  expect(zone()).not.toBe(before)
  resetPhone()
  expect(zone()).toBe(before)
})
