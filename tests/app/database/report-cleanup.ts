import type { TripFiles } from '@/domains/booking/services/phone-files'

/** Each virtual phone has a ticket and a report in a read-only folder. */
export async function checkReportCleanup() {
  // Playwright also runs this function by itself inside the Android page.
  const { Capacitor } = window as unknown as {
    Capacitor: {
      Plugins: { TripFiles?: TripFiles }
      registerPlugin: (name: string) => TripFiles
    }
  }
  const files =
    Capacitor.Plugins.TripFiles ?? Capacitor.registerPlugin('TripFiles')
  if (!(await files.list()).paths.length)
    throw new Error('The test needs a ticket.')
  const refused = await files.deleteAll().then(
    () => false,
    () => true,
  )
  if ((await files.list()).paths.length) throw new Error('The ticket stayed.')
  if (!refused) throw new Error('The phone did not say that the report stayed.')
}
