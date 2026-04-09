import { describe, expect, it } from 'vitest'
import { HaversineService } from '@/domains/route/services/HaversineService'

describe('HaversineService', () => {
  const service = new HaversineService()

  it('computes distance within 0.1% of a known reference pair', () => {
    const distance = service.distanceMeters(
      { lat: 35.6586, lng: 139.7454 },
      { lat: 35.6932, lng: 139.7044 },
    )

    const reference = 5_340.153272409502
    const errorRatio = Math.abs(distance - reference) / reference

    expect(errorRatio).toBeLessThan(0.001)
  })

  it('computes an initial bearing', () => {
    const bearing = service.bearingDegrees(
      { lat: 35.6586, lng: 139.7454 },
      { lat: 35.6932, lng: 139.7044 },
    )

    expect(bearing).toBeGreaterThan(300)
    expect(bearing).toBeLessThan(320)
  })

  it('estimates duration from mode speed', () => {
    expect(service.estimateDurationSeconds(1_400, 'walk')).toBeCloseTo(1000, 0)
    expect(service.estimateDurationSeconds(1_400, 'drive')).toBeLessThan(100)
    expect(service.estimateDurationSeconds(0, 'flight')).toBe(0)
  })
})
