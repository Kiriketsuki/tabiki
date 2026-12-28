import {
  createExpression,
  type StylePropertySpecification,
} from '@maplibre/maplibre-gl-style-spec'
import type { SymbolLayerSpecification } from 'maplibre-gl'
import { expect, it } from 'vitest'
import { atlasLayers } from '@/domains/map/services/atlas'

/** The scripts that MapLibre refuses by itself, without a part for Arabic. */
const REFUSED =
  /[\u0590-\u08ff\u0900-\u0dff\u0f00-\u109f\u1780-\u17ff\ufb1d-\ufdff\ufe70-\ufefc]/
const isSupportedScript = (text: string) => !REFUSED.test(text)

const field = atlasLayers('detail').find(
  (layer): layer is SymbolLayerSpecification =>
    layer.type === 'symbol' &&
    JSON.stringify(layer.layout?.['text-field']).includes('name:nonlatin'),
)!.layout!['text-field']

function nameOf(name: string, latin?: string): string {
  const expression = createExpression(field, {
    type: 'string',
  } as unknown as StylePropertySpecification)
  if (expression.result !== 'success')
    throw new Error(JSON.stringify(expression.value))
  const properties = {
    name,
    ...(latin && { 'name:latin': latin }),
    ...(latin !== name && { 'name:nonlatin': name }),
  }
  return String(
    expression.value.evaluate(
      { zoom: 8, isSupportedScript } as never,
      {
        type: 'Point',
        properties,
      } as never,
    ),
  )
}

it.each([
  ['Thai', 'กรุงเทพมหานคร', 'Bangkok'],
  ['Lao', 'ວຽງຈັນ', 'Vientiane'],
  ['Khmer', 'ភ្នំពេញ', 'Phnom Penh'],
  ['Burmese', 'ရန်ကုန်', 'Yangon'],
  ['Hindi', 'दिल्ली', 'Delhi'],
  ['Arabic', 'القاهرة', 'Cairo'],
  ['Hebrew', 'ירושלים', 'Jerusalem'],
])('shows only the Latin name for %s', (_script, name, latin) => {
  expect(nameOf(name, latin)).toBe(latin)
  // No name is better than a broken one.
  expect(nameOf(name)).toBe('')
})

it.each([
  ['Japanese', '東京', 'Tokyo'],
  ['Korean', '서울', 'Seoul'],
  ['Greek', 'Αθήνα', 'Athens'],
  ['Cyrillic', 'София', 'Sofia'],
])('keeps the name in %s above the Latin one', (_script, name, latin) => {
  expect(nameOf(name, latin)).toBe(`${name}\n${latin}`)
})

it('writes a Latin name once', () => {
  expect(nameOf('Lisboa', 'Lisboa')).toBe('Lisboa')
})
