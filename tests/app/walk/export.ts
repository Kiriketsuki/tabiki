import type { tripFiles } from '@/domains/booking/services/phone-files'

/** Run on the empty app before the sample arrives. Android runs this function by itself. */
export async function checkExportCleanup() {
  const { Capacitor } = window as unknown as {
    Capacitor: {
      Plugins: { TripFiles?: typeof tripFiles }
      registerPlugin: (name: string) => typeof tripFiles
    }
  }
  const files =
    Capacitor.Plugins.TripFiles ?? Capacitor.registerPlugin('TripFiles')
  if ((await files.list()).paths.length)
    throw new Error('The check needs an empty app.')
  const first = {
    id: crypto.randomUUID(),
    name: 'ticket.pdf',
    type: 'application/pdf',
    size: 3,
  }
  const note = 'walk:unfinished-copy'
  const old = sessionStorage.getItem(note)
  if (!old) {
    await files.beginExport(first)
    await files.appendExport({ id: first.id, piece: 'YQ==' })
    sessionStorage.setItem(note, first.id)
    return 'reload'
  }
  sessionStorage.removeItem(note)
  if (
    await files.appendExport({ id: old, piece: 'YQ==' }).then(
      () => true,
      () => false,
    )
  )
    throw new Error('The copy of the old page stayed open after a reload.')
  const other = { ...first, id: crypto.randomUUID() }
  // The test asks about the free space. It never allocates this much.
  const full = await files
    .beginExport({ ...first, size: 8_000_000_000_000_000 })
    .then(
      () => false,
      (error: { code?: string }) => error.code === 'NO_SPACE',
    )
  if (!full)
    throw new Error('The phone did not check the room for both copies.')
  await files.beginExport(first)
  const piece = { id: first.id, piece: 'YQ==' }
  await files.appendExport(piece)
  if (
    await files.beginExport(other).then(
      () => true,
      () => false,
    )
  )
    throw new Error('The phone let a second save replace the first one.')
  await files.discardExport({ id: other.id })
  await files.appendExport(piece)
  if (
    await files.saveExport({ id: first.id }).then(
      () => true,
      () => false,
    )
  )
    throw new Error('The phone accepted a short copy.')
  await files.deleteAll()
  if (
    await files.appendExport(piece).then(
      () => true,
      () => false,
    )
  )
    throw new Error('The private copy stayed after Delete all trips.')
  return 'ready'
}
