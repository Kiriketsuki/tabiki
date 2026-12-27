import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import FormWizardDays from '@/domains/trip-data/components/FormWizardDays.vue'
import { useFormBuilder } from '@/domains/trip-data/composables/use-form-builder'
import { PHONES, resetPhone, setPhone } from '@test/helpers/phone-time'

afterEach(resetPhone)

describe.each(PHONES)('the days of the trip builder at $place', (phone) => {
  it('count on from the first day of the trip', () => {
    setPhone(phone)
    // The clock in New York goes forward on 14 March 2027.
    const { updateTrip, addDay, daysData, serialize } = useFormBuilder()
    updateTrip({
      name: 'Spring',
      start_date: '2027-03-13',
      end_date: '2027-03-15',
    })
    for (let day = 0; day < 3; day += 1) addDay()
    const files = JSON.stringify([...serialize()])
    for (const date of ['2027-03-13', '2027-03-14', '2027-03-15']) {
      expect(files).toContain(`date: ${date}`)
    }

    const view = mount(FormWizardDays, {
      props: { days: daysData.value, startDate: '2027-03-13' },
    })
    const shown = view.findAll('.day-card').map((card) => card.text())
    expect(shown).toHaveLength(3)
    expect(shown[0]).toContain('Sat, Mar 13')
    expect(shown[1]).toContain('Sun, Mar 14')
    expect(shown[2]).toContain('Mon, Mar 15')
  })
})

it('gives the next test its own time zone back', () => {
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone
  const before = zone()
  setPhone(PHONES[before === PHONES[0].zone ? 1 : 0])
  expect(zone()).not.toBe(before)
  resetPhone()
  expect(zone()).toBe(before)
})
