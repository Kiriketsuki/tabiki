import type { Day } from '../../types/day'
import type { ValidationIssue } from '../../types/common'
import type { ValidationRule } from '../types'
import { FORMAT_VERSION } from '../../constants'
import { isValidDate, makeIssue } from '../utils'
import { createItemRules } from './item-rules'

export const dayRules: readonly ValidationRule<Day>[] = [
  {
    code: 'MISSING_TYPE',
    severity: 'error',
    check: (day) => {
      if (!day.type) {
        return makeIssue('MISSING_TYPE', 'error', 'type is required', 'type')
      }
      return null
    },
  },
  {
    code: 'INVALID_TYPE',
    severity: 'error',
    check: (day) => {
      if (day.type && day.type !== 'day') {
        return makeIssue(
          'INVALID_TYPE',
          'error',
          'type must be "day"',
          'type',
          day.type,
        )
      }
      return null
    },
  },
  {
    code: 'MISSING_VERSION',
    severity: 'error',
    check: (day) => {
      if (!day.format_version) {
        return makeIssue(
          'MISSING_VERSION',
          'error',
          'format_version is required',
          'format_version',
        )
      }
      if (day.format_version !== FORMAT_VERSION) {
        return makeIssue(
          'UNKNOWN_VERSION',
          'warning',
          `Unknown format_version "${day.format_version}", expected "${FORMAT_VERSION}"`,
          'format_version',
          day.format_version,
        )
      }
      return null
    },
  },
  {
    code: 'MISSING_DATE',
    severity: 'error',
    check: (day) => {
      if (!day.date) {
        return makeIssue('MISSING_DATE', 'error', 'date is required', 'date')
      }
      return null
    },
  },
  {
    code: 'INVALID_DATE',
    severity: 'error',
    check: (day) => {
      if (day.date && !isValidDate(day.date)) {
        return makeIssue(
          'INVALID_DATE',
          'error',
          'date must be a valid YYYY-MM-DD date',
          'date',
          day.date,
        )
      }
      return null
    },
  },
  {
    code: 'DUPLICATE_ID',
    severity: 'warning',
    check: (day) => {
      const seen = new Set<string>()
      const issues: ValidationIssue[] = []
      day.items.forEach((item, i) => {
        if (seen.has(item.id)) {
          issues.push(
            makeIssue(
              'DUPLICATE_ID',
              'warning',
              `Duplicate item ID "${item.id}"`,
              `items[${i}].id`,
              item.id,
            ),
          )
        }
        seen.add(item.id)
      })
      return issues.length > 0 ? issues : null
    },
  },
  {
    code: 'ITEM_RULES',
    severity: 'error',
    check: (day) => {
      const issues: ValidationIssue[] = []
      day.items.forEach((item, i) => {
        const rules = createItemRules(i)
        for (const rule of rules) {
          const result = rule.check(item)
          if (result !== null) {
            if (Array.isArray(result)) {
              issues.push(...result)
            } else {
              issues.push(result as ValidationIssue)
            }
          }
        }
      })
      return issues.length > 0 ? issues : null
    },
  },
]
