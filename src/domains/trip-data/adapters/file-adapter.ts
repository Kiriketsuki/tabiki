export function adaptFiles(
  files: ReadonlyArray<{ readonly name: string; readonly content: string }>,
): Map<string, string> {
  const result = new Map<string, string>()
  for (const file of files) {
    const key = normalizeTrkipExtension(file.name)
    if (result.has(key)) {
      throw new Error(
        `Duplicate file after extension normalization: "${key}" (both .trkip and .trkip.md variants exist)`,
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
