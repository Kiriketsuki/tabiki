interface SignedStop {
  readonly type: string
  readonly category?: string
}

/** The name of the sign of a stop. A flight is a kind of transport with its own sign. */
export function stopSign({ type, category }: SignedStop): string {
  return category === 'flight' ? 'flight' : type
}
