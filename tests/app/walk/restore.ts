/** Try both choices for an edited trip in Settings on each phone. */
import { phoneFiles } from '@/domains/booking/services/phone-files'
import { tripDatabase } from '@/shared/db/PhoneSqliteAdapter'
import { checkCopies, type Copies } from './check-copies'
import { tap, text, until } from './controls'

async function checkPhone(left: Copies) {
  if (navigator.onLine) throw new Error('The restore walk needs flight mode.')
  const files = phoneFiles()
  await checkCopies(left, {
    rows: async (sql) => (await tripDatabase.run({ sql, values: [] })).rows,
    get: files.get,
    paths: files.paths,
  })
}

/** Give Settings a ZIP without opening the system dialog. */
export function chooseBackup(backup: Blob) {
  const files = new DataTransfer()
  files.items.add(new File([backup], 'backup.zip', { type: 'application/zip' }))
  const input = document.querySelector<HTMLInputElement>(
    'input[aria-label="Choose a backup"]',
  )
  if (!input) throw new Error('Not there: the choice of a backup')
  input.files = files.files
  input.dispatchEvent(new Event('change'))
}

/** Offer the same edited backup for each answer. */
export async function restoreEdit(edited: Blob) {
  await text('restored 2 trips')
  await checkPhone('original')
  async function answer(choice: string) {
    chooseBackup(edited)
    await until('the changed booking and its ticket', () => {
      const question = document.querySelector('.restore-dialog')?.textContent
      return (
        question?.includes('Other sample') &&
        question.includes('Other flight') &&
        question.includes('other.pdf')
      )
    })
    await tap(choice, '.restore-dialog')
  }
  await answer('Keep my trip')
  await text('restored no trips')
  await checkPhone('original')
  await answer('Replace with the backup')
  await text('restored one trip')
  await checkPhone('edited')
  chooseBackup(edited)
  await text('Your trips already match this backup.')
  await checkPhone('edited')
}

/** Wait for the list from the new process before reading the files again. */
export async function checkAfterRestart() {
  await until(
    'both sample trips',
    () =>
      document.querySelector('[data-trip-id="portugal-sample"]') &&
      document.querySelector('[data-trip-id="second"]'),
  )
  await checkPhone('edited')
}
