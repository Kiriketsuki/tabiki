import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'
import {
  PaperBar,
  PaperButton,
  PaperChoice,
  PaperField,
  PaperMap,
  PaperMessage,
  PaperNote,
  PaperPage,
  PaperRow,
  PaperSheet,
  PaperTag,
  PaperTicket,
  PaperTitle,
  PaperWindow,
} from '..'

describe('Paper map parts', () => {
  it('prints headings unless the caller marks a traveller name', async () => {
    const title = mount(PaperTitle, { props: { title: 'Settings' } })
    expect(title.find('.tabiki-hand').exists()).toBe(false)
    await title.setProps({ title: 'Portugal Sample', hand: true })
    expect(title.get('.tabiki-hand').text()).toBe('Portugal Sample')
  })

  it('keeps navigation outside the scrolling sheet and keeps link and button roles', () => {
    const page = mount(PaperPage, {
      slots: {
        default: () =>
          h(PaperSheet, { split: true }, () => [
            h(PaperTitle, {
              title: 'Portugal Sample',
              detail: '10 to 16 May 2027',
            }),
            h(
              PaperMap,
              {},
              { default: () => h('canvas'), margin: () => '2 km' },
            ),
          ]),
        navigation: () =>
          h(PaperBar, {}, () => [
            h('a', { href: '/', 'aria-current': 'page' }, 'Trips'),
            h('button', 'Add stop'),
          ]),
      },
    })
    expect(page.get('main h1 bdi').text()).toBe('Portugal Sample')
    expect(page.get('main small').text()).toContain('10 to 16 May')
    expect(page.find('main figure canvas').exists()).toBe(true)
    expect(page.get('main figcaption').text()).toBe('2 km')
    expect(page.find('main nav').exists()).toBe(false)
    expect(page.get('nav').attributes('aria-label')).toBe('Main navigation')
    expect(page.get('nav a[aria-current=page]').text()).toBe('Trips')
    expect(page.get('nav button').text()).toBe('Add stop')
  })

  it('keeps time, name and stop count separate in the row', async () => {
    const click = vi.fn()
    const row = mount(PaperRow, {
      props: {
        label: 'Day 1',
        detail: '10 May',
        name: 'Arrive in Lisbon',
        time: '09:10',
        meta: '6 stops',
      },
      attrs: { 'aria-expanded': false, onClick: click },
    })
    expect(row.get('button').attributes('aria-expanded')).toBe('false')
    expect(row.get('bdi[dir=auto]').text()).toBe('Arrive in Lisbon')
    expect(row.get('bdi[dir=ltr]').text()).toBe('09:10')
    expect(row.text()).toContain('6 stops')
    await row.trigger('click')
    expect(click).toHaveBeenCalledOnce()
  })

  it('keeps the action name while saving and prevents a second press', async () => {
    const click = vi.fn()
    const action = mount(PaperButton, {
      slots: { default: 'Edit' },
      attrs: { onClick: click },
    })
    expect(action.attributes('type')).toBe('button')
    await action.trigger('click')
    await action.setProps({ busy: true })
    expect(action.text()).toBe('Edit')
    expect(action.attributes('aria-busy')).toBe('true')
    await action.trigger('click')
    expect(click).toHaveBeenCalledOnce()
  })

  it('moves the tab stop and skips an unavailable choice', async () => {
    const group = mount(PaperChoice, {
      props: {
        modelValue: 'plan',
        tabs: true,
        items: [
          { value: 'plan', label: 'Plan', panel: 'days' },
          { value: 'bookings', label: 'Bookings', disabled: true },
          { value: 'budget', label: 'Budget' },
        ],
      },
    })
    const tabs = group.findAll('[role=tab]')
    expect(tabs[0].attributes('aria-controls')).toBe('days')
    await tabs[0].trigger('keydown', { key: 'ArrowRight' })
    expect(group.emitted('update:modelValue')).toEqual([['budget']])
    await group.setProps({ modelValue: 'budget' })
    expect(tabs[2].attributes('aria-selected')).toBe('true')
    expect(tabs[0].attributes('tabindex')).toBe('-1')
    await group.setProps({ tabs: false })
    expect(group.get('[aria-pressed=true]').text()).toBe('Budget')
    expect(group.find('[role=tab]').exists()).toBe(false)
  })

  it('associates help and errors with a labelled value and keeps the input attributes', async () => {
    const field = mount(PaperField, {
      props: { label: 'Place', modelValue: '', help: 'Lisbon' },
      attrs: { required: true, id: 'place' },
    })
    const input = field.get('input')
    expect(field.get('label').attributes('for')).toBe(input.attributes('id'))
    expect(input.attributes('required')).toBeDefined()
    expect(input.attributes('aria-describedby')).toBe(
      field.get('small').attributes('id'),
    )
    await input.setValue('Lisbon Airport')
    expect(field.emitted('update:modelValue')).toEqual([['Lisbon Airport']])
    await field.setProps({
      modelValue: 'Lisbon Airport',
      error: 'Enter a place.',
    })
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(input.element.value).toBe('Lisbon Airport')
    expect(field.get('[role=alert]').text()).toBe('Enter a place.')
    expect(field.get('label').text()).toBe('Place')
  })

  it('opts into handwriting for the value and keeps the label in print', async () => {
    const field = mount(PaperField, {
      props: { label: 'Name', modelValue: 'Portugal Sample' },
    })
    const input = field.get('input')
    expect(input.classes()).not.toContain('tabiki-hand')
    await field.setProps({ hand: true })
    expect(input.classes()).toContain('tabiki-hand')
    expect(field.get('label').classes()).not.toContain('tabiki-hand')
    await input.setValue('Belém')
    expect(field.emitted('update:modelValue')).toEqual([['Belém']])
  })

  it('only prints a supplied code and keeps a stamp separate from the note', async () => {
    const copy = vi.fn()
    const ticket = mount(PaperTicket, {
      slots: {
        default: () => h(PaperTag, { stamp: true }, () => 'Booked'),
        copy: ({ code }: { code: string }) =>
          h('button', { onClick: () => copy(code) }, 'Copy'),
        feedback: () => h('span', { role: 'status' }, 'Code copied.'),
      },
    })
    expect(ticket.get('.tabiki-stamp').text()).toBe('Booked')
    expect(ticket.find('code').exists()).toBe(false)
    expect(ticket.find('button').exists()).toBe(false)
    expect(ticket.find('[role=status]').exists()).toBe(false)
    await ticket.setProps({ code: 'EXAMPLE1' })
    expect(ticket.get('code').text()).toBe('EXAMPLE1')
    await ticket.get('button').trigger('click')
    expect(copy).toHaveBeenCalledWith('EXAMPLE1')
    expect(ticket.get('[role=status]').text()).toBe('Code copied.')
    const file = mount(PaperTicket, { slots: { file: () => h('button') } })
    expect(file.find('button').exists()).toBe(true)
    expect(file.text()).toBe('')
    const note = mount(PaperNote, { props: { text: '  ' } })
    expect(note.find('p').exists()).toBe(false)
    await note.setProps({ text: 'Metro to the hotel' })
    expect(note.get('p').text()).toBe('Metro to the hotel')
  })

  it('keeps the empty state quiet and announces a change or failure', async () => {
    const notice = mount(PaperMessage, {
      props: { kind: 'empty' },
      slots: {
        default: 'No trips yet',
        action: () => h(PaperButton, {}, () => 'New trip'),
      },
    })
    expect(notice.attributes('role')).toBeUndefined()
    expect(notice.get('button').text()).toBe('New trip')
    await notice.setProps({ kind: 'status' })
    expect(notice.attributes('role')).toBe('status')
    await notice.setProps({ kind: 'alert' })
    expect(notice.attributes('role')).toBe('alert')
  })

  it('labels the modal, separates actions and returns focus after closing', async () => {
    const opener = document.createElement('button')
    document.body.append(opener)
    opener.focus()
    const leaf = mount(PaperWindow, {
      attachTo: document.body,
      props: { open: false, title: 'Flight to Lisbon' },
      slots: {
        default: 'Example Air',
        actions: () => h(PaperButton, {}, () => 'Edit'),
      },
    })
    const dialog = leaf.get('dialog').element
    dialog.showModal = () => {
      dialog.open = true
      dialog.querySelector('button')!.focus()
    }
    dialog.close = () => {
      dialog.open = false
    }
    try {
      await leaf.setProps({ open: true })
      expect(dialog.open).toBe(true)
      expect(dialog.contains(document.activeElement)).toBe(true)
      expect(dialog.getAttribute('aria-labelledby')).toBe(
        leaf.get('h2').attributes('id'),
      )
      expect(leaf.get('footer button').text()).toBe('Edit')

      // The browser closed it by force, and the page still wants it open.
      dialog.open = false
      await leaf.get('dialog').trigger('close')
      await nextTick()
      expect(dialog.open).toBe(true)
      expect(leaf.emitted('close')).toHaveLength(1)
      await leaf.get('[aria-label=Close]').trigger('click')
      expect(leaf.emitted('close')).toHaveLength(2)
      await leaf.setProps({ open: false })
      await nextTick()
      expect(dialog.open).toBe(false)
      expect(document.activeElement).toBe(opener)
    } finally {
      leaf.unmount()
      opener.remove()
    }
  })
})
