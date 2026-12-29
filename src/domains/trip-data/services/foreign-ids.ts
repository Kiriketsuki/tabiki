import type {
  ISqliteAdapter,
  SqliteAdapterRow,
  SqliteReader,
} from '@/shared/db/SqliteAdapter'
import type { Day, Trip, TripFolder } from '@/lib/trkip-format'
import type { FileCopy } from '@/domains/trip-data/types/import-types'

// An ID can exist only once in the database. The file of a copied trip still
// holds the IDs of the old trip, so the import gives the copy IDs of its own.

/** Each kind of entry with an ID from the file, with the trip that it is in. */
const ID_QUERIES = {
  items: `SELECT items.id, days.trip_id FROM items
          JOIN days ON days.id = items.day_id`,
  bookings: `SELECT id, trip_id FROM bookings`,
  attachments: `SELECT booking_attachments.id, bookings.trip_id
                FROM booking_attachments
                JOIN bookings ON bookings.id = booking_attachments.booking_id`,
  pins: `SELECT id, trip_id FROM pins`,
} as const

type Kind = keyof typeof ID_QUERIES
type NewIds = Record<Kind, ReadonlyMap<string, string>>
type Booking = NonNullable<Trip['bookings']>[number]
type Attachment = NonNullable<Booking['attachments']>[number]

export interface OwnFolder {
  readonly folder: TripFolder
  readonly fileCopies: readonly FileCopy[]
}

/** The parser does not check the map, so the list can be anything. */
function pinsOf(trip: Trip): Array<{ id: string }> {
  const pins: unknown = trip.map?.pins
  if (!Array.isArray(pins)) return []
  return pins.filter((pin) => typeof pin?.id === 'string')
}

/** The database saves each ID as a text, also a number from the file. */
const textIds = (entries: readonly { id: string }[]): string[] =>
  entries.map((entry) => String(entry.id))

const entryIds = ({ trip, days }: TripFolder): Record<Kind, string[]> => ({
  items: textIds(days.flatMap((day) => day.items)),
  bookings: textIds(trip.bookings ?? []),
  attachments: textIds(
    (trip.bookings ?? []).flatMap((booking) => booking.attachments ?? []),
  ),
  pins: textIds(pinsOf(trip)),
})

/** A booking can name a stop of the trip that is not in the file. */
const linkedIds = ({ trip }: TripFolder): string[] =>
  (trip.bookings ?? []).flatMap((booking) =>
    (booking.item_ids ?? []).map(String),
  )

/**
 * Chooses the new IDs. A new ID is the old one with the slug of the copy. It is
 * always the same, so a second import of the file finds the entries again.
 */
function chooseIds(
  inFile: readonly string[],
  linked: readonly string[],
  own: ReadonlySet<string>,
  other: ReadonlySet<string>,
  slug: string,
): ReadonlyMap<string, string> {
  const suffix = `--${slug}`
  const taken = new Set([...inFile, ...other])
  const newIds = new Map<string, string>()
  // The order of the entries in the file must not change the result.
  for (const id of [...new Set([...inFile, ...linked])].sort()) {
    if (own.has(id)) continue
    let next = id + suffix
    while (taken.has(next)) next += suffix
    if (!own.has(next) && !other.has(id)) continue
    taken.add(next)
    newIds.set(id, next)
  }
  return newIds
}

async function readNewIds(
  db: SqliteReader,
  folder: TripFolder,
  inFile: Record<Kind, string[]>,
): Promise<NewIds> {
  const { slug } = folder.trip
  const read = async (
    kind: Kind,
    linked: readonly string[] = [],
  ): Promise<ReadonlyMap<string, string>> => {
    if (inFile[kind].length + linked.length === 0) return new Map()
    const rows = await db.execute(ID_QUERIES[kind])
    const idsWhere = (isOwn: boolean): Set<string> =>
      new Set(
        rows
          .filter((row) => (row['trip_id'] === slug) === isOwn)
          .map((row) => String(row['id'])),
      )
    return chooseIds(
      inFile[kind],
      linked,
      idsWhere(true),
      idsWhere(false),
      slug,
    )
  }
  return {
    items: await read('items', linkedIds(folder)),
    bookings: await read('bookings'),
    attachments: await read('attachments'),
    pins: await read('pins'),
  }
}

const PATH_KEYS = ['file_path', 'thumbnail_path'] as const
type SavedPaths = ReadonlyMap<string, SqliteAdapterRow>

/** The attached files that the trip already has. */
async function readSavedPaths(
  db: SqliteReader,
  { trip }: TripFolder,
): Promise<SavedPaths> {
  const rows = await db.execute(
    `SELECT booking_attachments.id, file_path, thumbnail_path
     FROM booking_attachments
     JOIN bookings ON bookings.id = booking_attachments.booking_id
     WHERE bookings.trip_id = ?`,
    [trip.slug],
  )
  return new Map(rows.map((row) => [String(row['id']), row]))
}

const isPath = (path: unknown): path is string =>
  typeof path === 'string' && path !== ''

/**
 * Gives each attached file a place in the folder of its booking. A backup needs
 * that, and a delete in the copy must not delete the file of the old trip.
 */
function createFilePlaces(savedPaths: SavedPaths) {
  const ownPaths = new Set(
    [...savedPaths.values()].flatMap((row) => PATH_KEYS.map((key) => row[key])),
  )
  const firstPaths = new Map<string, string>()
  const fileCopies: FileCopy[] = []

  const placeOf = (path: string, bookingId: string, file: Attachment) => {
    if (bookingId.includes('/') || path.startsWith(`${bookingId}/`)) return path
    const name = path.split('/').at(-1) || file.id
    const usual = `${bookingId}/${name}`
    // Two files from two folders can have the same name.
    const isFree = (firstPaths.get(usual) ?? path) === path
    return isFree ? usual : `${bookingId}/${file.id}-${name}`
  }

  /** The first path decides about the place. The file can be at each path. */
  const place = (
    paths: readonly string[],
    bookingId: string,
    file: Attachment,
  ): string => {
    const to = placeOf(paths[0], bookingId, file)
    const from = paths.filter((path) => path !== to)
    if (from.length > 0 && !firstPaths.has(to)) {
      const saved = from.filter((path) => ownPaths.has(path))
      fileCopies.push({ from, saved, to, filename: file.filename })
    }
    firstPaths.set(to, paths[0])
    return to
  }
  return { fileCopies, place }
}

/**
 * Gives a new ID to each stop, booking, attachment and pin of the file whose ID
 * belongs to another trip. The links in the file get the new IDs too.
 */
export async function withOwnIds(
  db: ISqliteAdapter,
  folder: TripFolder,
): Promise<OwnFolder> {
  const inFile = entryIds(folder)
  const needsAnyRead =
    inFile.items.length +
      linkedIds(folder).length +
      inFile.bookings.length +
      inFile.attachments.length +
      inFile.pins.length >
    0
  const readAll = async (reader: SqliteReader) => ({
    newIds: await readNewIds(reader, folder, inFile),
    savedPaths:
      inFile.attachments.length > 0
        ? await readSavedPaths(reader, folder)
        : new Map<string, SqliteAdapterRow>(),
  })
  const { newIds, savedPaths } = needsAnyRead
    ? db.transaction
      ? await db.transaction(readAll)
      : await readAll(db)
    : {
        newIds: {
          items: new Map<string, string>(),
          bookings: new Map<string, string>(),
          attachments: new Map<string, string>(),
          pins: new Map<string, string>(),
        },
        savedPaths: new Map<string, SqliteAdapterRow>(),
      }
  const idOf = (kind: Kind, id: string | number): string =>
    newIds[kind].get(String(id)) ?? (typeof id === 'number' ? String(id) : id)
  const { fileCopies, place } = createFilePlaces(savedPaths)

  const renameFile = (file: Attachment, bookingId: string): Attachment => {
    const id = idOf('attachments', file.id)
    // A trip file holds no attached files, so the saved path comes first. A changed
    // path in the trip file must not make the app lose the file. The saved path can
    // also have no file, and then the path in the trip file can still have one.
    const saved = savedPaths.get(id)
    const places = PATH_KEYS.flatMap((key) => {
      const paths = [saved?.[key], file[key]].filter(isPath)
      return paths.length > 0 ? [[key, place(paths, bookingId, file)]] : []
    })
    const paths = Object.fromEntries(places) as Partial<Attachment>
    return { ...file, ...paths, id }
  }

  const renameBooking = (booking: Booking): Booking => {
    const id = idOf('bookings', booking.id)
    return {
      ...booking,
      id,
      ...(booking.item_ids && {
        item_ids: booking.item_ids.map((itemId) => idOf('items', itemId)),
      }),
      ...(booking.attachments && {
        attachments: booking.attachments.map((file) => renameFile(file, id)),
      }),
    }
  }

  const renameDay = (day: Day): Day => ({
    ...day,
    items: day.items.map((item) => ({ ...item, id: idOf('items', item.id) })),
  })

  const { trip, days } = folder
  return {
    folder: {
      ...folder,
      trip: {
        ...trip,
        ...(trip.bookings && { bookings: trip.bookings.map(renameBooking) }),
        ...(newIds.pins.size > 0 && { map: renamePins(trip.map, newIds.pins) }),
      },
      days: days.map(renameDay),
    },
    fileCopies,
  }
}

/** The place cache of the map uses the ID of a pin that has no place ID. */
function renamePins(
  map: Trip['map'],
  newIds: ReadonlyMap<string, string>,
): Trip['map'] {
  if (!map) return map
  return {
    ...map,
    pins: map.pins.map((pin) => {
      const id = newIds.get(pin?.id)
      return id ? { ...pin, id } : pin
    }),
    ...(map.poi_cache && {
      poi_cache: Object.fromEntries(
        Object.entries(map.poi_cache).map(([key, place]) => [
          newIds.get(key) ?? key,
          place,
        ]),
      ),
    }),
  }
}
