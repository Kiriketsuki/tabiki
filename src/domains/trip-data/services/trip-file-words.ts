import type { ValidationIssue, ValidationResult } from '@/lib/trkip-format'
import { logger } from '@/shared/logger'

const START_AGAIN =
  'The first part of this file is not complete. Export the trip again.'

const MISSING: Readonly<Record<string, string>> = {
  slug: 'The short name of the trip is missing. Add a line with "slug".',
  trip: 'The day does not say to which trip it belongs. Add a line with "trip".',
}

/** The name of each field of a trip file, as a person says it. */
const NAMES: Readonly<Record<string, string>> = {
  name: 'name of the trip',
  home_currency: 'currency of the trip',
  start_date: 'first day of the trip',
  end_date: 'last day of the trip',
  date: 'date of the day',
  day_number: 'number of the day',
  'destinations.name': 'name of a destination',
  'destinations.country': 'country of a destination',
  'destinations.lat': 'latitude of a destination',
  'destinations.lng': 'longitude of a destination',
  'bookings.id': 'id of a booking',
  'bookings.type': 'kind of a booking',
  'bookings.name': 'name of a booking',
  'bookings.status': 'stage of a booking',
  'bookings.confirmation_code': 'booking code',
  'bookings.provider': 'provider of a booking',
  'bookings.date_start': 'start date of a booking',
  'bookings.date_end': 'end date of a booking',
  'bookings.cost_amount': 'price of a booking',
  'bookings.cost_currency': 'currency of a booking',
  'bookings.attachments.id': 'id of a file',
  'bookings.attachments.file_path': 'path of a file',
  'bookings.attachments.thumbnail_path': 'path of a small picture',
  'bookings.attachments.filename': 'name of a file',
  'bookings.attachments.kind': 'kind of a file',
  'bookings.attachments.mime_type': 'type of a file',
  'bookings.attachments.size_bytes': 'size of a file',
  'budget.total_amount': 'total budget',
  'budget.home_currency': 'currency of the budget',
  'budget.categories.allocated_amount': 'amount in the budget',
  'map.pins.location.name': 'name of a place',
  'map.pins.location.address': 'address of a place',
  'map.pins.location.lat': 'latitude of a place',
  'map.pins.location.lng': 'longitude of a place',
  title: 'title of a day',
  'items.id': 'id of a stop',
  'items.type': 'kind of a stop',
  'items.name': 'name of a stop',
  'items.duration': 'length of a stop',
  'items.category': 'kind of a stop',
  'items.time_start': 'start time of a stop',
  'items.time_end': 'end time of a stop',
  'items.booked': 'booking choice of a stop',
  'items.cost.amount': 'price of a stop',
  'items.cost.currency': 'currency of a price',
  'items.location.name': 'name of a place',
  'items.location.address': 'address of a place',
  'items.location.lat': 'latitude of a place',
  'items.location.lng': 'longitude of a place',
}

const UNREADABLE: Readonly<Record<string, string>> = {
  destinations: 'the destinations of this trip',
  bookings: 'the bookings of this trip',
  'bookings.item_ids': 'the stops of a booking',
  'bookings.attachments': 'the files of a booking',
  items: 'the stops of this day',
}

interface Place {
  readonly file: string
  readonly field: string
}

/** Splits `day-1.trkip:items[0].name` and drops the numbers of the entries. */
function placeOf({ field = '' }: ValidationIssue): Place {
  const end = field.indexOf('.trkip:')
  const file = end < 0 ? '' : field.slice(0, end + '.trkip'.length)
  const path = end < 0 ? field : field.slice(end + '.trkip:'.length)
  return { file, field: path.replace(/\[\d+\]/g, '') }
}

const PAIRS: Readonly<Record<string, string>> = {
  'bookings.cost_amount': 'price and currency',
  'bookings.cost_currency': 'price and currency',
  'items.cost.amount': 'price and currency',
  'items.cost.currency': 'price and currency',
  'bookings.date_start': 'start and end dates',
  'bookings.date_end': 'start and end dates',
  'items.time_start': 'start and end times',
  'items.time_end': 'start and end times',
  'destinations.lat': 'latitude and longitude',
  'destinations.lng': 'latitude and longitude',
  'items.location.lat': 'latitude and longitude',
  'items.location.lng': 'latitude and longitude',
}

/** A second import keeps both saved values when it cannot read one of them. */
export function explainSavedPair(issue: ValidationIssue): ValidationIssue {
  if (issue.code !== 'UNREADABLE_FIELD') return issue
  const pair = PAIRS[placeOf(issue).field]
  return pair
    ? { ...issue, message: `${issue.message} Tabiki keeps the saved ${pair}.` }
    : issue
}

function cannotRead({ message, line }: ValidationIssue): string {
  if (message.includes('frontmatter delimiter')) {
    return 'This is not a trip file. A trip file starts and ends its first part with the line "---".'
  }
  return line === undefined
    ? 'Tabiki cannot read this file.'
    : `Tabiki cannot read line ${line} of this file.`
}

function missing(field: string): string {
  if (MISSING[field]) return MISSING[field]
  return `The ${NAMES[field] ?? `line "${field}"`} is missing.`
}

function wrongType(issue: ValidationIssue, { file, field }: Place): string {
  if (field === 'type') {
    return issue.severity === 'warning'
      ? `Tabiki left out ${file}, because it is no trip and no day.`
      : START_AGAIN
  }
  if (field === 'day_number') {
    return 'The number of the day must be a whole number from 1.'
  }
  if (field === 'status') {
    return `Tabiki does not know the stage "${String(issue.value)}" of the trip.`
  }
  if (field === 'destinations.lat' || field === 'destinations.lng') {
    return `The ${NAMES[field]} must be a number.`
  }
  return `Tabiki cannot read ${UNREADABLE[field] ?? `the line "${field}"`}.`
}

type Words = (issue: ValidationIssue, place: Place) => string

const WORDS: Readonly<Record<string, Words>> = {
  UNREADABLE_FIELD: ({ line }, { field }) =>
    `Tabiki will skip the ${NAMES[field] ?? 'value'} on line ${line}.`,
  UNREADABLE_PART: ({ line }, { field }) =>
    `Tabiki will skip part of the ${NAMES[field] ?? 'value'} on line ${line}.`,
  PARSE_ERROR: (issue, { file }) =>
    issue.severity === 'warning'
      ? `There are two trips. Tabiki uses ${file}.`
      : cannotRead(issue),
  MISSING_TRIP: () => 'The file with the trip is missing. Add "trip.trkip".',
  MISSING_VERSION: () => START_AGAIN,
  UNKNOWN_VERSION: () =>
    'This file comes from another version of Tabiki. Check the trip well.',
  UNKNOWN_FIELD: (_issue, { field }) =>
    `Tabiki does not know "${field}". It keeps the text.`,
  MISSING_FIELD: (_issue, { field }) => missing(field),
  MISSING_DATE: (_issue, { field }) => missing(field),
  MISSING_NAME: (_issue, { field }) => missing(field),
  MISSING_ITEM_TYPE: (_issue, { field }) => missing(field),
  MISSING_COST_CURRENCY: (_issue, { field }) => missing(field),
  INVALID_DATE: (_issue, { field }) =>
    `The ${NAMES[field] ?? 'date'} must look like 2027-05-10.`,
  DATE_ORDER: () => 'The trip ends before it starts.',
  TIME_DURATION: ({ value }) =>
    `The time "${String(value)}" must look like 09:30.`,
  UNKNOWN_CURRENCY: ({ value }) =>
    `Tabiki does not know the currency "${String(value)}". Use a code such as EUR.`,
  INVALID_COST_AMOUNT: () => 'A price must be a number.',
  NON_INTEGER_COST: () => 'A price must be a whole number.',
  INVALID_ITEM_TYPE: ({ value }) =>
    `Tabiki does not know the kind of stop "${String(value)}".`,
  DUPLICATE_ID: ({ value }) =>
    `Two stops of one day have the same id: ${String(value)}.`,
  INVALID_TYPE: wrongType,
}

const inPlainWords = (issue: ValidationIssue): ValidationIssue => ({
  ...issue,
  message: WORDS[issue.code]?.(issue, placeOf(issue)) ?? issue.message,
})

/**
 * Gives the result of the file reader with a plain message for each problem. The
 * code and the technical message stay in the log for the author of the file.
 */
export function explainTripFiles({
  errors,
  warnings,
}: ValidationResult): ValidationResult {
  const issues = [...errors, ...warnings]
  if (issues.length > 0) {
    logger.error(
      '[import] The trip files have problems',
      issues.map(({ code, field, line, message }) => ({
        code,
        field,
        line,
        message,
      })),
    )
  }
  return {
    errors: errors.map(inPlainWords),
    warnings: warnings.map(inPlainWords),
  }
}
