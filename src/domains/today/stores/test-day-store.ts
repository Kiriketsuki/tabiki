import { defineStore } from 'pinia'
import { ref, shallowRef } from 'vue'
import { setClockOffset } from '@/shared/clock'
import { isTestOver, parseTestDay } from '../test-day'
import type { TestDay, TestMoment } from '../test-day'

export const TEST_DAY_KEY = 'tabiki:test-day'

/**
 * Holds the test day of this phone and moves the shared clock with it. The frame
 * of the app creates the store before the first page, so no page shows a
 * pretended day without the band.
 */
export const useTestDayStore = defineStore('test-day', () => {
  const test = shallowRef<TestDay>()
  const isSheetOpen = ref(false)
  /** The test is over, and the person chooses which plan stays. */
  const isQuestionOpen = ref(false)
  /** The trip page asks for a test of this trip. The frame of the app starts it. */
  const wantedTripId = ref<string>()
  /** Counts the plans that came back, so that the open page reads the trip again. */
  const planVersion = ref(0)

  function set(next: TestDay | undefined): void {
    test.value = next
    setClockOffset(next?.offset ?? 0)
  }

  /** Reads the storage, because a restart or another window can change it. */
  function load(): void {
    const saved = parseTestDay(readText())
    if (saved && isTestOver(saved, Date.now())) end()
    else set(saved)
  }

  /** A jump keeps the start of the test, so that 24 hours still end it. */
  function show(tripId: string, { moment, zone }: TestMoment): void {
    const realNow = Date.now()
    const isSameTest = test.value?.tripId === tripId
    const next: TestDay = {
      tripId,
      zone,
      offset: moment.getTime() - realNow,
      startedAt: isSameTest ? (test.value?.startedAt ?? realNow) : realNow,
    }
    set(next)
    writeText(JSON.stringify(next))
  }

  function end(): void {
    set(undefined)
    writeText(undefined)
  }

  /** Ends a test that runs, and asks about its changes. No change means no question. */
  function endAndAsk(): void {
    isQuestionOpen.value = true
    if (test.value) end()
  }

  function endWhenOver(): void {
    if (test.value && isTestOver(test.value, Date.now())) end()
  }

  load()
  return {
    test,
    isSheetOpen,
    isQuestionOpen,
    wantedTripId,
    planVersion,
    load,
    show,
    end,
    endAndAsk,
    endWhenOver,
  }
})

function readText(): string | null {
  try {
    return localStorage.getItem(TEST_DAY_KEY)
  } catch {
    return null
  }
}

/** A private window can refuse the storage. The test then ends at a restart. */
function writeText(text: string | undefined): void {
  try {
    if (text === undefined) localStorage.removeItem(TEST_DAY_KEY)
    else localStorage.setItem(TEST_DAY_KEY, text)
  } catch {
    // The clock of this window already has the new time.
  }
}
