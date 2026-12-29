// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { ShareRepository } from '@/domains/sharing/repositories/ShareRepository'
import {
  plannerSessions,
  startPhoneChoices,
} from '@/domains/sharing/services/planner-session'
import { PublishService } from '@/domains/sharing/services/publish-service'
import { PublishWork, ticketOf } from '@/domains/sharing/services/publish-work'
import { webCryptoSealing } from '@/domains/sharing/services/sealing'
import type { PhoneChoice, PhoneDecisions } from '@/shared/phone-choices'
import { sampleDevice } from '@test/helpers/backup-device'
import { FakeShareStore, ShareServer } from '@test/helpers/share-server'

const TRIP = 'portugal-sample'
const KEY = 'tabiki:planner-session'
const NAME = () => crypto.randomUUID()

afterEach(() => vi.unstubAllGlobals())

/** Only the sample and the in-memory share store. Count requests without logging their contents. */
async function phone() {
  const { db } = await sampleDevice()
  const shares = new ShareRepository(db)
  const server = new ShareServer()
  const store = new FakeShareStore(server)
  const counts = { puts: 0, refreshes: 0, checks: 0 }
  const put = store.put.bind(store)
  store.put = (...args) => {
    counts.puts++
    return put(...args)
  }
  const session = {
    plannerId: 'sample',
    email: '',
    refreshToken: '',
    signInId: NAME(),
  }
  let decision: PhoneChoice = {
    revision: NAME(),
    generation: '0',
    signInId: session.signInId,
  }
  const copies = new Map([[KEY, JSON.stringify(session)]])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => copies.get(key) ?? null,
    setItem(key: string, value: string) {
      if (key === KEY) counts.refreshes++
      copies.set(key, value)
    },
    removeItem(key: string) {
      copies.delete(key)
    },
  })
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  let changeAt = 0
  let fault = false
  const native: PhoneDecisions = {
    choices({ adopt }) {
      if (!adopt && ++counts.checks === changeAt) {
        if (fault) return Promise.reject(new Error('No answer.'))
        decision = { ...decision, revision: NAME(), signInId: '-' }
      }
      return Promise.resolve(decision)
    },
    choose({ revision, signInId }) {
      if (revision !== decision.revision)
        return Promise.reject(new Error('Stale.'))
      decision = { ...decision, revision: NAME(), signInId }
      return Promise.resolve(decision)
    },
  }
  await startPhoneChoices(native)
  const deps = {
    shares,
    store,
    sessions: plannerSessions,
    sealing: webCryptoSealing,
  }
  const service = new PublishService(deps)
  await service.savePlannerName(TRIP, 'Sample')
  const work = new PublishWork(
    deps,
    ticketOf((await shares.find(TRIP))!),
    new AbortController().signal,
  )
  return {
    native,
    counts,
    server,
    service,
    store,
    run: (close: boolean) =>
      close ? work.closeUnused(session) : service.publish(TRIP),
    failAt(number: number, fail = false) {
      changeAt = number
      fault = fail
    },
    async restart() {
      copies.set(KEY, JSON.stringify(session))
      await startPhoneChoices(native)
    },
  }
}

it.each([true, false])(
  'checks the sign-in before the request, send and refresh (unused %s)',
  async (close) => {
    const ok = await phone()
    await ok.run(close)
    expect(ok.counts).toMatchObject({ puts: 1, refreshes: 1, checks: 3 })
    expect(ok.server.writes.length).toBe(1)
    for (const [stage, puts, writes] of [
      [1, 0, 0],
      [2, 1, 0],
      [3, 1, 1],
    ]) {
      const device = await phone()
      device.failAt(stage)
      await device.run(close)
      expect(device.counts.puts).toBe(puts)
      expect(device.server.writes.length).toBe(writes)
      expect(device.counts.refreshes).toBe(0)
    }
    const unreadable = await phone()
    unreadable.failAt(1, true)
    await unreadable.run(close)
    expect(unreadable.counts.puts).toBe(0)
    expect(unreadable.server.writes.length).toBe(0)
  },
)

it.each([true, false])(
  'records the end of a sign-in before returning (expiry %s)',
  async (expired) => {
    const device = await phone()
    if (expired) {
      device.store.refusesToken = true
      expect((await device.service.publish(TRIP)).kind).toBe('sign-in-needed')
    } else {
      await device.service.signOut()
    }
    const before = device.counts.puts
    for (let i = 0; i < 2; i++) {
      await device.restart()
      expect(plannerSessions.load() === null).toBe(true)
      await device.service.resumeAll()
    }
    expect(device.counts.puts).toBe(before)
    expect(device.server.writes.length).toBe(0)
  },
)

it.each([true, false])(
  'reports a full phone when the sign-out cannot be saved (expiry %s)',
  async (expired) => {
    const device = await phone()
    device.native.choose = () => Promise.resolve({ full: true })
    if (expired) {
      device.store.refusesToken = true
      expect(await device.service.publish(TRIP)).toMatchObject({
        kind: 'waiting',
        reason: 'still-signed-in',
      })
    } else {
      await expect(device.service.signOut()).rejects.toThrow(
        'This phone is full. You are still signed in.',
      )
    }
    expect(plannerSessions.load() !== null).toBe(true)
    expect(device.server.writes.length).toBe(0)
  },
)
