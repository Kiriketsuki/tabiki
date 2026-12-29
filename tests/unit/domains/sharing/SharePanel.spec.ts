import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlanSnapshotRepository } from '@/domains/today/repositories/PlanSnapshotRepository'
import { TestPlanService } from '@/domains/today/services/TestPlanService'
import SharePanel from '@/domains/sharing/components/SharePanel.vue'
import {
  plannerSessions,
  startPhoneChoices,
} from '@/domains/sharing/services/planner-session'
import { createSharing, keepSending } from '@/domains/sharing/sharing'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'
import { pressWhenReady } from '@test/helpers/ready-button'

const TRIP = 'portugal-sample'
const SESSION = {
  plannerId: 'planner',
  email: 'planner@example.com',
  refreshToken: 'refresh',
  signInId: 'first',
}
const wrappers: VueWrapper[] = []

async function openScreen(
  server: ShareServer,
  phone?: Awaited<ReturnType<typeof sampleDevice>>,
) {
  const { db, sql } = phone ?? (await sampleDevice())
  const store = new FakeShareStore(server)
  const sharing = createSharing(db, store, plannerSessions)
  const wrapper = mount(SharePanel, {
    props: { db, sharing, slug: TRIP },
    attachTo: document.body,
  })
  wrappers.push(wrapper)
  await settled(wrapper)

  const button = (name: string) =>
    wrapper.findAll('button').find((each) => each.text() === name)
  const tap = async (name: string) => {
    if (!button(name))
      throw new Error(`No button "${name}" in: ${wrapper.text()}`)
    if (name === 'Stop the link now') await pressWhenReady(() => button(name))
    else await button(name)!.trigger('click')
    await settled(wrapper)
  }
  const turnOn = async (name: string) => {
    const target = wrapper
      .findAll('[role=switch]')
      .find((each) => each.text().startsWith(name))
    await target!.trigger('click')
    await settled(wrapper)
  }
  const signIn = async () => {
    await wrapper.find('input[type=email]').setValue('planner@example.com')
    await wrapper.find('input[type=password]').setValue('made-up')
    await wrapper.find('form').trigger('submit')
    await settled(wrapper)
  }
  const link = () =>
    wrapper.find<HTMLInputElement>('.share-link input').element.value
  return { wrapper, sql, store, sharing, button, tap, turnOn, signIn, link }
}

/** Web Crypto and the database answer outside the microtask queue. */
async function settled(wrapper: VueWrapper): Promise<void> {
  await vi.waitFor(async () => {
    await flushPromises()
    expect(wrapper.text()).not.toContain('Please wait…')
    expect(wrapper.text()).not.toContain('Loading…')
  })
}

describe('SharePanel', () => {
  const saved = new Map<string, string>()
  let server: ShareServer
  beforeEach(() => {
    server = new ShareServer()
    saved.clear()
    // The Node on GitHub has its own localStorage, which hides the one of jsdom.
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
      removeItem: (key: string) => saved.delete(key),
    })
  })
  afterEach(() => {
    wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.unstubAllGlobals()
  })

  it('asks for the sign-in once and then gives a link', async () => {
    const screen = await openScreen(server)
    expect(screen.wrapper.text()).toContain('Only you can see this trip.')
    expect(screen.button('Publish the trip')).toBeUndefined()

    await screen.signIn()
    expect(screen.wrapper.find('form').exists()).toBe(false)
    expect(screen.wrapper.find('.share-link').exists()).toBe(false)

    await screen.tap('Publish the trip')
    expect(screen.link()).toMatch(/^https?:\/\/[^/]+\/s#[\w-]{43}$/)
    expect(screen.wrapper.text()).toContain('no changes since then')
    expect(server.writes).toHaveLength(1)
  })

  it('never keeps the password', async () => {
    const screen = await openScreen(server)
    await screen.signIn()
    expect(saved.size).toBe(1)
    expect([...saved.values()].join()).not.toContain('made-up')
  })

  it('keeps the name of the sign-in after a reload', () => {
    plannerSessions.save(SESSION)
    expect(plannerSessions.load()).toEqual(SESSION)
    // Without a name, nobody can say which sign-in an old answer belongs to.
    const unnamed = { ...SESSION, signInId: undefined }
    plannerSessions.save(unnamed as unknown as typeof SESSION)
    expect(plannerSessions.load()).toBeNull()
  })

  describe('the name for the group', () => {
    const open = async (phone?: Awaited<ReturnType<typeof sampleDevice>>) => {
      plannerSessions.save(SESSION)
      const screen = await openScreen(server, phone)
      const field = screen.wrapper.get<HTMLInputElement>('[maxlength="40"]')
      const name = async () =>
        (await screen.sharing.publisher.find(TRIP))?.switches.plannerName
      /** A browser sends "change" when a tap on a button leaves the field. */
      const write = async (text: string) => {
        field.element.value = text
        await field.trigger('input')
        await field.trigger('change')
      }
      return { ...screen, field, name, write }
    }

    it('goes out with the tap that leaves the field', async () => {
      const screen = await open()
      await screen.write('  Ana ')
      await screen.tap('Publish the trip')
      expect(await screen.name()).toBe('Ana')
      expect(server.writes).toHaveLength(1)
      expect(screen.wrapper.text()).toContain('no changes since then')
    })

    it('makes the button ready while the person still writes', async () => {
      const screen = await open()
      await screen.tap('Publish the trip')
      const publish = () => screen.button('Publish changes')!.element
      expect(publish()).toHaveProperty('disabled', true)
      await screen.field.setValue('Ana')
      expect(publish()).toHaveProperty('disabled', false)
      expect(screen.wrapper.text()).toContain('Not published yet')
      await screen.tap('Publish changes')
      expect(await screen.name()).toBe('Ana')
      expect(server.writes).toHaveLength(2)
      expect(publish()).toHaveProperty('disabled', true)
    })

    it('stays when the planner comes back, and makes a change to publish', async () => {
      const phone = await sampleDevice()
      const first = await open(phone)
      await first.tap('Publish the trip')
      await first.write('Ana')
      await vi.waitFor(async () => expect(await first.name()).toBe('Ana'))
      await vi.waitFor(() =>
        expect(first.wrapper.text()).toContain('Not published yet'),
      )

      const second = await open(phone)
      expect(second.field.element.value).toBe('Ana')
      await second.turnOn('Costs')
      expect(await second.name()).toBe('Ana')
      await second.write('')
      await second.tap('Publish changes')
      expect(await second.name()).toBeUndefined()
    })

    it('lets a publish go on that waits for a signal', async () => {
      const screen = await open()
      screen.store.online = false
      await screen.tap('Publish the trip')
      await screen.write('Ana')
      await vi.waitFor(async () => expect(await screen.name()).toBe('Ana'))
      const share = await screen.sharing.publisher.find(TRIP)
      expect(share?.queued).not.toBeNull()
      screen.store.online = true
      await screen.sharing.publisher.resumeAll()
      expect(server.writes).toHaveLength(1)
    })

    it('never changes a switch of another window, and no switch changes it', async () => {
      const phone = await sampleDevice()
      const { publisher } = (await open(phone)).sharing
      const costs = { bookingCodes: false, costs: true, notes: false }
      await publisher.saveSwitches(TRIP, costs)
      const screen = await open(phone)
      // Another window turns the costs off, and this screen does not know it yet.
      await publisher.saveSwitches(TRIP, { ...costs, costs: false })
      await screen.write('Ana')
      await vi.waitFor(async () => expect(await screen.name()).toBe('Ana'))
      const find = async () => (await publisher.find(TRIP))!.switches
      expect(await find()).toMatchObject({ costs: false, plannerName: 'Ana' })
      await publisher.saveSwitches(TRIP, costs)
      expect(await find()).toMatchObject({ costs: true, plannerName: 'Ana' })
    })

    it('never leaves the phone as open text', async () => {
      const screen = await open()
      await screen.write('Anastasia-Made-Up')
      await screen.tap('Publish the trip')
      const [share] = server.writes
      if (share.state !== 'live') throw new Error('Nothing went out.')
      const text = new TextDecoder('latin1').decode(share.body)
      expect(text).not.toContain('Anastasia-Made-Up')
    })
  })

  it('has each switch off, and a switch makes a change to publish', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    const states = () =>
      screen.wrapper
        .findAll('[role=switch]')
        .map((each) => each.attributes('aria-checked'))
    expect(states()).toEqual(['false', 'false', 'false'])

    await screen.tap('Publish the trip')
    const before = screen.link()
    await screen.turnOn('Costs')
    expect(states()).toEqual(['false', 'true', 'false'])
    expect(screen.wrapper.text()).toContain('Not published yet')
    await screen.tap('Publish changes')
    expect(server.writes).toHaveLength(2)
    expect(screen.link()).toBe(before)
  })

  it('asks about lines that look like a code, and asks only once', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    phone.sql.exec(`UPDATE trips SET body = 'Order number 99887766'`)
    const screen = await openScreen(server, phone)
    expect(screen.wrapper.text()).not.toContain('99887766')

    await screen.turnOn('Notes')
    expect(screen.wrapper.text()).toContain('Order number 99887766')
    expect(screen.button('Publish the trip')!.attributes()).toHaveProperty(
      'disabled',
    )
    await screen.wrapper.find('input[type=checkbox]').setValue(true)
    await screen.tap('Publish the trip')
    expect(server.writes).toHaveLength(1)
    expect(screen.wrapper.text()).not.toContain('Check these lines')

    phone.sql.exec(`UPDATE trips SET body = body || char(10) || 'PIN 4821'`)
    const again = await openScreen(server, phone)
    expect(again.wrapper.text()).toContain('PIN 4821')
    expect(again.wrapper.text()).not.toContain('99887766')
  })

  it('finds a code in the name of a stop with each switch off', async () => {
    const phone = await sampleDevice()
    phone.sql.exec(
      `UPDATE items SET name = 'Museum X7K2PQ' WHERE id = 'arrive-lisbon'`,
    )
    const screen = await openScreen(server, phone)
    expect(screen.wrapper.text()).toContain('Name of a stop on day 1')
  })

  it('says that a publish waits, and sends it with the signal', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    screen.store.online = false
    await screen.tap('Publish the trip')
    expect(screen.wrapper.text()).toContain(
      'did not confirm your last publish yet',
    )
    expect(screen.button('Publish the trip')).toBeDefined()
    expect(screen.wrapper.text()).not.toContain('no changes since then')
    expect(screen.wrapper.find('.share-link').exists()).toBe(false)

    screen.store.online = true
    await screen.sharing.publisher.resumeAll()
    await vi.waitFor(() => expect(server.writes).toHaveLength(1))
    await vi.waitFor(() =>
      expect(screen.wrapper.text()).toContain('no changes since then'),
    )
  })

  it('asks before it replaces the version of another phone', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const screen = await openScreen(server, phone)
    await screen.tap('Publish the trip')
    const [id] = server.shares.keys()
    server.accept(id, { version: 2, state: 'live', body: new Uint8Array([1]) })

    await screen.turnOn('Costs')
    await screen.tap('Publish changes')
    expect(screen.wrapper.text()).toContain('Another phone published')
    expect(screen.wrapper.text()).toContain(
      'If you replace it, everyone with this link will see this trip.',
    )
    expect(screen.button('Publish changes')).toBeUndefined()
    expect(server.writes).toHaveLength(2)

    await screen.tap('Replace it with this trip')
    expect(server.writes).toHaveLength(3)
    expect(screen.wrapper.text()).toContain('no changes since then')
  })

  it('checks the trip that it publishes, and not the one on the screen', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const screen = await openScreen(server, phone)
    phone.sql.exec(
      `UPDATE items SET name = 'Museum X7K2PQ' WHERE id = 'arrive-lisbon'`,
    )
    await screen.tap('Publish the trip')
    expect(server.writes).toHaveLength(0)
    expect(screen.wrapper.text()).toContain('Tabiki sent nothing')
    expect(screen.wrapper.text()).toContain('Museum X7K2PQ')
    await screen.wrapper.find('input[type=checkbox]').setValue(true)
    await screen.tap('Publish the trip')
    expect(server.writes).toHaveLength(1)
  })

  it('checks the lines also before it replaces another version', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const screen = await openScreen(server, phone)
    await screen.tap('Publish the trip')
    const [id] = server.shares.keys()
    server.accept(id, { version: 2, state: 'live', body: new Uint8Array([1]) })
    await screen.turnOn('Costs')
    await screen.tap('Publish changes')
    phone.sql.exec(
      `UPDATE items SET name = 'Museum X7K2PQ' WHERE id = 'arrive-lisbon'`,
    )
    await screen.tap('Replace it with this trip')
    expect(server.writes).toHaveLength(2)
    const replace = () => screen.button('Replace it with this trip')!
    expect(replace().attributes()).toHaveProperty('disabled')
    await screen.wrapper.find('input[type=checkbox]').setValue(true)
    await screen.tap('Replace it with this trip')
    expect(server.writes).toHaveLength(3)
  })

  it('claims nothing about a version that another phone published', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const first = await openScreen(server, phone)
    await first.tap('Publish the trip')
    const [id] = server.shares.keys()
    server.accept(id, { version: 2, state: 'live', body: new Uint8Array([1]) })

    const screen = await openScreen(server, phone)
    const expectNoClaim = () => {
      expect(screen.wrapper.text()).toContain(
        'Another phone published the last version.',
      )
      expect(screen.wrapper.text()).not.toContain('no changes since then')
      expect(screen.button('Publish changes')!.attributes()).not.toHaveProperty(
        'disabled',
      )
    }
    expectNoClaim()
    await screen.tap('Publish changes')
    await screen.tap('Keep the newer version')
    expectNoClaim()
    expect(server.writes).toHaveLength(2)
  })

  it('says who must sign in for work of another planner', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const first = await openScreen(server, phone)
    first.store.online = false
    await first.tap('Publish the trip')

    plannerSessions.save({ ...SESSION, plannerId: 'ben', email: 'ben@x.com' })
    const screen = await openScreen(server, phone)
    expect(server.writes).toHaveLength(0)
    expect(screen.wrapper.text()).toContain('belongs to planner@example.com')
    expect(screen.button('Publish the trip')).toBeUndefined()
    await screen.tap('Drop the publish that waits')
    await screen.tap('Publish the trip')
    expect([...server.owners.values()]).toEqual(['ben'])
  })

  it('says when an account cannot stop the link', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    await screen.tap('Publish the trip')
    server.accept = () => false
    await screen.tap('Stop sharing…')
    await screen.tap('Stop the link now')
    expect(screen.wrapper.text()).toContain('The group can still open the trip')
    expect(screen.wrapper.text()).toContain(
      'This account cannot stop the link.',
    )
    expect(screen.wrapper.text()).not.toContain('cannot publish')
  })

  it('frees the trip after the server refused another person', async () => {
    plannerSessions.save(SESSION)
    const accept = server.accept.bind(server)
    server.accept = (id, share, who) => who === 'ben' && accept(id, share, who)
    const screen = await openScreen(server)
    await screen.tap('Publish the trip')
    // A second sign-in with the same account would never help.
    expect(screen.wrapper.text()).toContain(
      'This account cannot publish trips. Sign in with the account of a planner.',
    )
    expect(screen.wrapper.text()).not.toContain('Sign in again')

    const ben = { ...SESSION, plannerId: 'ben', email: 'ben@x.com' }
    plannerSessions.save(ben)
    window.dispatchEvent(new Event('focus'))
    await vi.waitFor(() =>
      expect(screen.wrapper.text()).toContain('belongs to planner@example.com'),
    )
    screen.store.online = false
    await screen.tap('Drop the publish that waits')
    expect(screen.wrapper.text()).toContain('Tabiki could not drop the publish')
    expect(screen.wrapper.text()).not.toContain('The group can already see it')

    screen.store.online = true
    await screen.tap('Drop the publish that waits')
    expect(screen.wrapper.text()).toContain('Only you can see this trip.')
    expect(screen.wrapper.text()).not.toContain('could not drop')
    await screen.tap('Publish the trip')
    expect(screen.wrapper.text()).toContain('no changes since then')
  })

  it('says why it sends nothing during a test day', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const testDay = new TestPlanService(new PlanSnapshotRepository(phone.db))
    await testDay.start(TRIP, 'Portugal', '2027-05-10')
    phone.sql.exec("UPDATE items SET time_start = '23:11'")
    const screen = await openScreen(server, phone)
    await screen.tap('Publish the trip')
    expect(screen.wrapper.text()).toContain(
      'A test day changed the plan of this trip, so Tabiki sent nothing.',
    )
    expect(screen.wrapper.text()).toContain('Only you can see this trip.')
    expect(server.writes).toHaveLength(0)

    await testDay.putBack(TRIP)
    await screen.tap('Publish the trip')
    expect(screen.wrapper.text()).toContain('no changes since then')
    expect(screen.wrapper.text()).not.toContain('A test day')
  })

  it('stops the link after a question', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const screen = await openScreen(server, phone)
    expect(screen.button('Stop sharing…')).toBeUndefined()
    await screen.tap('Publish the trip')
    await screen.tap('Stop sharing…')
    await screen.tap('Keep the link')
    expect(server.writes).toHaveLength(1)

    await screen.tap('Stop sharing…')
    await screen.tap('Stop the link now')
    expect(server.writes.at(-1)).toEqual({ version: 2, state: 'stopped' })
    const again = await openScreen(server, phone)
    for (const { wrapper } of [screen, again]) {
      expect(wrapper.text()).toContain('You stopped this link.')
      expect(wrapper.find('.share-link').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('Publish')
    }
  })

  it('makes a new link after a stop, and the old one stays closed', async () => {
    plannerSessions.save(SESSION)
    const phone = await sampleDevice()
    const screen = await openScreen(server, phone)
    await screen.tap('Publish the trip')
    const old = screen.link()
    expect(screen.button('Make a new link')).toBeUndefined()
    await screen.tap('Stop sharing…')
    await screen.tap('Stop the link now')

    const other = await openScreen(server, phone)
    await screen.tap('Make a new link')
    expect(screen.wrapper.text()).toContain('Only you can see this trip.')
    expect(screen.button('Make a new link')).toBeUndefined()
    expect(server.writes).toHaveLength(2)
    await screen.tap('Publish the trip')
    const next = screen.link()
    expect(next).not.toBe(old)
    // The second window learns about the new link by itself.
    await vi.waitFor(() => expect(other.link()).toBe(next))
    expect([...server.shares.values()].map(({ state }) => state)).toEqual([
      'stopped',
      'live',
    ])
  })

  it('never says that a link is stopped before the server confirms it', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    await screen.tap('Publish the trip')
    screen.store.online = false
    await screen.tap('Stop sharing…')
    await screen.tap('Stop the link now')
    expect(screen.wrapper.text()).toContain(
      'Not stopped yet. The group can still open the trip.',
    )
    expect(screen.wrapper.text()).not.toContain('You stopped this link.')
    expect(screen.button('Make a new link')).toBeUndefined()

    screen.store.online = true
    await screen.sharing.publisher.resumeAll()
    await vi.waitFor(() =>
      expect(screen.wrapper.text()).toContain('You stopped this link.'),
    )
  })

  describe('with a second window', () => {
    const codesAreOn = ({ wrapper }: Awaited<ReturnType<typeof openScreen>>) =>
      wrapper.find('[role=switch]').attributes('aria-checked')

    it('publishes what this screen shows', async () => {
      plannerSessions.save(SESSION)
      const phone = await sampleDevice()
      const screen = await openScreen(server, phone)
      const other = await openScreen(server, phone)
      await other.turnOn('Booking codes')
      expect(codesAreOn(screen)).toBe('false')
      await screen.tap('Publish the trip')
      const { switches } = (await screen.sharing.publisher.find(TRIP))!
      expect(switches.bookingCodes).toBe(false)
    })

    it('shows the end of a publish that the other window did', async () => {
      plannerSessions.save(SESSION)
      const phone = await sampleDevice()
      const screen = await openScreen(server, phone)
      const other = await openScreen(server, phone)
      other.store.online = false
      await other.tap('Publish the trip')
      await vi.waitFor(() =>
        expect(screen.wrapper.text()).toContain('did not confirm'),
      )
      other.store.online = true
      await other.sharing.publisher.resumeAll()
      await vi.waitFor(() =>
        expect(screen.wrapper.text()).toContain('no changes since then'),
      )
    })

    it('takes the question away when the other window stops the link', async () => {
      plannerSessions.save(SESSION)
      const phone = await sampleDevice()
      const other = await openScreen(server, phone)
      await other.tap('Publish the trip')
      const screen = await openScreen(server, phone)
      const [id] = server.shares.keys()
      const body = new Uint8Array([1])
      server.accept(id, { version: 2, state: 'live', body })
      await screen.turnOn('Costs')
      await screen.tap('Publish changes')
      expect(screen.button('Replace it with this trip')).toBeDefined()

      await other.tap('Stop sharing…')
      await other.tap('Stop the link now')
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() =>
        expect(screen.wrapper.text()).toContain('You stopped this link.'),
      )
      expect(screen.button('Replace it with this trip')).toBeUndefined()
      expect(screen.wrapper.find('[role=alert]').exists()).toBe(false)
    })

    it('takes an old problem away when the other window sends or stops', async () => {
      plannerSessions.save(SESSION)
      const phone = await sampleDevice()
      const other = await openScreen(server, phone)
      const screen = await openScreen(server, phone)
      const alert = () => screen.wrapper.find('[role=alert]')
      screen.store.online = false
      await screen.tap('Publish the trip')
      expect(alert().text()).toContain('keeps this publish on the phone')

      await other.sharing.publisher.resumeAll()
      await vi.waitFor(() =>
        expect(screen.wrapper.text()).toContain('no changes since then'),
      )
      expect(alert().exists()).toBe(false)

      await screen.turnOn('Costs')
      await screen.tap('Publish changes')
      expect(alert().exists()).toBe(true)
      window.dispatchEvent(new Event('focus'))
      await settled(screen.wrapper)
      // Nothing changed, so the text is still true.
      expect(alert().exists()).toBe(true)
      await vi.waitFor(() =>
        expect(other.button('Stop sharing…')).toBeDefined(),
      )
      await other.tap('Stop sharing…')
      await other.tap('Stop the link now')
      await vi.waitFor(() =>
        expect(screen.wrapper.text()).toContain('You stopped this link.'),
      )
      expect(alert().exists()).toBe(false)
    })

    it('reads the switches again when the person comes back', async () => {
      plannerSessions.save(SESSION)
      const phone = await sampleDevice()
      const screen = await openScreen(server, phone)
      const other = await openScreen(server, phone)
      await other.turnOn('Booking codes')
      window.dispatchEvent(new Event('focus'))
      await vi.waitFor(() => expect(codesAreOn(screen)).toBe('true'))
    })
  })

  it('does not act for a planner whom this screen does not show', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    plannerSessions.save({ ...SESSION, plannerId: 'ben', email: 'ben@x.com' })
    await screen.tap('Publish the trip')
    expect(server.writes).toHaveLength(0)
    expect(screen.wrapper.text()).toContain('ben@x.com is signed in')
    expect(screen.wrapper.text()).toContain('You signed in as ben@x.com.')
  })

  it('asks for the sign-in while a stop waits', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    await screen.tap('Publish the trip')
    screen.store.refusesToken = true
    await screen.tap('Stop sharing…')
    await screen.tap('Stop the link now')
    expect(screen.wrapper.text()).toContain(
      'Sign in to stop the link. The group can still open the trip.',
    )
    await screen.signIn()
    expect(screen.wrapper.text()).toContain('You stopped this link.')
  })

  it.each([true, false])(
    'explains why a full phone kept the sign-in (expiry %s)',
    async (expired) => {
      const signInId = crypto.randomUUID()
      plannerSessions.save({ ...SESSION, signInId })
      vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
      const choice = {
        revision: crypto.randomUUID(),
        generation: '0',
        signInId,
      }
      await startPhoneChoices({
        choices: () => Promise.resolve(choice),
        choose: () => Promise.resolve({ full: true }),
      })
      const screen = await openScreen(server)
      if (expired) {
        screen.store.refusesToken = true
        await screen.tap('Publish the trip')
      } else await screen.tap('Sign out')
      expect(
        screen.wrapper
          .text()
          .includes('This phone is full. You are still signed in.'),
      ).toBe(true)
      expect(screen.wrapper.text().includes('The server cannot answer')).toBe(
        false,
      )
      expect(plannerSessions.load()?.signInId === signInId).toBe(true)
      expect(server.writes).toHaveLength(0)
    },
  )

  it('signs out, and then sends nothing that waited', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    expect(screen.wrapper.text()).toContain(
      'You signed in as planner@example.com.',
    )
    screen.store.online = false
    await screen.tap('Publish the trip')
    await screen.tap('Sign out')
    expect(plannerSessions.load()).toBeNull()
    expect(screen.wrapper.text()).toContain('Only you can see this trip.')

    screen.store.online = true
    await screen.signIn()
    await screen.sharing.publisher.resumeAll()
    expect(server.writes).toHaveLength(0)
  })

  it('tries again with the signal and each minute', async () => {
    plannerSessions.save(SESSION)
    vi.useFakeTimers()
    const { db } = await sampleDevice()
    const sharing = createSharing(
      db,
      new FakeShareStore(server),
      plannerSessions,
    )
    const resume = vi.spyOn(sharing.publisher, 'resumeAll').mockResolvedValue()
    keepSending(sharing)
    expect(resume).toHaveBeenCalledTimes(1)
    window.dispatchEvent(new Event('online'))
    expect(resume).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(60_000)
    expect(resume).toHaveBeenCalledTimes(3)
    vi.useRealTimers()
  })

  it('shows the sign-in again when the server refuses the planner', async () => {
    plannerSessions.save(SESSION)
    const screen = await openScreen(server)
    screen.store.faults = ['sign-in-needed']
    await screen.tap('Publish the trip')
    expect(screen.wrapper.text()).toContain('Sign in again.')
    await screen.signIn()
    expect(server.writes).toHaveLength(1)
  })
})
