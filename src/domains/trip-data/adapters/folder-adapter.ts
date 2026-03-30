export function adaptFolder(
  files: ReadonlyMap<string, string>,
): Map<string, string> {
  const result = new Map<string, string>()
  for (const [key, value] of files) {
    const normalizedKey = normalizeTrkipExtension(key)
    if (result.has(normalizedKey)) {
      throw new Error(
        `Duplicate file after extension normalization: "${normalizedKey}" (both .trkip and .trkip.md variants exist)`,
      )
    }
    result.set(normalizedKey, value)
  }
  return result
}

function normalizeTrkipExtension(filename: string): string {
  if (filename.endsWith('.trkip.md')) {
    return filename.slice(0, -3) // strip ".md"
  }
  return filename
}
