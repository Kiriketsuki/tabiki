import type { Item } from '../../types/day'
import type { ValidationRule } from '../types'
import { COMMON_CATEGORIES } from '../../constants'
import { isValidItemType, isValidTime, makeIssue } from '../utils'

export function createItemRules(
  index: number,
): readonly ValidationRule<Item>[] {
  const prefix = `items[${index}]`

  return [
    {
      code: 'MISSING_NAME',
      severity: 'error',
      check: (item) => {
        if (!item.name || typeof item.name !== 'string') {
          return makeIssue(
            'MISSING_NAME',
            'error',
            'Item name is required',
            `${prefix}.name`,
          )
        }
        return null
      },
    },
    {
      code: 'MISSING_ITEM_TYPE',
      severity: 'error',
      check: (item) => {
        if (!item.type) {
          return makeIssue(
            'MISSING_ITEM_TYPE',
            'error',
            'Item type is required',
            `${prefix}.type`,
          )
        }
        return null
      },
    },
    {
      code: 'INVALID_ITEM_TYPE',
      severity: 'error',
      check: (item) => {
        if (item.type && !isValidItemType(item.type)) {
          return makeIssue(
            'INVALID_ITEM_TYPE',
            'error',
            `Invalid item type "${String(item.type)}"`,
            `${prefix}.type`,
            item.type,
          )
        }
        return null
      },
    },
    {
      code: 'MISSING_COORDS',
      severity: 'warning',
      check: (item) => {
        if (
          item.location &&
          (item.location.lat === undefined || item.location.lng === undefined)
        ) {
          return makeIssue(
            'MISSING_COORDS',
            'warning',
            'Location is missing coordinates (lat/lng)',
            `${prefix}.location`,
          )
        }
        return null
      },
    },
    {
      code: 'ZERO_COORDS',
      severity: 'warning',
      check: (item) => {
        if (
          item.location &&
          item.location.lat !== undefined &&
          item.location.lng !== undefined &&
          item.location.lat === 0 &&
          item.location.lng === 0
        ) {
          return makeIssue(
            'ZERO_COORDS',
            'warning',
            'Location coordinates are (0, 0) — likely incorrect',
            `${prefix}.location`,
            { lat: 0, lng: 0 },
          )
        }
        return null
      },
    },
    {
      code: 'MISSING_COST',
      severity: 'warning',
      check: (item) => {
        if (!item.cost) {
          return makeIssue(
            'MISSING_COST',
            'warning',
            'Item has no cost information',
            `${prefix}.cost`,
          )
        }
        return null
      },
    },
    {
      code: 'UNKNOWN_CATEGORY',
      severity: 'warning',
      check: (item) => {
        if (
          item.category &&
          !(COMMON_CATEGORIES as readonly string[]).includes(item.category)
        ) {
          return makeIssue(
            'UNKNOWN_CATEGORY',
            'warning',
            `Unknown category "${item.category}"`,
            `${prefix}.category`,
            item.category,
          )
        }
        return null
      },
    },
    {
      code: 'TIME_DURATION',
      severity: 'warning',
      check: (item) => {
        const issues = []
        if (item.time_start && !isValidTime(item.time_start)) {
          issues.push(
            makeIssue(
              'TIME_DURATION',
              'warning',
              `Invalid time format "${item.time_start}"`,
              `${prefix}.time_start`,
              item.time_start,
            ),
          )
        }
        if (item.time_end && !isValidTime(item.time_end)) {
          issues.push(
            makeIssue(
              'TIME_DURATION',
              'warning',
              `Invalid time format "${item.time_end}"`,
              `${prefix}.time_end`,
              item.time_end,
            ),
          )
        }
        return issues.length > 0 ? issues : null
      },
    },
  ]
}
