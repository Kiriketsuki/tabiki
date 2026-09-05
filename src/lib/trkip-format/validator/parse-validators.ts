// Parser-level field validators that operate on raw Record<string, unknown> data
// before it is typed as Trip/Day. Used by trip-parser.ts and day-parser.ts.
import type { ValidationIssue, ValidationResult } from '../types/common'
import { FORMAT_VERSION, COMMON_CURRENCIES } from '../constants'
import {
  isValidDate,
  isValidTime,
  isValidItemType,
  isValidTripStatus,
  makeIssue,
} from './utils'

export { isValidDate, isValidTime, isValidItemType, isValidTripStatus }

export function validateTripFields(
  data: Record<string, unknown>,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // type
  if (data.type !== 'trip') {
    errors.push(
      makeIssue(
        'INVALID_TYPE',
        'error',
        'type must be "trip"',
        'type',
        data.type,
      ),
    )
  }

  // format_version
  if (!data.format_version) {
    errors.push(
      makeIssue(
        'MISSING_VERSION',
        'error',
        'format_version is required',
        'format_version',
      ),
    )
  } else if (data.format_version !== FORMAT_VERSION) {
    const fv = data.format_version as string
    warnings.push(
      makeIssue(
        'UNKNOWN_VERSION',
        'warning',
        `Unknown format_version "${fv}", parsing with best effort`,
        'format_version',
        data.format_version,
      ),
    )
  }

  // required string fields
  for (const field of ['name', 'slug', 'home_currency'] as const) {
    if (typeof data[field] !== 'string' || data[field].length === 0) {
      errors.push(
        makeIssue('MISSING_FIELD', 'error', `${field} is required`, field),
      )
    }
  }

  // ISO 4217 currency warning for home_currency
  if (typeof data.home_currency === 'string' && data.home_currency.length > 0) {
    if (!COMMON_CURRENCIES.has(data.home_currency)) {
      warnings.push(
        makeIssue(
          'UNKNOWN_CURRENCY',
          'warning',
          `Unknown currency "${data.home_currency}" — not a recognized ISO 4217 code`,
          'home_currency',
          data.home_currency,
        ),
      )
    }
  }

  // dates
  for (const field of ['start_date', 'end_date'] as const) {
    if (typeof data[field] !== 'string') {
      errors.push(
        makeIssue('MISSING_DATE', 'error', `${field} is required`, field),
      )
    } else if (!isValidDate(data[field])) {
      errors.push(
        makeIssue(
          'INVALID_DATE',
          'error',
          `${field} must be a valid YYYY-MM-DD date`,
          field,
          data[field],
        ),
      )
    }
  }

  // date ordering
  if (
    typeof data.start_date === 'string' &&
    isValidDate(data.start_date) &&
    typeof data.end_date === 'string' &&
    isValidDate(data.end_date) &&
    data.start_date > data.end_date
  ) {
    warnings.push(
      makeIssue(
        'DATE_ORDER',
        'warning',
        'end_date is before start_date',
        'end_date',
        data.end_date,
      ),
    )
  }

  // destinations
  if (!Array.isArray(data.destinations)) {
    errors.push(
      makeIssue(
        'INVALID_TYPE',
        'error',
        'destinations must be an array',
        'destinations',
        data.destinations,
      ),
    )
  } else {
    ;(data.destinations as unknown[]).forEach((dest, i) => {
      const d = dest as Record<string, unknown>
      if (typeof d?.name !== 'string') {
        errors.push(
          makeIssue(
            'MISSING_FIELD',
            'error',
            'Destination name is required',
            `destinations[${i}].name`,
          ),
        )
      }
      if (typeof d?.lat !== 'number') {
        errors.push(
          makeIssue(
            'MISSING_FIELD',
            'error',
            'Destination lat is required',
            `destinations[${i}].lat`,
          ),
        )
      }
      if (typeof d?.lng !== 'number') {
        errors.push(
          makeIssue(
            'MISSING_FIELD',
            'error',
            'Destination lng is required',
            `destinations[${i}].lng`,
          ),
        )
      }
    })
  }

  // optional status
  if (data.status !== undefined && !isValidTripStatus(data.status as string)) {
    warnings.push(
      makeIssue(
        'INVALID_TYPE',
        'warning',
        `Unknown trip status "${data.status as string}"`,
        'status',
        data.status,
      ),
    )
  }

  // optional bookings
  if (data.bookings !== undefined) {
    if (!Array.isArray(data.bookings)) {
      errors.push(
        makeIssue(
          'INVALID_TYPE',
          'error',
          'bookings must be an array',
          'bookings',
          data.bookings,
        ),
      )
    } else {
      ;(data.bookings as unknown[]).forEach((booking, index) => {
        const b = booking as Record<string, unknown>
        if (typeof b !== 'object' || b === null || Array.isArray(b)) {
          errors.push(
            makeIssue(
              'INVALID_TYPE',
              'error',
              'Booking entry must be an object',
              `bookings[${index}]`,
              booking,
            ),
          )
          return
        }

        if (typeof b.id !== 'string' || b.id.length === 0) {
          errors.push(
            makeIssue(
              'MISSING_FIELD',
              'error',
              'Booking id is required',
              `bookings[${index}].id`,
            ),
          )
        }
        if (typeof b.type !== 'string' || b.type.length === 0) {
          errors.push(
            makeIssue(
              'MISSING_FIELD',
              'error',
              'Booking type is required',
              `bookings[${index}].type`,
            ),
          )
        }
        if (typeof b.name !== 'string' || b.name.length === 0) {
          errors.push(
            makeIssue(
              'MISSING_FIELD',
              'error',
              'Booking name is required',
              `bookings[${index}].name`,
            ),
          )
        }
        if (b.item_ids !== undefined) {
          if (
            !Array.isArray(b.item_ids) ||
            !b.item_ids.every((id) => typeof id === 'string')
          ) {
            errors.push(
              makeIssue(
                'INVALID_TYPE',
                'error',
                'booking.item_ids must be an array of strings',
                `bookings[${index}].item_ids`,
                b.item_ids,
              ),
            )
          }
        }
        if (b.attachments !== undefined && !Array.isArray(b.attachments)) {
          errors.push(
            makeIssue(
              'INVALID_TYPE',
              'error',
              'booking.attachments must be an array',
              `bookings[${index}].attachments`,
              b.attachments,
            ),
          )
        }
      })
    }
  }

  return { errors, warnings }
}

export function validateDayFields(
  data: Record<string, unknown>,
): ValidationResult {
  const errors: ValidationIssue[] = []
  const warnings: ValidationIssue[] = []

  // type
  if (data.type !== 'day') {
    errors.push(
      makeIssue(
        'INVALID_TYPE',
        'error',
        'type must be "day"',
        'type',
        data.type,
      ),
    )
  }

  // format_version
  if (!data.format_version) {
    errors.push(
      makeIssue(
        'MISSING_VERSION',
        'error',
        'format_version is required',
        'format_version',
      ),
    )
  } else if (data.format_version !== FORMAT_VERSION) {
    const fv = data.format_version as string
    warnings.push(
      makeIssue(
        'UNKNOWN_VERSION',
        'warning',
        `Unknown format_version "${fv}", parsing with best effort`,
        'format_version',
        data.format_version,
      ),
    )
  }

  // required fields
  if (typeof data.trip !== 'string' || data.trip.length === 0) {
    errors.push(
      makeIssue('MISSING_FIELD', 'error', 'trip slug is required', 'trip'),
    )
  }

  if (typeof data.date !== 'string') {
    errors.push(makeIssue('MISSING_DATE', 'error', 'date is required', 'date'))
  } else if (!isValidDate(data.date)) {
    errors.push(
      makeIssue(
        'INVALID_DATE',
        'error',
        'date must be a valid YYYY-MM-DD date',
        'date',
        data.date,
      ),
    )
  }

  if (typeof data.day_number !== 'number') {
    errors.push(
      makeIssue(
        'MISSING_FIELD',
        'error',
        'day_number is required',
        'day_number',
      ),
    )
  } else if (!Number.isInteger(data.day_number) || data.day_number < 1) {
    errors.push(
      makeIssue(
        'INVALID_TYPE',
        'error',
        'day_number must be a positive integer',
        'day_number',
        data.day_number,
      ),
    )
  }

  // items
  if (!Array.isArray(data.items)) {
    errors.push(
      makeIssue(
        'INVALID_TYPE',
        'error',
        'items must be an array',
        'items',
        data.items,
      ),
    )
  } else {
    const seenIds = new Set<string>()
    ;(data.items as unknown[]).forEach((item, i) => {
      const it = item as Record<string, unknown>
      if (typeof it?.id !== 'string') {
        errors.push(
          makeIssue(
            'MISSING_FIELD',
            'error',
            'Item id is required',
            `items[${i}].id`,
          ),
        )
      } else {
        if (seenIds.has(it.id)) {
          warnings.push(
            makeIssue(
              'DUPLICATE_ID',
              'warning',
              `Duplicate item ID "${it.id}"`,
              `items[${i}].id`,
              it.id,
            ),
          )
        }
        seenIds.add(it.id)
      }

      if (typeof it?.type !== 'string') {
        errors.push(
          makeIssue(
            'MISSING_ITEM_TYPE',
            'error',
            'Item type is required',
            `items[${i}].type`,
          ),
        )
      } else if (!isValidItemType(it.type)) {
        errors.push(
          makeIssue(
            'INVALID_ITEM_TYPE',
            'error',
            `Invalid item type "${it.type}"`,
            `items[${i}].type`,
            it.type,
          ),
        )
      }

      if (typeof it?.name !== 'string') {
        errors.push(
          makeIssue(
            'MISSING_NAME',
            'error',
            'Item name is required',
            `items[${i}].name`,
          ),
        )
      }

      // cost sub-object validation (required-if-present)
      if (it?.cost !== undefined) {
        const cost = it.cost as Record<string, unknown>
        if (typeof cost.amount !== 'number') {
          errors.push(
            makeIssue(
              'INVALID_COST_AMOUNT',
              'error',
              'cost.amount is required and must be a number',
              `items[${i}].cost.amount`,
            ),
          )
        } else if (!Number.isInteger(cost.amount)) {
          warnings.push(
            makeIssue(
              'NON_INTEGER_COST',
              'warning',
              'cost.amount should be an integer (minor units)',
              `items[${i}].cost.amount`,
              cost.amount,
            ),
          )
        }
        if (typeof cost.currency !== 'string' || cost.currency.length === 0) {
          errors.push(
            makeIssue(
              'MISSING_COST_CURRENCY',
              'error',
              'cost.currency is required',
              `items[${i}].cost.currency`,
            ),
          )
        } else if (!COMMON_CURRENCIES.has(cost.currency)) {
          warnings.push(
            makeIssue(
              'UNKNOWN_CURRENCY',
              'warning',
              `Unknown currency "${cost.currency}" — not a recognized ISO 4217 code`,
              `items[${i}].cost.currency`,
              cost.currency,
            ),
          )
        }
      }

      // location sub-object validation (name required-if-present)
      if (it?.location !== undefined) {
        const loc = it.location as Record<string, unknown>
        if (typeof loc.name !== 'string' || loc.name.length === 0) {
          errors.push(
            makeIssue(
              'MISSING_FIELD',
              'error',
              'location.name is required when location is present',
              `items[${i}].location.name`,
            ),
          )
        }
      }

      // warnings for optional fields
      if (
        it?.time_start !== undefined &&
        !isValidTime(it.time_start as string)
      ) {
        warnings.push(
          makeIssue(
            'TIME_DURATION',
            'warning',
            `Invalid time format "${it.time_start as string}"`,
            `items[${i}].time_start`,
            it.time_start,
          ),
        )
      }
      if (it?.time_end !== undefined && !isValidTime(it.time_end as string)) {
        warnings.push(
          makeIssue(
            'TIME_DURATION',
            'warning',
            `Invalid time format "${it.time_end as string}"`,
            `items[${i}].time_end`,
            it.time_end,
          ),
        )
      }
    })
  }

  return { errors, warnings }
}
