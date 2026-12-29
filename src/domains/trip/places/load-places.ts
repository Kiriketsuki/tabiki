import { cacheKey } from '@/shared/cache-key'
import { logger } from '@/shared/logger'
import { keepPlannerFiles } from '@/shared/planner-files'
import { readPlaces, type PlaceList } from './place-search'

/** make-places.mjs writes a file for each of these. English is in the list itself. */
const LANGUAGES = 'de fr es it pt nl pl ja zh ko ru'.split(' ')
const KEEP = 'tabiki-places'

let list: Promise<PlaceList> | undefined
let hasOwnNames = false

/** Reads the list once, when a form with a goal opens. It works without a signal. */
export async function loadPlaces(): Promise<PlaceList> {
  void keepPlannerFiles()
  list ??= readList().catch((reason: unknown) => {
    // The next form tries again.
    list = undefined
    throw reason
  })
  const places = await list
  // Nothing waits for these names. Without them, English and local names still work.
  if (!hasOwnNames) void addOwnNames(places)
  return places
}

async function readList(): Promise<PlaceList> {
  const { default: file } = await import('./places.txt?raw')
  return readPlaces(file)
}

function ownLanguage(): string | undefined {
  return navigator.languages
    .map((language) => language.slice(0, 2).toLowerCase())
    .find((language) => language === 'en' || LANGUAGES.includes(language))
}

/** The names fit only the list of the same version. */
async function readNames(
  answer: Response | undefined,
  version: string,
): Promise<string[] | undefined> {
  if (!answer?.ok) return undefined
  const [own, ...names] = (await answer.text()).split('\n')
  return own === version ? names : undefined
}

async function addOwnNames(places: PlaceList): Promise<void> {
  const language = ownLanguage()
  if (!language || language === 'en') return
  const address = `/places/${language}.txt`
  const key = cacheKey(address)
  const use = (names: string[]) => {
    places.addNames(names)
    hasOwnNames = true
  }

  let kept: Cache | undefined
  try {
    kept = await caches.open(KEEP)
    const names = await readNames(await kept.match(key), places.version)
    if (names) return use(names)
  } catch (reason) {
    logger.error('[places] could not read the saved names', reason)
  }

  try {
    const answer = await fetch(address)
    const names = await readNames(answer.clone(), places.version)
    if (!names) return
    // A full cache must not hide names that the form can already use.
    use(names)
    await kept?.put(key, answer)
  } catch (reason) {
    logger.error('[places] could not load or keep the names', reason)
  }
}
