import { pointOf, type Point } from '@/shared/point'

export type PhoneKind = 'iphone' | 'android' | 'other'

export interface MapPlace {
  readonly name?: string
  readonly address?: string
  readonly lat?: number
  readonly lng?: number
}

/** An iPad says that it is a Mac. A Mac has no touch screen. */
export function phoneKind(userAgent: string, touchPoints: number): PhoneKind {
  if (/Android/.test(userAgent)) return 'android'
  const isIPad = /Macintosh/.test(userAgent) && touchPoints > 1
  return /iPhone|iPad|iPod/.test(userAgent) || isIPad ? 'iphone' : 'other'
}

/**
 * The link that opens the map app of the phone. It holds only the place. The
 * table "Open in Maps" in the F6.2 design names the source of each form.
 */
export function mapsLink(
  place: MapPlace | undefined,
  stopName: string,
  phone: PhoneKind,
): string | undefined {
  const name = place?.name?.trim()
  const point = pointOf(place)
  if (point) return pinLink(point, encode(name || stopName), phone)
  const text = place?.address?.trim() || name
  return text ? searchLink(encode(text), phone) : undefined
}

/**
 * The way on foot to a near place. It starts where the map app finds the phone, so
 * Tabiki never asks for the position. A place without coordinates has no way.
 */
export function walkLink(
  place: MapPlace | undefined,
  phone: PhoneKind,
): string | undefined {
  const point = pointOf(place)
  if (!point) return undefined
  const at = `${point.lat},${point.lng}`
  return phone === 'iphone'
    ? `https://maps.apple.com/?daddr=${at}&dirflg=w`
    : `https://www.google.com/maps/dir/?api=1&destination=${at}&travelmode=walking`
}

function pinLink({ lat, lng }: Point, name: string, phone: PhoneKind): string {
  const at = `${lat},${lng}`
  if (phone === 'iphone') {
    return `https://maps.apple.com/place?coordinate=${at}&name=${name}`
  }
  if (phone === 'android') return `geo:0,0?q=${at}(${name})`
  return `https://www.google.com/maps/search/?api=1&query=${at}`
}

function searchLink(text: string, phone: PhoneKind): string {
  if (phone === 'iphone') return `https://maps.apple.com/search?query=${text}`
  if (phone === 'android') return `geo:0,0?q=${text}`
  return `https://www.google.com/maps/search/?api=1&query=${text}`
}

/** A bracket in a name would end the label of a geo link. */
function encode(text: string): string {
  return encodeURIComponent(text).replaceAll('(', '%28').replaceAll(')', '%29')
}
