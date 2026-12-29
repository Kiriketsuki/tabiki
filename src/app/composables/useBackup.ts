import { inject, ref } from 'vue'
import { storageAdvice } from '@/shared/db/storage-full'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import { BackupError } from '@/domains/trip-data/adapters/backup-records'
import {
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { keepPlannerFiles } from '@/shared/planner-files'

/** Settings and the page that opens without the frame use the same backup. */
export function useBackup() {
  const db = inject(DB_KEY, null)
  const busy = ref<'save' | 'restore' | null>(null)
  const last = ref(lastBackup())
  const message = ref('')
  const error = ref('')
  const skipped = ref<string[]>([])
  const skippedTrips = ref<string[]>([])
  const isTestDayOpen = ref(false)

  function start(action: 'save' | 'restore') {
    busy.value = action
    skippedTrips.value = []
    skipped.value = []
    error.value = message.value = ''
    isTestDayOpen.value = false
  }

  function explain(reason: unknown) {
    isTestDayOpen.value = reason instanceof TestDayOpenError
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError || reason instanceof TestDayOpenError
        ? reason.message
        : busy.value === 'save'
          ? 'Tabiki could not save a complete backup. Check your files and free space, then try again.'
          : 'Tabiki could not restore the backup. Check the ZIP file and free space, then try again.')
  }

  function endTestDay() {
    useTestDayStore().endAndAsk()
    isTestDayOpen.value = false
    error.value = ''
  }

  async function backUp() {
    if (!db || busy.value) return
    void keepPlannerFiles()
    start('save')
    try {
      const { BackupService } =
        await import('@/domains/trip-data/services/backup-service')
      const archive = await new BackupService(db).create(
        (name) => skipped.value.push(name),
        (name) => skippedTrips.value.push(name),
      )
      const result = await saveBackup(archive)
      last.value = lastBackup()
      message.value =
        result === 'download'
          ? 'Check your downloads for the ZIP file.'
          : result === 'shared'
            ? 'You shared the backup.'
            : 'You cancelled the backup.'
    } catch (reason) {
      explain(reason)
    } finally {
      busy.value = null
    }
  }

  return {
    db,
    busy,
    last,
    message,
    error,
    skipped,
    skippedTrips,
    isTestDayOpen,
    endTestDay,
    start,
    explain,
    backUp,
  }
}
