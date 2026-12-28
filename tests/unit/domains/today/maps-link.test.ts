import { describe, expect, it } from 'vitest'
import { mapsLink, phoneKind, walkLink } from '@/domains/today/maps-link'

const TOWER = {
  name: 'Clérigos Tower (north)',
  address: 'Rua do Exemplo 1, Porto',
  lat: 41.1458,
  lng: -8.6139,
}
const TEXT_ONLY = { address: 'Rua do Exemplo 12, Porto' }

describe('Open in Maps in section 1 of the design', () => {
  it.each([
    [
      'iPhone',
      'iphone',
      'https://maps.apple.com/place?coordinate=41.1458,-8.6139&name=Cl%C3%A9rigos%20Tower%20%28north%29',
      'https://maps.apple.com/search?query=Rua%20do%20Exemplo%2012%2C%20Porto',
    ],
    [
      'Android',
      'android',
      'geo:0,0?q=41.1458,-8.6139(Cl%C3%A9rigos%20Tower%20%28north%29)',
      'geo:0,0?q=Rua%20do%20Exemplo%2012%2C%20Porto',
    ],
    [
      'Other',
      'other',
      'https://www.google.com/maps/search/?api=1&query=41.1458,-8.6139',
      'https://www.google.com/maps/search/?api=1&query=Rua%20do%20Exemplo%2012%2C%20Porto',
    ],
  ] as const)('%s', (_row, phone, withCoordinates, withText) => {
    expect(mapsLink(TOWER, 'Climb', phone)).toBe(withCoordinates)
    expect(mapsLink(TEXT_ONLY, 'Check in', phone)).toBe(withText)
  })

  it('uses the place name without an address', () => {
    expect(mapsLink({ name: 'Rossio Square' }, 'Train', 'android')).toBe(
      'geo:0,0?q=Rossio%20Square',
    )
  })

  it('names a pin after the stop when the place has no name', () => {
    expect(mapsLink({ lat: 1, lng: 2 }, 'Picnic', 'android')).toBe(
      'geo:0,0?q=1,2(Picnic)',
    )
  })

  it.each([
    ['nothing', undefined],
    ['blank text', { name: ' ', address: '' }],
    ['the coordinates 0, 0', { lat: 0, lng: 0 }],
  ])('gives no link for %s', (_name, place) => {
    expect(mapsLink(place, 'Rest', 'iphone')).toBeUndefined()
  })
})

describe('the way on foot', () => {
  it('holds only the place', () => {
    expect(walkLink(TOWER, 'iphone')).toBe(
      'https://maps.apple.com/?daddr=41.1458,-8.6139&dirflg=w',
    )
    expect(walkLink(TOWER, 'android')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=41.1458,-8.6139&travelmode=walking',
    )
  })

  it('needs the coordinates', () => {
    expect(walkLink(TEXT_ONLY, 'iphone')).toBeUndefined()
    expect(walkLink({ lat: 0, lng: 0 }, 'android')).toBeUndefined()
  })
})

describe('the kind of phone', () => {
  it.each([
    ['iphone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', 5],
    // An iPad says that it is a Mac, but a Mac has no touch screen.
    ['iphone', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5],
    ['other', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0],
    ['android', 'Mozilla/5.0 (Linux; Android 15; Pixel 7)', 5],
    ['other', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10],
  ])('is %s for %s with %i touch points', (kind, userAgent, touchPoints) => {
    expect(phoneKind(userAgent, touchPoints)).toBe(kind)
  })
})
