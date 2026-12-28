/**
 * Opens the way to a server before the first question. A new contact takes three round
 * trips, and that is about a second on a slow signal. It sends no request, so the server
 * learns nothing about the link.
 */
export function openContact(address: string): void {
  if (document.querySelector(`link[rel="preconnect"][href="${address}"]`))
    return
  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.href = address
  link.crossOrigin = 'anonymous'
  document.head.append(link)
}
