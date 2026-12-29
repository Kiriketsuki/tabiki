import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AttachmentUpload from '@/domains/booking/components/AttachmentUpload.vue'
import { isPhoneApp } from '@/shared/phone-app'

const { clearCamera } = vi.hoisted(() => ({ clearCamera: vi.fn() }))
vi.mock('@/domains/booking/services/phone-files', () => ({
  tripFiles: { clearCamera },
}))
vi.mock('@/shared/phone-app', () => ({ isPhoneApp: vi.fn(() => true) }))

beforeEach(() => {
  vi.mocked(isPhoneApp).mockReturnValue(true)
})

afterEach(() => {
  vi.clearAllMocks()
})

function choose(photo: boolean, save = vi.fn().mockResolvedValue(undefined)) {
  const errorHandler = vi.fn()
  const view = mount(AttachmentUpload, {
    global: { config: { errorHandler } },
    props: {
      kind: photo ? 'photo' : 'document',
      label: photo ? 'Take photo' : 'Add a file',
      accept: photo ? 'image/*' : '.pdf,image/*,message/rfc822',
      save,
    },
  })
  const input = view.get('input')
  const file = new File(['photo'], 'image.jpg', { type: 'image/jpeg' })
  return {
    view,
    save,
    file,
    errorHandler,
    open: () => view.get('button').trigger('click'),
    cancel: () => input.trigger('cancel'),
    async pick() {
      Object.defineProperty(input.element, 'files', { value: [file] })
      await input.trigger('change')
      await flushPromises()
    },
  }
}

it.each([true, false])(
  'removes the camera file after saving with the photo button set to %s',
  async (photo) => {
    let finish!: () => void
    const waiting = new Promise<void>((resolve) => {
      finish = resolve
    })
    const picker = choose(
      photo,
      vi.fn(() => waiting),
    )
    await picker.open()
    await picker.pick()
    expect(picker.save).toHaveBeenCalledWith(
      photo ? 'photo' : 'document',
      picker.file,
    )
    expect(clearCamera).not.toHaveBeenCalled()
    finish()
    await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
    picker.view.unmount()
  },
)

it('clears a cancelled photo without touching another open choice', async () => {
  const first = choose(true)
  const second = choose(false)
  await first.open()
  await second.open()
  await first.cancel()
  await flushPromises()
  expect(first.save).not.toHaveBeenCalled()
  expect(clearCamera).not.toHaveBeenCalled()
  await second.cancel()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  first.view.unmount()
  second.view.unmount()
})

it('takes the next photo after a file picker closes without a browser event', async () => {
  const file = choose(false)
  const photo = choose(true)
  await file.open()
  await photo.open()
  await photo.pick()
  expect(photo.save).toHaveBeenCalledOnce()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  file.view.unmount()
  photo.view.unmount()
})

it('hears Android cancel even when the browser says nothing', async () => {
  const photo = choose(true)
  await photo.open()
  window.dispatchEvent(new Event('tabikiFileCancelled'))
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  // A newer browser can tell us too.
  await photo.cancel()
  await flushPromises()
  expect(photo.save).not.toHaveBeenCalled()
  expect(clearCamera).toHaveBeenCalledOnce()
  photo.view.unmount()
})

it('keeps both pickers closed until the phone finishes removing a photo', async () => {
  let finish!: () => void
  clearCamera.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve
    }),
  )
  const file = choose(false)
  const photo = choose(true)
  await photo.open()
  await photo.pick()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  const buttons = [file, photo].map(({ view }) => view.get('button').element)
  const blocked = buttons.map((button) => button.disabled)
  const click = vi.spyOn(photo.view.get('input').element, 'click')
  await photo.open()
  const attempts = click.mock.calls.length
  finish()
  await flushPromises()
  expect(buttons.every((button) => !button.disabled)).toBe(true)
  await photo.open()
  await photo.cancel()
  await flushPromises()
  photo.view.unmount()
  file.view.unmount()
  expect(blocked).toEqual([true, true])
  expect(attempts).toBe(0)
  expect(click).toHaveBeenCalledTimes(1)
})

it('releases a choice if the booking closes before the camera returns', async () => {
  const picker = choose(true)
  await picker.open()
  picker.view.unmount()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  expect(picker.save).not.toHaveBeenCalled()
})

it('finishes a save after leaving the booking before it removes the file', async () => {
  let finish!: () => void
  const waiting = new Promise<void>((resolve) => {
    finish = resolve
  })
  const picker = choose(
    true,
    vi.fn(() => waiting),
  )
  await picker.open()
  await picker.pick()
  picker.view.unmount()
  // Another save can finish first. It must leave the first file alone.
  const other = choose(false)
  await other.open()
  await other.pick()
  expect(other.save).toHaveBeenCalledOnce()
  other.view.unmount()
  await flushPromises()
  expect(clearCamera).not.toHaveBeenCalled()
  finish()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
})

it('also removes the temporary photo after a failed save', async () => {
  const failure = new Error('The phone is full.')
  const picker = choose(true, vi.fn().mockRejectedValue(failure))
  await picker.open()
  await picker.pick()
  await vi.waitFor(() => expect(clearCamera).toHaveBeenCalledOnce())
  expect(picker.errorHandler.mock.calls[0][0]).toBe(failure)
  picker.view.unmount()
})

it('never asks the phone to remove a file on the web', async () => {
  vi.mocked(isPhoneApp).mockReturnValue(false)
  const picker = choose(true)
  await picker.open()
  await picker.pick()
  expect(picker.save).toHaveBeenCalledOnce()
  expect(clearCamera).not.toHaveBeenCalled()
  picker.view.unmount()
})
