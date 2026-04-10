const DAY_COLOURS = [
  '#d1495b',
  '#edae49',
  '#00798c',
  '#30638e',
  '#003d5b',
  '#8f2d56',
  '#2a9d8f',
  '#e76f51',
  '#6d597a',
  '#4d908e',
  '#577590',
  '#bc6c25',
] as const

export function getDayColour(index: number): string {
  const safeIndex = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0
  return DAY_COLOURS[safeIndex % DAY_COLOURS.length]
}

export function getDayColourPair(index: number): readonly [string, string] {
  const colour = getDayColour(index)
  return [colour, `${colour}33`]
}
