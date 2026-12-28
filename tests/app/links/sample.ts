import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { serializeFolder } from '@/lib/trkip-format'
import { buildSharedCopy } from '@/domains/sharing/services/shared-copy'
import {
  createLinkSecret,
  deriveShareKeys,
  lockShare,
} from '@/domains/sharing/services/share-lock'
import { sampleDevice } from '@test/helpers/backup-device'
import { ShareServer } from '@test/helpers/share-server'
import { bundlePage } from '../database/bundle'

/** Only the two locked answers go into the page. The secret must come through the phone. */
export async function sampleLinks() {
  const { db, sql } = await sampleDevice()
  const trip = await new TripRepository(db).findWithEverything(
    'portugal-sample',
  )
  sql.close()
  if (!trip) throw new Error('No sample trip.')
  const live = createLinkSecret()
  const stopped = createLinkSecret()
  const keys = await deriveShareKeys(live)
  const old = await deriveShareKeys(stopped)
  const copy = buildSharedCopy(trip, {
    bookingCodes: false,
    costs: false,
    notes: false,
  })
  const body = await lockShare(serializeFolder(copy), keys, 1)
  const server = new ShareServer()
  server.accept(keys.shareId, { state: 'live', version: 1, body })
  server.accept(old.shareId, { state: 'stopped', version: 1 })
  const replies = Object.fromEntries(
    Array.from(server.shares, ([id, share]) => [
      id,
      {
        fields: {
          state: { stringValue: share.state },
          v: { integerValue: String(share.version) },
          ...(share.state === 'live' && {
            body: { bytesValue: Buffer.from(share.body).toString('base64') },
          }),
        },
      },
    ]),
  )
  const page =
    'window.linkReplies = ' +
    JSON.stringify(replies) +
    ';\n' +
    (await bundlePage('tests/app/links/page.ts'))
  return { live, stopped, page }
}
