import { nextTick, onBeforeUnmount, type Ref } from 'vue'
import { afterPaint } from '@/shared/after-paint'
import type { DayExpansion } from './use-day-expansion'

/** So many days open together. The browser shows them before it builds more. */
const DAYS_AT_ONCE = 2

/** A day that ends at the top edge is out of sight, also with a rounded place. */
const EDGE_PX = 1

interface OpenAllDays {
  /** Opens the days in sight first. `move` runs with the first of them. */
  readonly open: (
    dayIds: readonly string[],
    move: () => Promise<void>,
  ) => Promise<void>
  /** Opens the days that still wait, at once. */
  readonly finish: () => void
  /** Leaves the days closed that still wait. */
  readonly cancel: () => void
  /** Keeps the keyboard on the same button when the days close. */
  readonly showButton: () => void
}

/** A trip of 200 stops needs long to build, and a person waits for no hidden day. */
export function useOpenAllDays(
  root: Readonly<Ref<HTMLElement | null>>,
  { expandedIds, expandAll }: Pick<DayExpansion, 'expandedIds' | 'expandAll'>,
): OpenAllDays {
  let waiting: readonly string[] = []
  let stop = (): void => {}

  const entries = () => [
    ...(root.value?.querySelectorAll<HTMLElement>('.day-list__entry') ?? []),
  ]
  const pageOfList = () =>
    root.value?.closest<HTMLElement>('[role="tabpanel"]') ?? null
  const topInPage = (day: HTMLElement, page: HTMLElement) =>
    day.getBoundingClientRect().top - page.getBoundingClientRect().top

  const bottomInPage = (day: HTMLElement, page: HTMLElement) =>
    day.getBoundingClientRect().bottom - page.getBoundingClientRect().top

  const firstInSight = (page: HTMLElement | null) =>
    page
      ? entries().find((day) => bottomInPage(day, page) > EDGE_PX)
      : undefined

  const focusedButton = () =>
    root.value?.querySelector<HTMLElement>('.day-list__all:focus-visible')

  /** The map can take back the top of the list. Its bottom stays above the bar. */
  function showButton(): void {
    focusedButton()?.scrollIntoView({ block: 'end', behavior: 'instant' })
  }

  /** The days above the reader grow too, and the reader must stay at one place. */
  async function keepPlace(change: () => Promise<void>): Promise<void> {
    const page = pageOfList()
    if (!page) return change()
    if (focusedButton()) {
      await change()
      showButton()
      return
    }
    const place = firstInSight(page)
    if (!place) return change()
    const before = topInPage(place, page)
    // The browser must not move the list for the same reason a second time.
    page.style.setProperty('overflow-anchor', 'none')
    await change()
    // The list scrolls slowly for a person, and here nobody may see a move.
    page.scrollBy({
      top: topInPage(place, page) - before,
      behavior: 'instant',
    })
    page.style.removeProperty('overflow-anchor')
  }

  async function openPart(move?: () => Promise<void>): Promise<void> {
    const part = waiting.slice(0, DAYS_AT_ONCE)
    waiting = waiting.slice(DAYS_AT_ONCE)
    await keepPlace(async () => {
      expandAll([...expandedIds.value, ...part])
      await nextTick()
      await move?.()
    })
    if (waiting.length > 0) stop = afterPaint(() => void openPart())
  }

  function cancel(): void {
    stop()
    waiting = []
  }

  function finish(): void {
    const rest = waiting
    cancel()
    if (rest.length > 0) expandAll([...expandedIds.value, ...rest])
  }

  function open(
    dayIds: readonly string[],
    move: () => Promise<void>,
  ): Promise<void> {
    cancel()
    const inOrder = entries().map(({ dataset }) => dataset.dayId ?? '')
    const first = firstInSight(pageOfList())?.dataset.dayId ?? ''
    const start = Math.max(0, inOrder.indexOf(first))
    const isClosed = (id: string) => !expandedIds.value.has(id)
    const fromReader = [...inOrder.slice(start), ...inOrder.slice(0, start)]
    waiting = [...new Set([...fromReader, ...dayIds])].filter(
      (id) => dayIds.includes(id) && isClosed(id),
    )
    return openPart(move)
  }

  // Another tab keeps the open days, so none of them may get lost.
  onBeforeUnmount(finish)
  return { open, finish, cancel, showButton }
}
