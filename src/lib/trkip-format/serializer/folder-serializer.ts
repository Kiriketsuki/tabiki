// src/lib/trkip-format/serializer/folder-serializer.ts
import type { TripFolder } from '../types/common'
import { serializeTrip } from './trip-serializer'
import { serializeDay } from './day-serializer'

export function serializeFolder(folder: TripFolder): Map<string, string> {
  const files = new Map<string, string>()

  files.set('trip.trkip', serializeTrip(folder.trip))

  for (const day of folder.days) {
    const key = `day-${day.day_number}.trkip`
    if (files.has(key)) {
      throw new Error(
        `Duplicate day_number ${day.day_number} — would overwrite ${key}`,
      )
    }
    files.set(key, serializeDay(day))
  }

  return files
}
