import { readonly, shallowRef } from 'vue'

// The phone can lose a page or keep its address in the list of open apps.
// Only the page that received the link knows its secret. A saved trip keeps
// its own copy in the database, just as on the web.
// A second tap can bring the same link back after an error.
const link = shallowRef<{ readonly secret: string } | null>(null)
export const incomingLink = readonly(link)

export function keepLink(secret: string): void {
  link.value = { secret }
}

export function forgetLink(): void {
  link.value = null
}
