import type { tripFiles } from '@/domains/booking/services/phone-files'

/** The phone has a ticket, a partial export and a report in a read-only folder. */
export async function checkReportCleanup() {
  // Playwright also runs this function by itself inside the Android page.
  const { Capacitor } = window as unknown as {
    Capacitor: {
      Plugins: { TripFiles?: typeof tripFiles }
      registerPlugin: (name: string) => typeof tripFiles
    }
  }
  const files =
    Capacitor.Plugins.TripFiles ?? Capacitor.registerPlugin('TripFiles')
  if (!(await files.list()).paths.length)
    throw new Error('The test needs a ticket.')
  const id = crypto.randomUUID()
  await files.beginExport({
    id,
    name: 'ticket.pdf',
    type: 'application/pdf',
    size: 3,
  })
  const piece = { id, piece: 'YQ==' }
  await files.appendExport(piece)
  const refused = await files.deleteAll().then(
    () => false,
    () => true,
  )
  if ((await files.list()).paths.length) throw new Error('The ticket stayed.')
  if (
    await files.appendExport(piece).then(
      () => true,
      () => false,
    )
  )
    throw new Error('The private copy stayed.')
  if (!refused) throw new Error('The phone did not say that the report stayed.')
}
