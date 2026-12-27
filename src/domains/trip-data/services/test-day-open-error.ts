import { PlainError } from './plain-error'

/** A test day keeps the real plan outside the trip, so the person must end it first. */
export class TestDayOpenError extends PlainError {}
