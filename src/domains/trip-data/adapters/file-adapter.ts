import { PlainError } from '../services/plain-error'

export function adaptFiles(
  files: ReadonlyArray<{ readonly name: string; readonly content: string }>,
): Map<string, string> {
  const result = new Map<string, string>()
  for (const file of files) {
    const key = normalizeTrkipExtension(file.name)
    if (result.has(key)) {
      throw new PlainError(
        `Two files have the name "${key}". Keep one of them.`,
      )
    }
    result.set(key, file.content)
  }
  return result
}

function normalizeTrkipExtension(filename: string): string {
  if (filename.endsWith('.trkip.md')) {
    return filename.slice(0, -3) // strip ".md"
  }
  return filename
}
