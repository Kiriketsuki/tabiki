/** Synthetic local data for the two phone walks. No server or real session. */
export function sampleNotes() {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  for (const id of ['portugal-sample', 'second']) {
    localStorage.setItem('tabiki:walks:' + id, '[]')
    localStorage.setItem('tabiki:seen-plan:' + id, '[]')
    localStorage.setItem(
      'trkip:map:viewport:' + id,
      JSON.stringify({ center: [-9, 39], zoom: 8, pitch: 0, bearing: 0 }),
    )
  }
}

export function sampleSession() {
  if (navigator.onLine) throw new Error('The samples need flight mode.')
  // No account and no shared trip. This empty test session only shows the extra choice.
  localStorage.setItem(
    'tabiki.lastBackupTrips',
    JSON.stringify([
      { id: 'second', name: 'Other sample', date: '2027-01-01', link: null },
    ]),
  )
  localStorage.setItem(
    'tabiki:planner-session',
    JSON.stringify({
      plannerId: 'sample',
      email: '',
      signInId: '',
      refreshToken: '',
    }),
  )
}

/** Count each part separately. Opening a missing cache would create it. */
export async function countNotes(id: string) {
  const maps = (await caches.keys()).filter((name) =>
    name.startsWith('tabiki-map-' + id + ':'),
  )
  let entries = 0
  let tiles = 0
  let matching = 0
  for (const name of maps) {
    if (!(await caches.has(name))) continue
    const cache = await caches.open(name)
    for (const key of await cache.keys()) {
      entries++
      const response = await cache.match(key)
      if (response?.ok) {
        tiles++
        if ((await response.text()) === id) matching++
      }
    }
  }
  return {
    caches: maps.length,
    entries,
    tiles,
    matching,
    map: Number(localStorage.getItem('tabiki:saved-map:' + id) !== null),
    walks: Number(localStorage.getItem('tabiki:walks:' + id) !== null),
    view: Number(localStorage.getItem('trkip:map:viewport:' + id) !== null),
    plan: Number(localStorage.getItem('tabiki:seen-plan:' + id) !== null),
    coming: Number(
      (localStorage.getItem('tabiki:coming-trips') ?? '').includes(
        '"' + id + '"',
      ),
    ),
  }
}

export function accountAndBackup() {
  return ['tabiki.lastBackupTrips', 'tabiki:planner-session'].map((name) =>
    Number(localStorage.getItem(name) !== null),
  )
}
