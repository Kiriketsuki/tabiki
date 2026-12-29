import { STOPS } from '../walk/lines'

export const EDIT = 'TrainToBelem'
export const TEST_APP = 'app.tabiki.test'

/** aapt names the package in the first line of its report. */
function version(report: string): number {
  const value = /^package: name='([^']+)' versionCode='(\d+)'/m.exec(report)
  if (value?.[1] !== TEST_APP) throw new Error('This is not Tabiki Test.')
  return Number(value[2])
}

export function checkTarget(
  virtual: string,
  installed: string,
  older: string,
  newer: string,
) {
  if (virtual !== '1' || installed !== '')
    throw new Error('Start with a new virtual phone without Tabiki Test.')
  const from = version(older)
  const to = version(newer)
  if (from < 7 || to <= from)
    throw new Error('Start at build 7 or later and update to a newer build.')
  return { from, to }
}

/** Read only the visible words and bounds of the Android accessibility tree. */
export function point(
  xml: string,
  label: RegExp,
): [number, number] | undefined {
  for (const [node] of xml.matchAll(/<node\s[^>]+>/g)) {
    if (node.includes('enabled="false"')) continue
    const words = [...node.matchAll(/\s(?:text|content-desc)="([^"]+)"/g)]
    if (!words.some(([, word]) => label.test(word.replace(/&#10;|\n/g, ' '))))
      continue
    const box = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node)
    if (!box) continue
    const [x, y, right, bottom] = box.slice(1).map(Number)
    if (x < right && y < bottom)
      return [Math.floor((x + right) / 2), Math.floor((y + bottom) / 2)]
  }
}

/** The same count can hide a different stop or a second file. */
export const ROWS = [
  "SELECT 'stop|' || id || '|' || name AS line FROM items",
  "UNION ALL SELECT 'file|' || booking_id || '|' || filename FROM booking_attachments",
  'ORDER BY 1',
].join(' ')

export function checkTrip(lines: string, before?: string) {
  const rows = lines.split('\n')
  if (rows.filter((row) => row.startsWith('stop|')).length !== STOPS)
    throw new Error('The trip does not have all 40 stops.')
  if (!rows.includes(`stop|metro-to-hotel|${EDIT}`))
    throw new Error('The edit to the metro stop did not stay.')
  if (
    rows.length !== STOPS + 1 ||
    !rows.includes('file|sample-flight-out|ticket.pdf')
  )
    throw new Error('The bookings must have only the original ticket.')
  if (before !== undefined && lines !== before)
    throw new Error('The update changed another stop.')
}
