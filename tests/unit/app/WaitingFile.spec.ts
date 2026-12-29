import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import WaitingFile from '@/app/components/WaitingFile.vue'
import {
  addWaitingFile,
  forgetLostFiles,
  lookForLostFiles,
  noteSavedFile,
  removeWaitingFile,
  reportFailedFile,
  setSavingFile,
  waitingFiles,
} from '@/shared/incoming-file'

vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => true }))

const component = { template: '<p />' }

/** The next start has the note and not the files. */
function startAgain() {
  const note = { ...localStorage }
  waitingFiles.value.forEach(removeWaitingFile)
  forgetLostFiles()
  Object.entries(note).forEach(([key, text]) =>
    localStorage.setItem(key, String(text)),
  )
  lookForLostFiles()
}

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

  it('puts a long file name in the Tab order before the answer', async () => {
    const name =
      'The train from Lisbon to Porto on Friday '.repeat(5) + 'ticket.pdf'
    addWaitingFile(new File(['pdf'], name))
    const { line } = await openLine()
    const steps = line.findAll('[tabindex="0"], button')
    expect(steps.at(0)?.text()).toContain(name)
    expect(steps.at(1)?.text()).toBe('Choose the booking')
    expect(steps.at(2)?.text()).toBe('Do not keep it')
  })

  it('offers no file while a booking takes one', async () => {
    const file = new File(['pdf'], 'ticket.pdf')
    addWaitingFile(file)
    addWaitingFile(new File(['pdf'], 'hotel.pdf'))
    setSavingFile(file)
    const { line } = await openLine()
    expect(line.text()).toBe('')
    removeWaitingFile(file)
    setSavingFile(undefined)
    await flushPromises()
    expect(line.text()).toContain('hotel.pdf waits for its booking.')
  })

  it('names each file that waited when the app closed', async () => {
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    addWaitingFile(new File(['pdf'], 'hotel.pdf'))
    startAgain()
    const { line, tap } = await openLine()
    expect(line.get('[role=alert]').text()).toContain(
      'Tabiki closed while ticket.pdf, hotel.pdf waited for a booking.',
    )
    await tap('OK')
    expect(line.text()).toBe('')
    lookForLostFiles()
    expect(line.text()).toBe('')
  })

  it('keeps a lost name until the person read it', async () => {
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    startAgain()
    startAgain()
    addWaitingFile(new File(['pdf'], 'hotel.pdf'))
    startAgain()
    const { line } = await openLine()
    expect(line.text()).toContain('while ticket.pdf, hotel.pdf waited')
  })

  it('names each of two lost files with the same name', async () => {
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    startAgain()
    // Many shops use this name, so it can be another ticket.
    const other = new File(['pdf'], 'ticket.pdf')
    addWaitingFile(other)
    noteSavedFile(other)
    const { line } = await openLine()
    expect(line.get('[role=alert]').text()).toContain('while ticket.pdf waited')
    addWaitingFile(new File(['pdf'], 'ticket.pdf'))
    startAgain()
    await flushPromises()
    expect(line.text()).toContain('while ticket.pdf, ticket.pdf waited')
  })

  it('leaves no note for a saved file, also before the page moves on', () => {
    const file = new File(['pdf'], 'ticket.pdf')
    addWaitingFile(file)
    noteSavedFile(file)
    expect(localStorage).toHaveLength(0)
    expect(waitingFiles.value).toEqual([file])
  })

  it('says that a file did not arrive', async () => {
    reportFailedFile(true)
    const { line, tap } = await openLine()
    expect(line.get('[role=alert]').text()).toContain('A file did not arrive.')
    await tap('OK')
    expect(line.text()).toBe('')
  })
})
