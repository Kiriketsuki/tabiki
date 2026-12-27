/** Tells the other windows of the app that the share of a trip changed. */
export interface OtherWindows {
  tell(tripId: string): void
  /** Returns a function that ends the listening. */
  listen(listener: (tripId: string) => void): () => void
}

const CHANNEL = 'tabiki-shares'

export function otherWindows(): OtherWindows {
  // Without it, a window reads again when the person comes back to it.
  if (!globalThis.BroadcastChannel) {
    return { tell: () => {}, listen: () => () => {} }
  }
  const channel = new BroadcastChannel(CHANNEL)
  return {
    tell: (tripId) => channel.postMessage(tripId),
    listen(listener) {
      const hear = ({ data }: MessageEvent<unknown>) => {
        if (typeof data === 'string') listener(data)
      }
      channel.addEventListener('message', hear)
      return () => channel.removeEventListener('message', hear)
    },
  }
}
