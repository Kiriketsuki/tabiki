/**
 * A time as a file can hold it: "19:00", "19:00:00" or "19:00:00+09:00". The
 * first group is the part that a person reads.
 */
export const SAVED_TIME =
  /^(\d{1,2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i
