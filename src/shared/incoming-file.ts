import { readonly, shallowRef } from 'vue'
import { isPhoneApp } from './phone-app'

/** "Delete all trips" removes this note, as each note that nobody names. */
const NOTE = 'tabiki:waiting-files'

const files = shallowRef<readonly File[]>([])
const saving = shallowRef<File>()
const lost = shallowRef<readonly string[]>([])
const failed = shallowRef(false)

/**
 * The files that another app gave to the phone app. Each one waits here until a person
 * gives it to a booking or says that nobody needs it. No page and no question may drop
 * one, because the person could think that the ticket is saved.
 */
export const waitingFiles = readonly(files)

/** The next start finds the names, because the files themselves end with the app. */
function setFiles(next: readonly File[]): void {
  files.value = next
  try {
    const names = next.map(({ name }) => name)
    if (names.length) localStorage.setItem(NOTE, JSON.stringify(names))
    else localStorage.removeItem(NOTE)
  } catch {
    // A full phone keeps no note. The file is then gone without a message.
  }
}

export function addWaitingFile(file: File): void {
  setFiles([...files.value, file])
}

export function removeWaitingFile(file: File): void {
  setFiles(files.value.filter((other) => other !== file))
}

/**
 * The file that a booking takes at this moment. It belongs to no page, because a person
 * can leave the page during the save, and nobody may save the same file two times.
 */
export const savingFile = readonly(saving)

export function setSavingFile(file: File | undefined): void {
  saving.value = file
}

/** The names of the files that waited when the app closed. */
export const lostFiles = readonly(lost)

/** Call this at the start, before a new file can arrive. */
export function lookForLostFiles(): void {
  if (!isPhoneApp()) return
  try {
    const names: unknown = JSON.parse(localStorage.getItem(NOTE) ?? '[]')
    localStorage.removeItem(NOTE)
    if (Array.isArray(names))
      lost.value = names.filter((name) => typeof name === 'string')
  } catch {
    // Without a readable note, nobody knows about a lost file.
  }
}

export function forgetLostFiles(): void {
  lost.value = []
}

/** True until the person read that a file did not arrive. */
export const hasFailedFile = readonly(failed)

export function reportFailedFile(isFailed: boolean): void {
  failed.value = isFailed
}
