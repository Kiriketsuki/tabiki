/**
 * Makes the list of places for "Where to?" from Wikidata (CC0).
 *
 *   node scripts/make-places.mjs <folder for the answers>
 *
 * A person runs it by hand, about once a year. Tabiki itself never asks Wikidata. The
 * page about it: docs/specs/epic-10-full-flow-stabilization/f10-4-goal-of-a-trip/.
 *
 * The folder keeps each answer. So a stopped run goes on where it was, and an empty
 * folder gives new data. The requests name no person and no project.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { brotliCompressSync } from 'node:zlib'

const SERVICE = 'https://query.wikidata.org/sparql'
const CLIENT = 'make-places/1.0'
const COUNT = 20_000
/** A phone loads the list and the names in one language, and both together stay below. */
const LIMIT_BYTES = 300_000
const PLACES_IN_ONE_STEP = 100
/** Goals of a trip that few Wikipedia pages describe: Jiufen in Taiwan. */
const ALWAYS = ['Q31093']
/** Each one gets a file of its own, and a phone loads only the one of its language. */
const LANGUAGES = 'de fr es it pt nl pl ja zh ko ru'.split(' ')
const PLACES_IN_ONE_QUESTION = 150
const PAUSE_MS = 4000
/** A town, its district, its county, its state. */
const LEVELS = 5
/** Two entries with one name this near are a town and its district. */
const SAME_PLACE_DEGREES = 1

/** The language on the signs of a country. English is always in the list. */
const LOCAL = Object.fromEntries(
  Object.entries({
    ar: 'AE BH DZ EG IQ JO KW LB LY MA OM PS QA SA SD SY TN YE',
    az: 'AZ',
    be: 'BY',
    bg: 'BG',
    bn: 'BD',
    bs: 'BA',
    cs: 'CZ',
    da: 'DK',
    de: 'AT CH DE LI',
    el: 'CY GR',
    es: 'AR BO CL CO CR CU EC ES GT HN MX NI PA PE PY SV UY VE',
    et: 'EE',
    fa: 'AF IR',
    fi: 'FI',
    fr: 'FR LU MC',
    he: 'IL',
    hi: 'IN',
    hr: 'HR',
    hu: 'HU',
    hy: 'AM',
    id: 'ID',
    is: 'IS',
    it: 'IT SM',
    ja: 'JP',
    ka: 'GE',
    kk: 'KZ',
    km: 'KH',
    ko: 'KP KR',
    ky: 'KG',
    lo: 'LA',
    lt: 'LT',
    lv: 'LV',
    mk: 'MK',
    mn: 'MN',
    my: 'MM',
    ne: 'NP',
    nl: 'BE NL',
    no: 'NO',
    pl: 'PL',
    pt: 'BR PT',
    ro: 'MD RO',
    ru: 'RU',
    si: 'LK',
    sk: 'SK',
    sl: 'SI',
    sq: 'AL',
    sr: 'ME RS',
    sv: 'SE',
    th: 'TH',
    tr: 'TR',
    uk: 'UA',
    ur: 'PK',
    vi: 'VN',
    zh: 'CN HK MO TW',
  }).flatMap(([language, countries]) =>
    countries.split(' ').map((country) => [country, language]),
  ),
)

const [, , folder] = process.argv
if (!folder) throw new Error('Name a folder for the answers of Wikidata.')
mkdirSync(folder, { recursive: true })

/** Names an answer after its question, so that another list never gets an old answer. */
const hashOf = (text) =>
  createHash('sha256').update(text).digest('hex').slice(0, 8)

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const inParts = (list, size) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, part) =>
    list.slice(part * size, (part + 1) * size),
  )

/** Asks one question at a time, and waits as long as the server says. */
async function ask(name, question) {
  const file = resolve(folder, `${name}-${hashOf(question)}.json`)
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'))
  for (let turn = 1; turn <= 8; turn++) {
    await wait(PAUSE_MS)
    try {
      const response = await fetch(SERVICE, {
        method: 'POST',
        headers: {
          Accept: 'application/sparql-results+json',
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': CLIENT,
        },
        body: new URLSearchParams({ query: question }),
        signal: AbortSignal.timeout(90_000),
      })
      if (response.ok) {
        const { results } = await response.json()
        const rows = results.bindings.map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([key, { value }]) => [key, value]),
          ),
        )
        writeFileSync(file, JSON.stringify(rows))
        return rows
      }
      const seconds = Number(response.headers.get('retry-after')) || 30 * turn
      console.log(`${name}: ${response.status}, a pause of ${seconds} s`)
      await wait(seconds * 1000)
    } catch (reason) {
      // The service cuts an answer that takes too long.
      console.log(`${name}: ${reason}, again`)
      await wait(15_000 * turn)
    }
  }
  throw new Error(`Wikidata gave no answer to "${name}". Start again later.`)
}

const idOf = (address) => address.slice(address.lastIndexOf('/') + 1)
const plain = (text) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\p{M}\s'’.-]/gu, '')

/** The code of ISO 3166 for no known country. place-search.ts reads it. */
const SEVERAL = 'ZZ'
const GONE = ['SU', 'DD', 'YU', 'CS', 'AN', 'PC']
const NO_GOAL = /\/| phrasebook$|airport|(?<!Inland) Empire$/i
const PAGE = `?s schema:isPartOf <https://en.wikivoyage.org/> ; schema:about ?i .`

/** Each place with a page in the English Wikivoyage, the best known one first. */
async function findPlaces() {
  const pages = await ask(
    'pages',
    `SELECT ?i ?title ?pages WHERE { ${PAGE} ?s schema:name ?title . ?i wikibase:sitelinks ?pages }`,
  )
  const points = await ask(
    'points',
    `SELECT ?i ?at WHERE { ${PAGE} ?i wdt:P625 ?at }`,
  )
  const lands = await ask(
    'lands',
    `SELECT ?i ?land WHERE { ${PAGE} ?i wdt:P17 ?land }`,
  )
  const codes = new Map(
    (await ask('codes', 'SELECT ?i ?code WHERE { ?i wdt:P297 ?code }')).map(
      ({ i, code }) => [i, code],
    ),
  )
  const countries = lands
    .map(({ i, land }) => ({ i, country: codes.get(land) }))
    .filter(({ country }) => country && !GONE.includes(country))
  // Some places have two positions. The first answer counts.
  const firstOf = (rows, key) => {
    const found = new Map()
    for (const row of rows) if (!found.has(row.i)) found.set(row.i, row[key])
    return found
  }
  const pointOf = firstOf(points, 'at')
  const countryOf = firstOf(countries, 'country')
  const countriesOf = Map.groupBy(countries, ({ i }) => i)
  // The Alps have no one country, and for Crimea the list takes no side.
  const isShared = (i) =>
    new Set(countriesOf.get(i).map(({ country }) => country)).size > 1
  const seen = new Set()
  const places = pages
    // "London/Soho" is a page about a part of a city. Nobody plans a trip to a language.
    .filter(({ i, title }) => {
      const isNew = !seen.has(i)
      seen.add(i)
      return (
        isNew &&
        !NO_GOAL.test(title) &&
        countryOf.has(i) &&
        /^Point/.test(pointOf.get(i) ?? '')
      )
    })
    .map(({ i, title, pages }) => {
      const [lng, lat] = pointOf
        .get(i)
        .match(/-?[\d.]+(?:E-?\d+)?/g)
        .map(Number)
      return {
        id: idOf(i),
        lat,
        lng,
        country: isShared(i) ? SEVERAL : countryOf.get(i),
        land: countryOf.get(i),
        title,
        pages: Number(pages),
      }
    })
    .sort((a, b) => b.pages - a.pages || a.id.localeCompare(b.id))
  const always = places.filter(({ id }) => ALWAYS.includes(id))
  if (always.length !== ALWAYS.length)
    throw new Error('A place of the short list "ALWAYS" is gone.')
  return [...new Set([...places.slice(0, COUNT), ...always])]
}

/** The names of each place in English, in its own language and in each language of a file. */
async function addNames(places) {
  const sorted = [...places].sort((a, b) =>
    (LOCAL[a.land] ?? '').localeCompare(LOCAL[b.land] ?? ''),
  )
  const names = new Map(places.map(({ id }) => [id, {}]))
  const parts = inParts(sorted, PLACES_IN_ONE_QUESTION)
  for (const [index, part] of parts.entries()) {
    const own = part.map(({ land }) => LOCAL[land]).filter(Boolean)
    const languages = [...new Set(['en', ...LANGUAGES, ...own])]
    const rows = await ask(
      `names-${index}`,
      `SELECT ?i ?name (LANG(?name) AS ?language) WHERE {
         VALUES ?i { ${part.map(({ id }) => `wd:${id}`).join(' ')} }
         ?i rdfs:label ?name . FILTER(LANG(?name) IN (${languages.map((one) => `"${one}"`).join(', ')})) }`,
    )
    for (const { i, name, language } of rows)
      names.get(idOf(i))[language] = name
    if (index % 20 === 0) console.log(`names: ${index} of ${parts.length}`)
  }
  return places.map((place) => {
    const known = names.get(place.id)
    const name = known.en ?? place.title.replace(/ \(.*\)$/, '')
    const local = known[LOCAL[place.land]]
    return { ...place, name, local, names: known }
  })
}

/** Leaves out a district with the name of its town. The better known one stays. */
function withoutTwins(places) {
  const byName = Map.groupBy(places, (one) => one.country + plain(one.name))
  return places.filter((place) => {
    const twins = byName.get(place.country + plain(place.name))
    return !twins
      .slice(0, twins.indexOf(place))
      .some(
        ({ lat, lng }) =>
          Math.hypot(lat - place.lat, lng - place.lng) < SAME_PLACE_DEGREES,
      )
  })
}

/** "Springfield" needs more than its country, so it gets the name of its state. */
async function addRegions(places) {
  const groups = Map.groupBy(places, (one) => one.country + plain(one.name))
  const unclear = [...groups.values()].filter((all) => all.length > 1).flat()
  // A state or a province has an ISO code. The way up from a town has a few levels.
  const states = new Map(
    (
      await ask(
        'states',
        `SELECT ?i ?name WHERE { ?i wdt:P300 ?code ; rdfs:label ?name . FILTER(LANG(?name) = "en") }`,
      )
    ).map(({ i, name }) => [idOf(i), name]),
  )
  const regions = new Map()
  let open = unclear.map(({ id }) => ({ id, at: id }))
  for (let level = 0; level < LEVELS && open.length; level++) {
    const above = new Map()
    const ids = [...new Set(open.map(({ at }) => at))].sort()
    for (const [index, part] of inParts(ids, 400).entries()) {
      const rows = await ask(
        `above-${level}-${index}`,
        `SELECT ?i ?r WHERE { VALUES ?i { ${part.map((id) => `wd:${id}`).join(' ')} } ?i wdt:P131 ?r }`,
      )
      for (const { i, r } of rows)
        above.set(idOf(i), [...(above.get(idOf(i)) ?? []), idOf(r)])
    }
    const next = open.flatMap(({ id, at }) =>
      (above.get(at) ?? []).map((up) => ({ id, at: up })),
    )
    for (const { id, at } of next)
      if (states.has(at) && !regions.has(id)) regions.set(id, states.get(at))
    open = next.filter(({ id }) => !regions.has(id))
  }
  console.log(`regions: ${regions.size} of ${unclear.length} unclear places`)
  return places.map((place) => ({ ...place, region: regions.get(place.id) }))
}

/** One character for the rank. Twice as many pages are two steps. */
const FAME = '0123456789abcdefghijklmnopqrstuvwxyz'
const fameOf = ({ pages }) =>
  FAME[
    Math.min(
      FAME.length - 1,
      Math.max(0, Math.round(2 * Math.log2(pages / 24))),
    )
  ]

const hundredths = (value) => Math.round(value * 100)
const column = (places, read) => places.map(read).join('\n')

/** Columns of equal things pack much better than rows. A form feed parts them. */
function pack(places) {
  const byCountry = [...Map.groupBy(places, ({ country }) => country)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([country, all]) => [
      country,
      [...all].sort((a, b) =>
        plain(a.name) < plain(b.name)
          ? -1
          : plain(a.name) > plain(b.name)
            ? 1
            : 0,
      ),
    ])
  const sorted = byCountry.flatMap(([, all]) => all)
  const text = [
    byCountry.map(([country, all]) => `${country}${all.length}`).join(' '),
    column(sorted, ({ name }) => name),
    column(sorted, ({ name, local }) => (local && local !== name ? local : '')),
    column(sorted, ({ region }) => region ?? ''),
    sorted.map(fameOf).join(''),
    sorted.map(({ lat }) => hundredths(lat)).join(' '),
    sorted.map(({ lng }) => hundredths(lng)).join(' '),
  ].join('\f')
  // A language file fits only the list of its own run.
  const version = hashOf(text)
  const languages = LANGUAGES.map((language) => {
    const names = column(sorted, ({ name, local, names }) => {
      const own = names[language]
      const isNew =
        own && ![name, local].some((one) => one && plain(one) === plain(own))
      return isNew ? own : ''
    })
    return [language, `${version}\n${names}`]
  })
  return { version, list: `${version}\f${text}`, languages }
}

const sizeOf = (text) => brotliCompressSync(text).length
const sizeWithLargestLanguage = ({ list, languages }) =>
  sizeOf(list) + Math.max(...languages.map(([, names]) => sizeOf(names)))

/** Leaves out the least known places until the files fit. The short list always stays. */
function packWithinLimit(places) {
  const always = places.filter(({ id }) => ALWAYS.includes(id))
  let others = places.filter(({ id }) => !ALWAYS.includes(id))
  let files = pack(places)
  while (sizeWithLargestLanguage(files) > LIMIT_BYTES) {
    others = others.slice(0, -PLACES_IN_ONE_STEP)
    files = pack([...others, ...always])
  }
  const count = others.length + always.length
  const kilobytes = Math.ceil(sizeWithLargestLanguage(files) / 1000)
  console.log(
    `${count} places, ${kilobytes} KB with the largest language, version ${files.version}`,
  )
  console.log(`left out for the size: ${places.length - count}`)
  return files
}

function writeFiles({ list, languages }) {
  writeFileSync('src/domains/trip/places/places.txt', list)
  mkdirSync('public/places', { recursive: true })
  for (const [language, names] of languages)
    writeFileSync(`public/places/${language}.txt`, names)
}

const places = await addRegions(
  withoutTwins(await addNames(await findPlaces())),
)
writeFiles(packWithinLimit(places))
