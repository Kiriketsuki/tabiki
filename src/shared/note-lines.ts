/** A trip file can give a single note or a list of lines. */
export function noteLines(value: unknown) {
  const skipped: number[] = []
  if (value == null) return { text: undefined, skipped }
  const parts: unknown[] = Array.isArray(value) ? value : [value]
  const lines: string[] = []
  for (const [index, line] of parts.entries()) {
    if (
      typeof line === 'string' ||
      typeof line === 'number' ||
      typeof line === 'boolean'
    ) {
      lines.push(String(line))
    } else {
      skipped.push(index + 1)
    }
  }
  // An unreadable note must not clear the saved note on an update.
  return { text: lines.length ? lines.join('\n') : undefined, skipped }
}
