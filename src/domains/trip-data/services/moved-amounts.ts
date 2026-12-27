import type { TripBackup } from '../repositories/BackupRepository'

/** How much a backup or a device holds. */
export interface Amounts {
  readonly trips: number
  readonly stops: number
  readonly bookings: number
  readonly files: number
}

/** What a person sees after the way from the browser into the phone app. */
export interface Moved {
  readonly inBackup: Amounts
  readonly inApp: Amounts
}

const sum = (parts: readonly { readonly length: number }[]): number =>
  parts.reduce((total, { length }) => total + length, 0)

/** A file counts only when `hasFile` finds its content. */
export async function amountsOf(
  trips: readonly TripBackup[],
  hasFile: (path: string) => Promise<boolean>,
): Promise<Amounts> {
  let files = 0
  for (const { file_path } of trips.flatMap((trip) => trip.booking_attachments))
    if (await hasFile(file_path)) files++
  return {
    trips: trips.length,
    stops: sum(trips.map(({ items }) => items)),
    bookings: sum(trips.map(({ bookings }) => bookings)),
    files,
  }
}

export const isComplete = ({ inBackup, inApp }: Moved): boolean =>
  inBackup.trips === inApp.trips &&
  inBackup.stops === inApp.stops &&
  inBackup.bookings === inApp.bookings &&
  inBackup.files === inApp.files
