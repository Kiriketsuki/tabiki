import { onBeforeUnmount, type ShallowRef } from 'vue'
import { useSafeQuestion } from './use-safe-question'

/** The words of one question before a loss. */
export interface Question {
  readonly question: string
  readonly note?: string
  readonly isFinal?: boolean
  readonly keepLabel: string
  readonly loseLabel: string
}

interface OpenQuestion {
  readonly words: Question
  readonly answer: (isSure: boolean) => void
}

/**
 * Lets a longer work wait for an answer, as the plain question of the browser did.
 * A step back and a page that goes away give the safe answer, so the work never
 * waits for ever.
 */
export function useAsk(control: () => HTMLElement | null | undefined): {
  readonly open: Readonly<ShallowRef<OpenQuestion | undefined>>
  readonly signal: AbortSignal
  readonly ask: (words: Question) => Promise<boolean>
  readonly keep: () => Promise<void>
  readonly lose: () => void
} {
  const { asked, ask, keep, close } = useSafeQuestion<OpenQuestion>(
    control,
    (question) => question.answer(false),
  )
  const page = new AbortController()
  onBeforeUnmount(() => {
    page.abort()
    asked.value?.answer(false)
    close()
  })

  return {
    open: asked,
    signal: page.signal,
    ask: (words) =>
      new Promise((answer) => {
        // The page can go away while the caller prepares the next question.
        if (page.signal.aborted) return answer(false)
        asked.value?.answer(false)
        ask({ words, answer })
      }),
    keep,
    lose: () => {
      const question = asked.value
      close()
      question?.answer(true)
    },
  }
}
