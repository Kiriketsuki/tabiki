import { textValues } from '@/lib/trkip-format/parser/text-values'

/** A trip file can give a single note or a list of lines. */
export function noteLines(value: unknown) {
  return textValues(value, '\n')
}
