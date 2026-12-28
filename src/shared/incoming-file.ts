import { readonly, shallowRef } from 'vue'

const files = shallowRef<readonly File[]>([])
const failed = shallowRef(false)

/**
 * The files that another app gave to the phone app. Each one waits here until a person
 * gives it to a booking or says that nobody needs it. No page and no question may drop
 * one, because the person could think that the ticket is saved.
 */
export const waitingFiles = readonly(files)

export function addWaitingFile(file: File): void {
  files.value = [...files.value, file]
}

export function removeWaitingFile(file: File): void {
  files.value = files.value.filter((other) => other !== file)
}

/** True until the person read that a file did not arrive. */
export const hasFailedFile = readonly(failed)

export function reportFailedFile(isFailed: boolean): void {
  failed.value = isFailed
}
