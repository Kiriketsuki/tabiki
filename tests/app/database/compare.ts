// The rules also run inside a page of the phone, so they cannot use `node:assert`.
export function same(actual: unknown, wanted: unknown): void {
  const [found, right] = [actual, wanted].map((value) => JSON.stringify(value))
  if (found !== right) throw new Error(`Found ${found}, not ${right}.`)
}

export const errorOf = (save: Promise<unknown>): Promise<unknown> =>
  save.then(
    () => undefined,
    (error: unknown) => error,
  )

export async function refuses(
  save: Promise<unknown>,
  text: RegExp,
): Promise<void> {
  const error = await errorOf(save)
  if (error === undefined) throw new Error('Nothing refused this.')
  const message = error instanceof Error ? error.message : 'no error'
  if (!text.test(message)) throw new Error(`Wrong error: ${message}`)
}
