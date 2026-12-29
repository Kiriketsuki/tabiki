// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  plannerSessions,
  startPhoneChoices,
} from '@/domains/sharing/services/planner-session'
import {
  phoneChoice,
  readTripNote,
  writeTripNote,
  type PhoneChoice,
  type PhoneDecisions,
} from '@/shared/phone-choices'
import { deleteLateTraces, deleteTraces } from '@/shared/db/delete-traces'
import {
  lastBackup,
  lastContents,
  rememberBackup,
} from '@/domains/trip-data/adapters/backup-notes'

const KEY = 'tabiki:planner-session'
const session = () => ({
  plannerId: 'sample',
  email: '',
  refreshToken: '',
  signInId: crypto.randomUUID(),
})

beforeEach(() => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('keeps a page copy unused until the phone confirms it', () => {
  const copy = JSON.stringify(session())
  localStorage.setItem(KEY, copy)
  expect(plannerSessions.load() === null).toBe(true)
  expect(localStorage.getItem(KEY) === copy).toBe(true)
})

function makePhone() {
  let current: PhoneChoice | undefined
  const phone = {
    choices: vi.fn<PhoneDecisions['choices']>(({ adopt }) => {
      if (!current) {
        if (!adopt) return Promise.reject(new Error('No upgrade.'))
        current = {
          revision: crypto.randomUUID(),
          generation: '0',
          signInId: adopt,
        }
      }
      return Promise.resolve(current)
    }),
    choose: vi.fn<PhoneDecisions['choose']>(({ revision, signInId }) => {
      if (!current || current.revision !== revision)
        return Promise.reject(new Error('Older revision.'))
      current = { ...current, revision: crypto.randomUUID(), signInId }
      return Promise.resolve(current)
    }),
    erase(end: boolean) {
      current = {
        revision: crypto.randomUUID(),
        generation: crypto.randomUUID(),
        signInId: end ? '-' : current!.signInId,
      }
    },
  }
  return phone
}

it('adopts only the random name on upgrade and keeps a sign-out across two late copies', async () => {
  const phone = makePhone()
  const a = session()
  const b = session()
  localStorage.setItem(KEY, JSON.stringify(a))
  expect(await startPhoneChoices(phone)).toBe(true)
  expect(phone.choices).toHaveBeenCalledExactlyOnceWith({ adopt: a.signInId })
  const first = phoneChoice()!
  await plannerSessions.change!(null)
  expect(phone.choose).toHaveBeenCalledExactlyOnceWith({
    revision: first.revision,
    signInId: '-',
  })
  expect(localStorage.getItem(KEY)).toBeNull()
  await plannerSessions.change!(Promise.resolve(b))
  expect(plannerSessions.load()?.signInId === b.signInId).toBe(true)
  await plannerSessions.change!(null)
  for (const old of [a, b, a]) {
    localStorage.setItem(KEY, JSON.stringify(old))
    expect(await startPhoneChoices(phone)).toBe(true)
    expect(plannerSessions.load()).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
  }
})

it('keeps the previous page value until the durable choice succeeds', async () => {
  const phone = makePhone()
  const a = session()
  const old = JSON.stringify(a)
  localStorage.setItem(KEY, old)
  await startPhoneChoices(phone)
  phone.choose.mockRejectedValueOnce(new Error('Disk unavailable.'))
  await expect(plannerSessions.change!(null)).rejects.toMatchObject({
    reason: 'phone-choice',
  })
  expect(localStorage.getItem(KEY) === old).toBe(true)
  expect(await startPhoneChoices(phone)).toBe(true)
  expect(plannerSessions.load()?.signInId === a.signInId).toBe(true)
})

it('a delayed sign-in on an older page cannot replace a later decision', async () => {
  const phone = makePhone()
  await startPhoneChoices(phone)
  const later = Promise.withResolvers<ReturnType<typeof session>>()
  const pending = plannerSessions.change!(later.promise)
  const newer = session()
  await plannerSessions.change!(Promise.resolve(newer))
  later.resolve(session())
  await expect(pending).rejects.toMatchObject({ reason: 'phone-choice' })
  expect(phone.choose).toHaveBeenCalledOnce()
  expect(plannerSessions.load()?.signInId === newer.signInId).toBe(true)
})

it('does not accept a placeholder or send a non-random name to the phone', async () => {
  const phone = makePhone()
  const invalid = { ...session(), signInId: '-' }
  localStorage.setItem(KEY, JSON.stringify(invalid))
  await startPhoneChoices(phone)
  expect(plannerSessions.load() === null).toBe(true)
  await expect(
    plannerSessions.change!(Promise.resolve(invalid)),
  ).rejects.toThrow()
  expect(phone.choose).not.toHaveBeenCalled()
})

const keys = [
  'tabiki.lastBackupTrips',
  'tabiki:waiting-files',
  'tabiki:test-day',
] as const
it('neither uses nor clears old data when the decision cannot be read', async () => {
  const phone = makePhone()
  const old = JSON.stringify(session())
  localStorage.setItem(KEY, old)
  for (const key of keys) localStorage.setItem(key, 'before')
  phone.choices.mockRejectedValueOnce(new Error('Unavailable.'))
  expect(await startPhoneChoices(phone)).toBe(false)
  expect(plannerSessions.load()).toBeNull()
  expect(localStorage.getItem(KEY) === old).toBe(true)
  for (const key of keys) {
    expect(readTripNote(key)).toBeNull()
    writeTripNote(key)
    writeTripNote(key, 'new')
    expect(localStorage.getItem(key)).toBe('before')
  }
})

it.each([true, false])(
  'keeps the checkbox across a page reload and a cold start (%s)',
  async (end) => {
    const phone = makePhone()
    const a = session()
    localStorage.setItem(KEY, JSON.stringify(a))
    await startPhoneChoices(phone)
    localStorage.setItem('trkip:plain-letters', 'on')
    phone.erase(end)
    await deleteTraces()
    for (let start = 0; start < 2; start++) {
      localStorage.setItem(KEY, JSON.stringify(a))
      for (const key of keys) localStorage.setItem(key, 'old')
      localStorage.setItem('trkip:theme', 'night')
      expect(await startPhoneChoices(phone)).toBe(true)
      expect(
        plannerSessions.load()?.signInId === (end ? undefined : a.signInId),
      ).toBe(true)
      for (const key of keys) expect(localStorage.getItem(key)).toBeNull()
      expect(localStorage.getItem('trkip:theme')).toBe('night')
      expect(localStorage.getItem('trkip:plain-letters')).toBe('on')
    }
    const newer = session()
    await plannerSessions.change!(Promise.resolve(newer))
    await startPhoneChoices(phone)
    expect(plannerSessions.load()?.signInId === newer.signInId).toBe(true)
  },
)

it('keeps a later backup at the very same time and never repeats a broad delete', async () => {
  const phone = makePhone()
  const when = String(Date.now() - 50)
  const old = [{ id: 'old', name: 'old', date: when, link: null }]
  const next = [{ id: 'later', name: 'later', date: when, link: null }]
  await startPhoneChoices(phone)
  rememberBackup(when, old, true)
  phone.erase(false)
  await startPhoneChoices(phone)
  expect(lastContents()).toBeNull()
  expect(lastBackup()).toBe(Number(when))
  rememberBackup(when, next, true)
  writeTripNote('tabiki:waiting-files', 'later')
  writeTripNote('tabiki:test-day', 'today')
  localStorage.setItem('tabiki:trips-deleted-at', when)
  localStorage.setItem('another-note', 'untouched')
  sessionStorage.setItem('tabiki:restarts-after-delete', '1')
  await deleteLateTraces()
  for (let i = 0; i < 2; i++) {
    await startPhoneChoices(phone)
    expect(lastContents()).toEqual(next)
    expect(readTripNote('tabiki:waiting-files')).toBe('later')
    expect(readTripNote('tabiki:test-day')).toBe('today')
    expect(localStorage.getItem('another-note')).toBe('untouched')
  }
  phone.erase(true)
  await startPhoneChoices(phone)
  for (const key of keys) expect(localStorage.getItem(key)).toBeNull()
  expect(lastBackup()).toBe(Number(when))
})

it('a late page cannot clear a newer sign-in or note while its answer travels', async () => {
  const phone = makePhone()
  const a = session(),
    b = session()
  localStorage.setItem(KEY, JSON.stringify(a))
  await startPhoneChoices(phone)
  phone.erase(true)
  const opening = startPhoneChoices(phone)
  localStorage.setItem(KEY, JSON.stringify(b))
  localStorage.setItem('tabiki:test-day', 'from a later page')
  await opening
  expect(localStorage.getItem(KEY) === JSON.stringify(b)).toBe(true)
  writeTripNote('tabiki:test-day')
  expect(localStorage.getItem('tabiki:test-day')).toBe('from a later page')
})

it('keeps the next page when a durable sign-in reply arrives out of order', async () => {
  const phone = makePhone()
  await startPhoneChoices(phone)
  const old = session()
  const next = session()
  const pause = Promise.withResolvers<void>()
  const accepted = Promise.withResolvers<PhoneChoice>()
  const choose = phone.choose.getMockImplementation()!
  phone.choose.mockImplementationOnce(async (request) => {
    const answer = await choose(request)
    if ('full' in answer) throw new Error('Expected space.')
    accepted.resolve(answer)
    await pause.promise
    return answer
  })
  const delayed = plannerSessions.change!(Promise.resolve(old))
  const saved = await accepted.promise
  await phone.choose({ revision: saved.revision, signInId: next.signInId })
  localStorage.setItem(KEY, JSON.stringify(next))
  pause.resolve()
  await expect(delayed).rejects.toThrow()
  expect(localStorage.getItem(KEY) === JSON.stringify(next)).toBe(true)
  await startPhoneChoices(phone)
  expect(plannerSessions.load()?.signInId === next.signInId).toBe(true)
})

it('a slower startup cannot replace the decision of a later startup', async () => {
  const phone = makePhone()
  const pause = Promise.withResolvers<void>()
  const choices = phone.choices.getMockImplementation()!
  phone.choices.mockImplementationOnce(async (request) => {
    const answer = await choices(request)
    await pause.promise
    return answer
  })
  const old = startPhoneChoices(phone)
  phone.erase(true)
  await startPhoneChoices(phone)
  const saved = phoneChoice()
  pause.resolve()
  expect(await old).toBe(false)
  expect(phoneChoice() === saved).toBe(true)
})

it('reads new notes after a damaged record without clearing an older unverified note', async () => {
  const phone = makePhone()
  const recovered = {
    revision: crypto.randomUUID(),
    generation: '?',
    signInId: '-',
  }
  phone.choices.mockResolvedValue(recovered)
  localStorage.setItem('tabiki:test-day', 'leave this copy')
  await startPhoneChoices(phone)
  expect(readTripNote('tabiki:test-day')).toBeNull()
  writeTripNote('tabiki:waiting-files', 'later')
  expect(await startPhoneChoices(phone)).toBe(true)
  expect(readTripNote('tabiki:waiting-files')).toBe('later')
  expect(localStorage.getItem('tabiki:test-day')).toBe('leave this copy')
})

it.each(['-', 'new'])(
  'checks the saved decision after a lost reply (%s)',
  async (kind) => {
    const phone = makePhone()
    const a = session()
    localStorage.setItem(KEY, JSON.stringify(a))
    await startPhoneChoices(phone)
    const choose = phone.choose.getMockImplementation()!
    phone.choose.mockImplementationOnce(async (request) => {
      await choose(request)
      throw new Error('Lost reply.')
    })
    const later = kind === '-' ? null : session()
    await plannerSessions.change!(later ? Promise.resolve(later) : null)
    expect(plannerSessions.load()?.signInId === later?.signInId).toBe(true)
    expect(phone.choices).toHaveBeenCalledWith({ confirm: true })
    expect(phone.choose).toHaveBeenCalledTimes(1)
    await plannerSessions.change!(Promise.resolve(session()))
    expect(plannerSessions.load() !== null).toBe(true)
  },
)

it('never treats a lost answer as a sign-out of a later planner', async () => {
  const phone = makePhone()
  const a = session(),
    b = session()
  localStorage.setItem(KEY, JSON.stringify(a))
  await startPhoneChoices(phone)
  const choose = phone.choose.getMockImplementation()!
  phone.choose.mockImplementationOnce(async (request) => {
    await choose({ ...request, signInId: b.signInId })
    localStorage.setItem(KEY, JSON.stringify(b))
    throw new Error('Lost reply.')
  })
  await expect(plannerSessions.change!(null)).rejects.toThrow()
  expect(localStorage.getItem(KEY) === JSON.stringify(b)).toBe(true)
  await startPhoneChoices(phone)
  expect(plannerSessions.load()?.signInId === b.signInId).toBe(true)
})
