import { TripSize } from '@/lib/trkip-format/trip-size'

export function adaptPaste(content: string): Map<string, string> {
  new TripSize().addText(content)
  return new Map([['input.trkip', content]])
}
