/** Event data for a camera move that a tap on a control of the app starts. */
export const PERSON_MOVE = { startedByPerson: true } as const

/**
 * MapLibre adds `originalEvent` to the moves of its own gestures. It adds nothing
 * to a flight, a resize or a change of the padding.
 */
export function isPersonMove(event: object): boolean {
  return (
    ('originalEvent' in event && event.originalEvent != null) ||
    ('startedByPerson' in event && event.startedByPerson === true)
  )
}
