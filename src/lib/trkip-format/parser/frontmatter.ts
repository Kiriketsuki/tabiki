// src/lib/trkip-format/parser/frontmatter.ts
import { isAlias, isNode, parseDocument, visit, type Document } from 'yaml'

export interface FrontmatterResult {
  data: Record<string, unknown> | null
  body: string
  error?: string
  /** Line of the error in the file, counted from 1. */
  errorLine?: number
  /** Line of a field such as `items[0].name`, or of its nearest parent. */
  lineOf?: (field: string) => number
}

// YAML reserves these characters, but the parser still reads the whole value.
// People start stop names with them, so they are not an error here.
const RESERVED_STARTS = new Set(['%', '@', '`'])

function failure(error: string, errorLine?: number): FrontmatterResult {
  return { data: null, body: '', error, errorLine }
}

function unresolvedAliasOffset(doc: Document): number | undefined {
  let offset: number | undefined
  visit(doc, {
    Alias(_key, node) {
      if (!isAlias(node) || node.resolve(doc)) return undefined
      offset = node.range?.[0]
      return visit.BREAK
    },
  })
  return offset
}

function nodeOffset(doc: Document, field: string): number {
  const path = field
    .split(/[.[\]]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part))

  for (let length = path.length; length > 0; length -= 1) {
    const node = doc.getIn(path.slice(0, length), true)
    if (isNode(node) && node.range) return node.range[0]
  }
  return 0
}

export function parseFrontmatter(raw: string): FrontmatterResult {
  const trimmed = raw.trimStart()

  if (!trimmed.startsWith('---')) {
    return failure('Missing opening frontmatter delimiter (---)', 1)
  }

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) {
    return failure('Missing closing frontmatter delimiter (---)', 1)
  }

  const yamlContent = trimmed.slice(4, closingIndex)
  // Skip \n---\n and trim the leading newline separator (not content)
  const rawBody = trimmed.slice(closingIndex + 5)
  const body = rawBody.startsWith('\n') ? rawBody.slice(1) : rawBody

  const yamlStart = raw.length - trimmed.length + 4
  const lineAt = (offset: number): number =>
    raw.slice(0, yamlStart + offset).split('\n').length

  const doc = parseDocument(yamlContent, { prettyErrors: false })
  const rejected = doc.errors.find(
    (e) =>
      e.code !== 'BAD_SCALAR_START' ||
      !RESERVED_STARTS.has(yamlContent[e.pos[0]]),
  )
  if (rejected) {
    return failure(
      `YAML parse error: ${rejected.message}`,
      lineAt(rejected.pos[0]),
    )
  }

  try {
    const data =
      (doc.toJS({ maxAliasCount: 100 }) as Record<string, unknown>) ?? {}
    return { data, body, lineOf: (field) => lineAt(nodeOffset(doc, field)) }
  } catch (e) {
    const offset = unresolvedAliasOffset(doc)
    return failure(
      `YAML parse error: ${(e as Error).message}`,
      offset === undefined ? undefined : lineAt(offset),
    )
  }
}
