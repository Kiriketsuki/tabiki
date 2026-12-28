import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import WaitingFile from '@/app/components/WaitingFile.vue'
import {
  addWaitingFile,
  forgetLostFiles,
  lookForLostFiles,
  removeWaitingFile,
  reportFailedFile,
  setSavingFile,
  waitingFiles,
} from '@/shared/incoming-file'

vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => true }))

const component = { template: '<p />' }

async function openLine() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component },
      { path: '/open-file', name: 'open-file', component },
    ],
  })
  await router.push('/')
  const line = mount(WaitingFile, { global: { plugins: [router] } })
  const tap = async (words: string) => {
    const button = line.findAll('button').find((one) => one.text() === words)
    await button?.trigger('click')
    await flushPromises()
  }
  return { line, router, tap }
}

describe('The line about a file from another app', () => {
  afterEach(() => {
    waitingFiles.value.forEach(removeWaitingFile)
    reportFailedFile(false)
    setSavingFile(undefined)
    forgetLostFiles()
    localStorage.clear()
  })

  it('stands on each page until the file has its booking', async () => {
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    const { line, router, tap } = await openLine()
    expect(line.text()).toContain('ticket.pdf waits for its booking.')
    await tap('Choose the booking')
    expect(router.currentRoute.value.name).toBe('open-file')
    expect(line.text()).toBe('')
    await router.push('/')
    expect(line.text()).toContain('ticket.pdf')
    await tap('Do not keep it')
    expect(line.text()).toBe('')
  })

  it('does not offer a file that a booking takes at this moment', async () => {
    const file = new File(['pdf'], 'ticket.pdf')
    addWaitingFile(file)
    setSavingFile(file)
    const { line } = await openLine()
    expect(line.text()).toBe('')
  })

  it('names each file that waited when the app closed', async () => {
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    addWaitingFile(new File(['pdf'], 'hotel.pdf'))
    // The next start has the note and not the files.
    const note = { ...localStorage }
    waitingFiles.value.forEach(removeWaitingFile)
    Object.entries(note).forEach(([key, text]) =>
      localStorage.setItem(key, String(text)),
    )
    lookForLostFiles()
    const { line, tap } = await openLine()
    expect(line.get('[role=alert]').text()).toContain(
      'Tabiki closed before ticket.pdf, hotel.pdf got a booking.',
    )
    await tap('OK')
    expect(line.text()).toBe('')
    lookForLostFiles()
    expect(line.text()).toBe('')
  })

  it('leaves no note for a file that has its booking', () => {
    const file = new File(['pdf'], 'ticket.pdf')
    addWaitingFile(file)
    removeWaitingFile(file)
    expect(localStorage).toHaveLength(0)
  })

  it('says that a file did not arrive', async () => {
    reportFailedFile(true)
    const { line, tap } = await openLine()
    expect(line.get('[role=alert]').text()).toContain('A file did not arrive.')
    await tap('OK')
    expect(line.text()).toBe('')
  })
})
