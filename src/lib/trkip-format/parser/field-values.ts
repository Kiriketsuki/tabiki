import type { ValidationIssue } from '../types/common'
import type { FrontmatterResult } from './frontmatter'
import { textValues } from './text-values'

// Object spread carries this list through the mappers. A trip file cannot
// set a symbol, and neither JSON nor the database writes it back.
const rejected = Symbol('fields the file reader skipped')
type Row = Record<string, unknown> & { [rejected]?: string[] }

export function skippedFields(row: object): readonly string[] {
  return (row as Row)[rejected] ?? []
}

type Read = (value: unknown) => string | number | boolean | undefined
type Field = 'text' | Read | Fields | [Fields]
interface Fields {
  [name: string]: Field
}

const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function number(value: unknown) {
  if (typeof value === 'string' && value.trim()) value = Number(value)
  if (typeof value === 'number' && Number.isFinite(value)) return value
}

// Keep the existing errors for a word in place of a coordinate or a price.
function checkedNumber(value: unknown) {
  return number(value) ?? (typeof value === 'string' ? value : undefined)
}

function booked(value: unknown) {
  if (value === true || value === 1 || value === 'true') return true
  if (value === false || value === 0 || value === 'false') return false
}

const words = (names: string): Fields =>
  Object.fromEntries(names.split(' ').map((name) => [name, 'text'] as const))

const choice =
  (...options: string[]) =>
  (value: unknown) => {
    if (typeof value === 'string' && options.includes(value)) return value
  }

// Only fields with a single value belong here. The validators check the IDs
// and required dates. Cities, booking details and other JSON stay intact.
const place: Fields = {
  ...words('name address place_id'),
  lat: number,
  lng: number,
}
const price: Fields = { amount: checkedNumber, currency: 'text' }
const pathOf: Read = (value) => (typeof value === 'string' ? value : undefined)
const attachment: Fields = {
  ...words('filename mime_type created_at'),
  id: (value) => (Number.isFinite(value) ? String(value) : pathOf(value)),
  file_path: pathOf,
  thumbnail_path: pathOf,
  kind: choice('document', 'photo'),
  size_bytes: number,
}
const trip: Fields = {
  ...words('format_version name home_currency status'),
  destinations: [
    { ...words('name country'), lat: checkedNumber, lng: checkedNumber },
  ],
  bookings: [
    {
      ...words(
        'name confirmation_code provider date_start date_end cost_currency',
      ),
      ...words('created_at updated_at'),
      status: choice('pending', 'confirmed', 'cancelled'),
      cost_amount: number,
      attachments: [attachment],
    },
  ],
  budget: {
    home_currency: 'text',
    total_amount: number,
    categories: [{ allocated_amount: number }],
  },
  map: {
    pins: [
      {
        location: place,
        sort_order: number,
        ...words('created_at updated_at'),
      },
    ],
  },
}
const day: Fields = {
  ...words('format_version title'),
  items: [
    {
      ...words('name time_start time_end category'),
      duration: number,
      booked,
      location: place,
      cost: price,
    },
  ],
}

// A file can get its path from a previous import.
const fileFields = ['id', 'kind', 'filename', 'mime_type', 'size_bytes']

/** Read once, while the file still tells us the line of each value. */
export function readFieldValues(
  file: FrontmatterResult,
  filename: string,
  warnings: ValidationIssue[],
): FrontmatterResult {
  const data = file.data
  if (!data || (data.type !== 'trip' && data.type !== 'day')) return file

  function skip(path: string, part = false) {
    warnings.push({
      code: part ? 'UNREADABLE_PART' : 'UNREADABLE_FIELD',
      severity: 'warning',
      file: filename,
      field: `${filename}:${path}`,
      line: file.lineOf?.(path),
      message: `Cannot read ${path}`,
    })
  }

  function readValue(raw: unknown, rule: Field, path: string): unknown {
    if (raw == null) return rule === price || rule === place ? undefined : raw
    if (Array.isArray(rule)) {
      if (!Array.isArray(raw)) return raw
      return (raw as unknown[])
        .map((row, i) => {
          // The existing structural checks report a missing booking or stop.
          if (!isRow(row) && rule[0] !== attachment) return row
          return readRow(row, rule[0], `${path}[${i}]`)
        })
        .filter((row) => row !== undefined)
    }
    if (typeof rule === 'object') return readRow(raw, rule, path)
    if (rule === 'text') {
      const { text, skipped } = textValues(raw, ', ')
      if (text === undefined) skip(path)
      else for (const line of skipped) skip(`${path}[${line - 1}]`, true)
      return text
    }
    const value = rule(Array.isArray(raw) && raw.length === 1 ? raw[0] : raw)
    if (value === undefined) skip(path)
    return value
  }

  function readRow(
    source: unknown,
    fields: Fields,
    path: string,
  ): Row | undefined {
    if (!isRow(source)) {
      skip(path)
      return undefined
    }
    const result = { ...source }
    const prefix = path ? path + '.' : ''
    let complete = true
    for (const [name, rule] of Object.entries(fields)) {
      if (!Object.hasOwn(source, name)) continue
      const value = readValue(source[name], rule, prefix + name)
      if (value === undefined) {
        delete result[name]
        if (source[name] != null) {
          const names = (result[rejected] ??= [])
          names.push(name)
        }
        if (fields === price || name === 'file_path') complete = false
      } else result[name] = value
    }
    // Keep a price or an attached file only if we could read its parts.
    if (!complete) return undefined
    if (fields === attachment) {
      const missing = fileFields.find((key) => result[key] == null)
      if (missing) {
        if (source[missing] == null) skip(prefix + missing)
        return undefined
      }
    }
    return result
  }

  const fields = data.type === 'trip' ? trip : day
  return { ...file, data: readRow(data, fields, '') ?? null }
}
