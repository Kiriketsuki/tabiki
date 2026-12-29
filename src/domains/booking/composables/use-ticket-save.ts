import { ref } from 'vue'
import { saveFile, FileSaveError } from '@/shared/save-file'

/** A failed download does not mean that the ticket in the booking is missing. */
export function useTicketSave() {
  const saving = ref(false)
  const notice = ref('')
  const error = ref('')
  let generation = 0

  function clear() {
    generation++
    notice.value = error.value = ''
  }

  async function save(file: Blob, name: string, type = 'application/pdf') {
    if (saving.value) return
    clear()
    const current = generation
    saving.value = true
    try {
      const result = await saveFile(file, name, { type })
      if (current !== generation) return
      if (result === 'saved')
        notice.value = 'You saved the file in the folder you chose.'
      if (result === 'cancelled') notice.value = 'No file was saved.'
    } catch (reason) {
      if (current === generation)
        error.value =
          reason instanceof FileSaveError
            ? reason.message
            : 'Tabiki could not save the file. Try again.'
    } finally {
      saving.value = false
    }
  }
  return { saving, notice, error, save, clear }
}
