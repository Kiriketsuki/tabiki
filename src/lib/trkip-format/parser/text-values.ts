/** Keep the readable parts of a list and name the others, counting from one. */
export function textValues(value: unknown, separator: string) {
  const skipped: number[] = []
  if (value == null) return { text: undefined, skipped }
  const parts: unknown[] = Array.isArray(value) ? value : [value]
  const words: string[] = []
  for (const [index, part] of parts.entries()) {
    if (
      typeof part === 'string' ||
      typeof part === 'boolean' ||
      Number.isFinite(part)
    ) {
      words.push(String(part))
    } else {
      skipped.push(index + 1)
    }
  }
  return { text: words.length ? words.join(separator) : undefined, skipped }
}
