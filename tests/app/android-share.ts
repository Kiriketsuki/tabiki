import { execFileSync } from 'node:child_process'
import { ACTIVITY, adb } from './android-phone'

/**
 * The default delay until a note is on the disk is five seconds. A batch of notes can
 * reach the disk earlier or later.
 */
export const NOTE_MS = 10_000

export const TICKET_FROM_AN_APP = 'from-an-email.pdf'
/** Gives the file to Tabiki as another app does. */
export const share = (name = TICKET_FROM_AN_APP) => {
  const files = 'content://media/external/file'
  execFileSync('adb', [
    'push',
    'tests/fixtures/ticket.pdf',
    `/sdcard/Download/${name}`,
  ])
  adb(
    'content call --method scan_volume --uri content://media --arg external_primary',
  )
  const found = adb(
    `content query --uri ${files} --projection _id --where "_display_name='${name}'"`,
  )
  const id = /_id=(\d+)/.exec(found)?.[1]
  if (!id) throw new Error('Android did not find the sample PDF.')
  adb(
    // A real app gives the right to read with the shared file. This command gives it
    // only for the address after -d.
    `am start -a android.intent.action.SEND -t application/pdf ` +
      `-d ${files}/${id} --eu android.intent.extra.STREAM ${files}/${id} ` +
      `--grant-read-uri-permission -n ${ACTIVITY}`,
  )
}
