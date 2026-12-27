/**
 * Browsers refuse `fetch` as a method of another object ("Illegal invocation").
 * A client that stores its fetch function must store this one.
 */
export const browserFetch: typeof fetch = (input, init) => fetch(input, init)
