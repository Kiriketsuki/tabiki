/**
 * True for a path that holds trip content.
 *
 * macOS adds a `__MACOSX` folder to its zip files, and `._` files on other
 * disks. Those entries keep the `.trkip` ending but hold no text.
 */
export function isTripEntry(path: string): boolean {
  const parts = path.split('/')
  const name = parts[parts.length - 1]
  if (parts.includes('__MACOSX') || name.startsWith('._')) return false
  return name.endsWith('.trkip') || name.endsWith('.trkip.md')
}
