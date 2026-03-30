// src/lib/trkip-format/obsidian/compliance.ts
import { parse as parseYaml, stringify as stringifyYaml, Scalar } from 'yaml'

export interface ComplianceWarning {
  readonly file: string
  readonly field: string
  readonly rule:
    | 'valid-yaml'
    | 'quoted-special-chars'
    | 'date-as-string'
    | 'empty-array'
    | 'safe-filename'
    | 'no-raw-html'
  readonly original: string
  readonly sanitized: string
}

export interface ComplianceResult {
  readonly files: ReadonlyMap<string, string>
  readonly warnings: readonly ComplianceWarning[]
}

// Characters that must be quoted in Obsidian YAML frontmatter
const SPECIAL_CHARS_RE = /[:#\[\]{}]/

// Bare YAML date pattern (YYYY-MM-DD)
const BARE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// Unsafe filename characters (Windows/macOS invalid)
const UNSAFE_FILENAME_CHARS_RE = /[<>:"/\\|?*]/g

// Dangerous HTML tags to strip from markdown body
const DANGEROUS_HTML_RE = /<(script|style|iframe)(\s[^>]*)?>[\s\S]*?<\/\1>/gi
const DANGEROUS_HTML_UNCLOSED_RE =
  /<(script|style|iframe)(\s[^>]*)?\/?>(?![\s\S]*<\/\1>)/gi

function splitFrontmatter(
  content: string,
): { yaml: string; body: string } | null {
  const trimmed = content.trimStart()
  if (!trimmed.startsWith('---')) return null

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) return null

  const yaml = trimmed.slice(4, closingIndex)
  const rawBody = trimmed.slice(closingIndex + 4)
  const body = rawBody.startsWith('\n') ? rawBody.slice(1) : rawBody
  return { yaml, body }
}

function hasSpecialChars(value: string): boolean {
  return SPECIAL_CHARS_RE.test(value)
}

function scanForSpecialCharIssues(
  data: Record<string, unknown>,
  filename: string,
  warnings: ComplianceWarning[],
): boolean {
  let found = false
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      if (hasSpecialChars(value)) {
        warnings.push({
          file: filename,
          field: key,
          rule: 'quoted-special-chars',
          original: value,
          sanitized: stringifyYaml(value, { lineWidth: 0 }).trimEnd(),
        })
        found = true
      }
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && hasSpecialChars(item)) {
          warnings.push({
            file: filename,
            field: key,
            rule: 'quoted-special-chars',
            original: item,
            sanitized: stringifyYaml(item, { lineWidth: 0 }).trimEnd(),
          })
          found = true
        }
      }
    }
  }
  return found
}

function scanForDateIssues(
  data: Record<string, unknown>,
  filename: string,
  warnings: ComplianceWarning[],
): boolean {
  let found = false
  for (const [key, value] of Object.entries(data)) {
    // yaml v2 CORE schema returns dates as strings; check both Date and string forms
    if (value instanceof Date) {
      const iso = value.toISOString().slice(0, 10)
      warnings.push({
        file: filename,
        field: key,
        rule: 'date-as-string',
        original: iso,
        sanitized: stringifyYaml(iso, { lineWidth: 0 }).trimEnd(),
      })
      found = true
    } else if (typeof value === 'string' && BARE_DATE_RE.test(value)) {
      warnings.push({
        file: filename,
        field: key,
        rule: 'date-as-string',
        original: value,
        sanitized: `'${value}'`,
      })
      found = true
    }
  }
  return found
}

// Fields known to be array-typed in the trkip format
const ARRAY_FIELDS = new Set([
  'tags',
  'destinations',
  'items',
  'costs',
  'locations',
])

function scanForEmptyArrayIssues(
  data: Record<string, unknown>,
  filename: string,
  warnings: ComplianceWarning[],
): boolean {
  let found = false
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      if (ARRAY_FIELDS.has(key)) {
        warnings.push({
          file: filename,
          field: key,
          rule: 'empty-array',
          original: String(value),
          sanitized: '[]',
        })
      } else {
        warnings.push({
          file: filename,
          field: key,
          rule: 'empty-array',
          original: String(value),
          sanitized: '<omitted>',
        })
      }
      found = true
    }
  }
  return found
}

function applyFrontmatterFixes(
  data: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      if (ARRAY_FIELDS.has(key)) {
        result[key] = []
      }
      // Non-array null fields are omitted entirely — no coercion to []
    } else if (value instanceof Date) {
      const iso = value.toISOString().slice(0, 10)
      const scalar = new Scalar(iso)
      scalar.type = Scalar.QUOTE_SINGLE
      result[key] = scalar
    } else if (typeof value === 'string' && BARE_DATE_RE.test(value)) {
      const scalar = new Scalar(value)
      scalar.type = Scalar.QUOTE_SINGLE
      result[key] = scalar
    } else {
      result[key] = value
    }
  }
  return result
}

function applyNoRawHtml(
  body: string,
  filename: string,
  warnings: ComplianceWarning[],
): string {
  let sanitized = body
  let found = false

  // Strip dangerous block tags with their contents
  sanitized = sanitized.replace(DANGEROUS_HTML_RE, (_match) => {
    found = true
    return ''
  })

  // Strip unclosed/self-closing dangerous tags
  sanitized = sanitized.replace(DANGEROUS_HTML_UNCLOSED_RE, (_match) => {
    found = true
    return ''
  })

  if (found) {
    warnings.push({
      file: filename,
      field: 'body',
      rule: 'no-raw-html',
      original: body,
      sanitized,
    })
  }

  return sanitized
}

function sanitizeFilename(
  filename: string,
  warnings: ComplianceWarning[],
): string {
  const sanitized = filename.replace(UNSAFE_FILENAME_CHARS_RE, '-')
  if (sanitized !== filename) {
    warnings.push({
      file: filename,
      field: 'filename',
      rule: 'safe-filename',
      original: filename,
      sanitized,
    })
  }
  return sanitized
}

function processFile(
  filename: string,
  content: string,
  warnings: ComplianceWarning[],
): { sanitizedFilename: string; sanitizedContent: string } {
  const sanitizedFilename = sanitizeFilename(filename, warnings)

  const parts = splitFrontmatter(content)
  if (parts === null) {
    // No frontmatter — only apply body rules
    const sanitizedBody = applyNoRawHtml(content, sanitizedFilename, warnings)
    return { sanitizedFilename, sanitizedContent: sanitizedBody }
  }

  const { yaml: yamlStr, body } = parts

  // Rule 1: valid-yaml — try to parse
  let data: Record<string, unknown>
  try {
    data =
      (parseYaml(yamlStr, { maxAliasCount: 100 }) as Record<string, unknown>) ??
      {}
  } catch {
    warnings.push({
      file: sanitizedFilename,
      field: 'frontmatter',
      rule: 'valid-yaml',
      original: yamlStr,
      sanitized: yamlStr,
    })
    // Cannot fix — pass through unchanged, still apply body rules
    const sanitizedBody = applyNoRawHtml(body, sanitizedFilename, warnings)
    const reconstructed = `---\n${yamlStr}\n---\n${sanitizedBody}`
    return { sanitizedFilename, sanitizedContent: reconstructed }
  }

  // Rules 2, 3, 4: scan and collect warnings into pending array
  const pendingWarnings: ComplianceWarning[] = []
  scanForSpecialCharIssues(data, sanitizedFilename, pendingWarnings)
  scanForDateIssues(data, sanitizedFilename, pendingWarnings)
  scanForEmptyArrayIssues(data, sanitizedFilename, pendingWarnings)

  // Apply fixes to data
  const fixedData = applyFrontmatterFixes(data)

  // Re-serialize with lineWidth: 0 to disable line-wrapping; yaml serializer quotes special-char values automatically
  let serializedYaml: string
  try {
    serializedYaml = stringifyYaml(fixedData, { lineWidth: 0 })
    warnings.push(...pendingWarnings) // flush only on success
  } catch {
    serializedYaml = yamlStr
    warnings.push({
      file: sanitizedFilename,
      field: 'frontmatter',
      rule: 'valid-yaml',
      original: yamlStr,
      sanitized: yamlStr,
    })
  }

  // Rule 6: no-raw-html on body
  const sanitizedBody = applyNoRawHtml(body, sanitizedFilename, warnings)

  const sanitizedContent = `---\n${serializedYaml}---\n${sanitizedBody}`
  return { sanitizedFilename, sanitizedContent }
}

export function sanitizeForObsidian(
  files: ReadonlyMap<string, string>,
): ComplianceResult {
  const warnings: ComplianceWarning[] = []
  const resultFiles = new Map<string, string>()

  for (const [filename, content] of files) {
    try {
      const { sanitizedFilename, sanitizedContent } = processFile(
        filename,
        content,
        warnings,
      )
      resultFiles.set(sanitizedFilename, sanitizedContent)
    } catch {
      // Never throw — if processing fails entirely, pass through unchanged
      resultFiles.set(filename, content)
    }
  }

  return {
    files: resultFiles as ReadonlyMap<string, string>,
    warnings,
  }
}
