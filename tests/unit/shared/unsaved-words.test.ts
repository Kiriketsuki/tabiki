import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'

const phone = vi.hoisted(() => ({ isApp: true }))
vi.mock('@/shared/phone-app', () => ({ isPhoneApp: () => phone.isApp }))

const MARK = 'tabiki:unsaved-words'

/** A phone that ended the page starts all scripts again. */
async function startPage() {
  vi.resetModules()
  const words = await import('@/shared/unsaved-words')
  words.lookForLostWords()
  return words
}

type Words = Awaited<ReturnType<typeof startPage>>

function openForm({ markUnsavedWords }: Words) {
  const isChanged = ref(false)
  const form = mount(
    defineComponent({
      setup() {
        markUnsavedWords(() => isChanged.value)
        return () => h('form')
      },
    }),
  )
  return { form, isChanged }
}

describe('Words that nobody saved', () => {
  beforeEach(() => {
    localStorage.clear()
    phone.isApp = true
  })

  it('are reported once when the phone ends the page', async () => {
    const { isChanged } = openForm(await startPage())
    isChanged.value = true
    await nextTick()
    expect((await startPage()).wordsWereLost.value).toBe(true)
    expect((await startPage()).wordsWereLost.value).toBe(false)
  })

  it('leave no note after a save, and none when the form closes', async () => {
    const page = await startPage()
    const saved = openForm(page)
    saved.isChanged.value = true
    await nextTick()
    saved.isChanged.value = false
    await nextTick()
    expect(localStorage.getItem(MARK)).toBeNull()
    saved.isChanged.value = true
    await nextTick()
    saved.form.unmount()
    expect(localStorage.getItem(MARK)).toBeNull()
  })

  it('keep the note while another form still holds words', async () => {
    const page = await startPage()
    const [one, other] = [openForm(page), openForm(page)]
    one.isChanged.value = true
    other.isChanged.value = true
    await nextTick()
    one.form.unmount()
    expect(localStorage.getItem(MARK)).not.toBeNull()
  })

  it('leave no note in a browser', async () => {
    phone.isApp = false
    const { isChanged } = openForm(await startPage())
    isChanged.value = true
    await nextTick()
    expect(localStorage.getItem(MARK)).toBeNull()
  })
})

describe('The message about lost words', () => {
  it('stays until the person taps OK', async () => {
    localStorage.setItem(MARK, '1')
    phone.isApp = true
    await startPage()
    const { default: LostWords } =
      await import('@/app/components/LostWords.vue')
    const message = mount(LostWords)
    expect(message.get('[role=alert]').text()).toContain(
      'Words that you did not save are gone.',
    )
    await message.get('button').trigger('click')
    expect(message.find('[role=alert]').exists()).toBe(false)
  })
})
