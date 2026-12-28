import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import WaitingFile from '@/app/components/WaitingFile.vue'
import {
  addWaitingFile,
  removeWaitingFile,
  reportFailedFile,
  waitingFiles,
} from '@/shared/incoming-file'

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

  it('says that a file did not arrive', async () => {
    reportFailedFile(true)
    const { line, tap } = await openLine()
    expect(line.get('[role=alert]').text()).toContain('A file did not arrive.')
    await tap('OK')
    expect(line.text()).toBe('')
  })
})
