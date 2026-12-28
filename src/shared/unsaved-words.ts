import { onScopeDispose, readonly, ref, watch } from 'vue'
import { isPhoneApp } from './phone-app'

/** "Delete all trips" removes this note, as each note that nobody names. */
const MARK = 'tabiki:unsaved-words'
const formsWithWords = new Set<symbol>()

function writeMark(): void {
  try {
    if (formsWithWords.size) localStorage.setItem(MARK, '1')
    else localStorage.removeItem(MARK)
  } catch {
    // A full phone keeps no note. The words are then gone without a message.
  }
}

/**
 * Leaves a note while a form holds words that nobody saved. A phone can end the page
 * at any moment, and the next page then finds the note. Call this in the setup of the
 * form.
 */
export function markUnsavedWords(isChanged: () => boolean): void {
  if (!isPhoneApp()) return
  const form = Symbol('form')
  const set = (hasWords: boolean): void => {
    if (hasWords) formsWithWords.add(form)
    else formsWithWords.delete(form)
    writeMark()
  }
  watch(isChanged, set)
  if (isChanged()) set(true)
  onScopeDispose(() => set(false))
}

const wereLost = ref(false)
/** True when the page before this one ended with words that nobody saved. */
export const wordsWereLost = readonly(wereLost)

/** Call this at the start, before a form can write its own note. */
export function lookForLostWords(): void {
  if (!isPhoneApp()) return
  try {
    wereLost.value = localStorage.getItem(MARK) !== null
    localStorage.removeItem(MARK)
  } catch {
    // Without the note, nobody knows about lost words.
  }
}

export function forgetLostWords(): void {
  wereLost.value = false
}
