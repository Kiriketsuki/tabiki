import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import type { Router } from 'vue-router'
import { incomingLink, keepLink } from '@/shared/incoming-link'
import { openParts } from '@/shared/top-part'

interface IncomingLinks {
  addListener(
    event: 'link',
    listener: (link: { readonly url: string }) => void,
  ): Promise<PluginListenerHandle>
}

const links = registerPlugin<IncomingLinks>('IncomingLinks')
// A chat can add a query after the path. Discard it with the address.
// Only the fragment goes to the reader. Never follow the address.
const SHARE_PAGE =
  /^https:\/\/(?:tabiki\.app|tabiki\.tetsuhiro\.dev)\/s\/?(?:\?[^\s#]*)?$/

/** Both shells keep the first link until this listener is ready. */
export async function receiveLinks(router: Router): Promise<void> {
  let navigating = false
  await links.addListener('link', ({ url }) => {
    const mark = url.indexOf('#')
    if (!SHARE_PAGE.test(mark < 0 ? url : url.slice(0, mark))) return
    const secret = mark < 0 ? '' : url.slice(mark + 1)
    const alreadyWaiting = incomingLink.value !== null
    keepLink(secret)
    if (navigating || router.currentRoute.value.name === 'open-link') return
    // A window has no route guard. The person can finish the form first.
    if (openParts().length) {
      if (!alreadyWaiting) {
        alert(
          'A shared trip waits. Close the open window, then tap "Open shared trip".',
        )
      }
      return
    }
    // The guard of a form on a page can say no. WaitingLink keeps the choice.
    navigating = true
    void router
      .push({ name: 'open-link' })
      .catch(() => {
        console.error('Tabiki could not show the cover of a shared trip.')
      })
      .finally(() => {
        navigating = false
      })
  })
}
