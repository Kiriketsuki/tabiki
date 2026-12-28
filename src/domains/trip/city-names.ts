/** A trip file can give one city or a list with other values among the names. */
export function cityNames(value: unknown): string[] {
  if (typeof value === 'string') return [value]
  return Array.isArray(value)
    ? value.filter((city): city is string => typeof city === 'string')
    : []
}
