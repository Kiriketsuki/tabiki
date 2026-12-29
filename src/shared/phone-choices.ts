/** A revision identifies one decision. A generation identifies one set of trip notes. */
export interface PhoneChoice {
  readonly revision: string
  readonly generation: string
  readonly signInId: string
}

export interface PhoneDecisions {
  choices(call: { adopt?: string }): Promise<PhoneChoice | { full: true }>
  choose(call: { revision: string; signInId: string }): Promise<PhoneChoice>
}

const NOTES = [
  'tabiki.lastBackupTrips',
  'tabiki:waiting-files',
  'tabiki:test-day',
] as const
type TripNote = (typeof NOTES)[number]
export const isTripNote = (key: string): key is TripNote =>
  NOTES.some((note) => note === key)
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
export const isSignInId = (value: string) =>
  typeof value === 'string' && UUID.test(value)

function check(choice: PhoneChoice): PhoneChoice {
  const { revision, generation, signInId } = choice
  if (
    !isSignInId(revision) ||
    !(generation === '0' || generation === '?' || isSignInId(generation)) ||
    !(signInId === '-' || isSignInId(signInId))
  )
    throw new Error('The phone did not confirm the choice.')
  return choice
}

// No bridge on the web. A phone without a readable decision must leave its copies alone.
let phone: PhoneDecisions | undefined
let current: PhoneChoice | undefined
let full: { adopt?: string } | undefined
let opening = 0

export function phoneChoice() {
  return current
}

function prefix(generation: string) {
  return generation === '0' ? '' : 'tabiki:' + generation + '\n'
}

export function readTripNote(key: TripNote): string | null {
  if (phone && !current) return null
  const copy = localStorage.getItem(key)
  if (!current || copy === null) return copy
  const tag = prefix(current.generation)
  if (!tag && copy.startsWith('tabiki:')) return null
  return copy.startsWith(tag) ? copy.slice(tag.length) : null
}

export function writeTripNote(key: TripNote, value?: string) {
  if (phone && !current) return
  if (
    current &&
    !(value !== undefined && current.generation === '?') &&
    localStorage.getItem(key) !== null &&
    readTripNote(key) === null
  )
    return
  if (value === undefined) localStorage.removeItem(key)
  else
    localStorage.setItem(
      key,
      current ? prefix(current.generation) + value : value,
    )
}

/** Only the first upgrade can adopt a sign-in. An unreadable page sends no name. */
export async function openPhoneChoices(bridge: PhoneDecisions, adopt?: string) {
  const start = ++opening
  phone = bridge
  current = undefined
  full = undefined
  const before = NOTES.map((key) => [key, localStorage.getItem(key)] as const)
  const first = await bridge.choices({ adopt })
  if (opening !== start) throw new Error('Another screen started.')
  if ('full' in first) {
    full = { adopt }
    return
  }
  current = check(first)
  if (current.generation === '0' || current.generation === '?') return
  // Check on every cold start. A page reload cannot prove that a write reached disk.
  // A different page may have written a newer backup while the phone answered.
  for (const [key, copy] of before) {
    if (
      copy !== null &&
      !copy.startsWith(prefix(current.generation)) &&
      localStorage.getItem(key) === copy
    )
      localStorage.removeItem(key)
  }
}

/** Both fresh sign-ins and sign-outs compare with the decision the action started on. */
export async function chooseOnPhone(
  before: PhoneChoice | undefined,
  signInId: string,
) {
  if (
    !phone ||
    !before ||
    current !== before ||
    !(signInId === '-' || isSignInId(signInId))
  )
    throw new Error('The sign-in changed.')
  const selected = check(
    await phone.choose({ revision: before.revision, signInId }),
  )
  if (
    current !== before ||
    selected.revision === before.revision ||
    selected.generation !== before.generation ||
    selected.signInId !== signInId
  )
    throw new Error('The phone did not confirm the sign-in.')
  current = selected
}

export async function phoneStillAllows(signInId: string): Promise<boolean> {
  const before = current
  if (!before || !phone || before.signInId !== signInId) return false
  const next = await phone.choices({})
  if (current !== before || 'full' in next) return false
  if (
    check(next).revision === before.revision &&
    next.generation === before.generation &&
    next.signInId === signInId
  )
    return true
  // The other screen made a newer choice. Its copy on the page belongs to it.
  current = undefined
  return false
}

/** A phone already full at upgrade can try to record its choice after making room. */
export async function choiceForDelete(retry: boolean) {
  if (phone && full && retry) await openPhoneChoices(phone, full.adopt)
  if (full) return null
  if (!current) throw new Error('The phone did not confirm the choice.')
  return current
}
