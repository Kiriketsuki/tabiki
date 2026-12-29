/** What the walk on the virtual iPhone writes, and what the Mac must read in each start. */
export const PHASES = [
  'setup',
  'open',
  'offline',
  'save',
  'save-restart',
  'report',
  'cleanup',
  'restore',
  'restored',
  'two-trips',
  'delete-one',
  'delete-all',
  'empty',
] as const
export type Phase = (typeof PHASES)[number]

export const STOPS = 40
export const DAY = 'Day 4'
export const SAID = {
  stops: `STEP The trip opens with ${STOPS} stops`,
  saved: 'END The map is saved',
  licences: 'LICENCES The iPhone shows the terms without the web',
  offline: 'STEP The page has no signal and names its saved map',
  map: 'MAP The map is open',
  day: `DAY ${DAY} is open`,
  ticket: 'END The ticket shows its letters',
  save: 'END The person asked Files to save the backup',
  saveRestart: 'END An interrupted export kept the date unchanged',
  report: 'END The person chose to share the report',
  cleanup: 'END The ticket is gone even when the report stays',
  restored: 'END Both restore choices keep the right codes and files',
  kept: 'END Both trips still have the expected codes and files after restart',
  both: 'END Both trips have their tickets and map tiles',
  cold: 'STEP Both tickets and map tiles survived the restart',
  other: 'END Only the other trip and its files stay',
  question: 'STEP The second trip stays after a restart and a cancel',
  gone: 'END No trip, ticket, small picture or map stays',
  empty: 'END The phone stays empty after a restart',
} as const

const AGAIN = [SAID.map, SAID.day, SAID.stops, SAID.ticket]
const NEEDED: Readonly<Record<Phase, readonly string[]>> = {
  setup: [SAID.stops, SAID.saved],
  open: AGAIN,
  offline: [SAID.licences, SAID.offline, ...AGAIN],
  save: [SAID.save],
  'save-restart': [SAID.saveRestart],
  report: [SAID.report],
  cleanup: [SAID.cleanup],
  restore: [SAID.restored],
  restored: [SAID.kept],
  'two-trips': [SAID.both],
  'delete-one': [SAID.cold, SAID.other],
  'delete-all': [SAID.question, SAID.gone],
  empty: [SAID.empty],
}

/** Names the first line that is not there in its order. A good walk gives nothing. */
export function missingLine(phase: Phase, log: string): string | undefined {
  if (log.includes('WALK FAULT')) return 'a walk without a fault'
  const places = NEEDED[phase].map((line) => log.indexOf(`WALK ${line}`))
  return NEEDED[phase].find(
    (_line, at) => places[at] < 0 || places[at] < (places[at - 1] ?? 0),
  )
}
