import type { TransitMode } from '@/domains/route/models/persisted'

export interface Coordinates {
  readonly lat: number
  readonly lng: number
}

const EARTH_RADIUS_M = 6_371_000

const METERS_PER_SECOND: Record<TransitMode, number> = {
  walk: 1.4,
  cycle: 4.5,
  drive: 16.67,
  transit: 22.22,
  flight: 250,
}

function toRadians(value: number): number {
  return (value * Math.PI) / 180
}

function toDegrees(value: number): number {
  return (value * 180) / Math.PI
}

export class HaversineService {
  distanceMeters(from: Coordinates, to: Coordinates): number {
    const lat1 = toRadians(from.lat)
    const lat2 = toRadians(to.lat)
    const deltaLat = toRadians(to.lat - from.lat)
    const deltaLng = toRadians(to.lng - from.lng)

    const a =
      Math.sin(deltaLat / 2) ** 2
      + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLng / 2) ** 2
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))

    return EARTH_RADIUS_M * c
  }

  bearingDegrees(from: Coordinates, to: Coordinates): number {
    const lat1 = toRadians(from.lat)
    const lat2 = toRadians(to.lat)
    const deltaLng = toRadians(to.lng - from.lng)

    const y = Math.sin(deltaLng) * Math.cos(lat2)
    const x =
      Math.cos(lat1) * Math.sin(lat2)
      - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLng)
    const bearing = toDegrees(Math.atan2(y, x))

    return (bearing + 360) % 360
  }

  estimateDurationSeconds(distanceMeters: number, mode: TransitMode): number {
    if (distanceMeters <= 0) return 0
    const speed = METERS_PER_SECOND[mode] ?? METERS_PER_SECOND.drive
    return distanceMeters / speed
  }
}
