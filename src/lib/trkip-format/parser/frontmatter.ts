// src/lib/trkip-format/parser/frontmatter.ts
import { parse as parseYaml } from 'yaml'

export interface FrontmatterResult {
  data: Record<string, unknown> | null
  body: string
  error?: string
}

export function parseFrontmatter(raw: string): FrontmatterResult {
  const trimmed = raw.trimStart()

  if (!trimmed.startsWith('---')) {
    return {
      data: null,
      body: '',
      error: 'Missing opening frontmatter delimiter (---)',
    }
  }

  const closingIndex = trimmed.indexOf('\n---', 3)
  if (closingIndex === -1) {
    return {
      data: null,
      body: '',
      error: 'Missing closing frontmatter delimiter (---)',
    }
  }

  const yamlContent = trimmed.slice(4, closingIndex)
  // Skip \n---\n and trim the leading newline separator (not content)
  const rawBody = trimmed.slice(closingIndex + 5)
  const body = rawBody.startsWith('\n') ? rawBody.slice(1) : rawBody

  let data: Record<string, unknown>
  try {
    data =
      (parseYaml(yamlContent, { maxAliasCount: 100 }) as Record<
        string,
        unknown
      >) ?? {}
  } catch (e) {
    return {
      data: null,
      body: '',
      error: `YAML parse error: ${(e as Error).message}`,
    }
  }

  return { data, body }
}
