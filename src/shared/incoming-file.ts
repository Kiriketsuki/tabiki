import { readTripNote, writeTripNote } from '@/shared/phone-choices'
import { readonly, shallowRef } from 'vue'
import { generateNanoid } from '@/lib/trkip-format/ids/generate-id'
import { isPhoneApp } from './phone-app'

/** "Delete all trips" removes this note, as each note that nobody names. */
const NOTE = 'tabiki:waiting-files'

/** What the note says about a file. The file itself ends with the app. */
export interface LostFile {
  /** Its booking saves the file with this ID. Two tickets can have the same name. */
  readonly id: string
  readonly name: string
}

const files = shallowRef<readonly File[]>([])
const ids = new WeakMap<File, string>()
const saving = shallowRef<File>()
const lost = shallowRef<readonly LostFile[]>([])
const failed = shallowRef(false)
const lastSaved = shallowRef(false)
const fault = shallowRef('')

/**
 * The files that another app gave to the phone app. Each one waits here until a person
 * gives it to a booking or says that nobody needs it. No page and no question may drop
 * one, because the person could think that the ticket is saved.
 */
export const waitingFiles = readonly(files)

/** These files have their booking. They stay in the list until the page moved on. */
const saved = new WeakSet<File>()

/** The booking must save the file with this ID, so that the next start finds it there. */
export function idOfFile(file: File): string {
  const id = ids.get(file) ?? `attachment-${generateNanoid()}`
  ids.set(file, id)
  return id
}

/**
 * The next start finds the names, because the files themselves end with the app. An older
 * lost name stays in the note too, until the person read it.
 */
function writeNote(): void {
  const waiting = files.value.filter((file) => !saved.has(file))
  const note: readonly LostFile[] = [
    ...lost.value,
    ...waiting.map((file) => ({ id: idOfFile(file), name: file.name })),
  ]
  try {
    writeTripNote(NOTE, note.length ? JSON.stringify(note) : undefined)
  } catch {
    // A full phone keeps no note. The file is then gone without a message.
  }
}

export function addWaitingFile(file: File): void {
  files.value = [...files.value, file]
  writeNote()
}

export function removeWaitingFile(file: File): void {
  files.value = files.value.filter((other) => other !== file)
  lastSaved.value = saved.has(file)
  fault.value = ''
  writeNote()
}

/**
 * True when a booking has the file that left the list last. A person can leave the page of
 * the question and come back, so no single page knows this.
 */
export const isLastFileSaved = readonly(lastSaved)

/** Call this at once after the save, so that no later start names this file as lost. */
export function noteSavedFile(file: File): void {
  saved.add(file)
  writeNote()
}

/**
 * The file that a booking takes at this moment. It belongs to no page, because a person
 * can leave the page during the save, and nobody may save the same file two times.
 */
export const savingFile = readonly(saving)

export function setSavingFile(file: File | undefined): void {
  saving.value = file
}

/** Why the last save failed. The next page of the question shows it too. */
export const saveFault = readonly(fault)

export function setSaveFault(words: string): void {
  fault.value = words
}

/** The files that waited when the app closed. */
export const lostFiles = readonly(lost)

const isLostFile = (value: unknown): value is LostFile =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  'name' in value &&
  typeof value.name === 'string'

/** Call this at the start, before a new file can arrive. */
export function lookForLostFiles(): void {
  if (!isPhoneApp()) return
  try {
    const note: unknown = JSON.parse(readTripNote(NOTE) ?? '[]')
    if (Array.isArray(note)) lost.value = note.filter(isLostFile)
  } catch {
    // Without a readable note, nobody knows about a lost file.
  }
}

/**
 * The phone writes the note to its disk some seconds late, and a saved ticket at once. If
 * the app closes just after a save, the old note still names the ticket.
 */
export async function forgetSavedFiles(
  isSaved: (file: LostFile) => Promise<boolean>,
): Promise<void> {
  const answers = await Promise.all(lost.value.map(isSaved))
  lost.value = lost.value.filter((_file, at) => !answers[at])
  writeNote()
}

export function forgetLostFiles(): void {
  lost.value = []
  writeNote()
}

/** True until the person read that a file did not arrive. */
export const hasFailedFile = readonly(failed)

export function reportFailedFile(isFailed: boolean): void {
  failed.value = isFailed
}
