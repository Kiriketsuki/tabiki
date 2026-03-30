export function flattenForClipboard(
  files: ReadonlyMap<string, string>,
): string {
  if (files.size === 0) return ''

  const ordered: string[] = []

  if (files.has('README.md')) ordered.push('README.md')
  if (files.has('skill.md')) ordered.push('skill.md')

  const rest = [...files.keys()]
    .filter((k) => k !== 'README.md' && k !== 'skill.md')
    .sort()

  ordered.push(...rest)

  const parts = ordered
    .filter((k) => files.has(k))
    .map((key) => `======== FILE: ${key} ========\n\n${files.get(key)!}`)

  return parts.join('\n\n').trimEnd()
}
