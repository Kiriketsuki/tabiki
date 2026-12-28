import { readonly, ref } from 'vue'

/** The one sentence for a phone without WebGL. A reload does not help there. */
export const NO_MAP_WORDS =
  'This phone cannot draw the map. Your plan works without it.'

const isMissing = ref(false)
let wasThere = false

/** True after a page asked and the phone had no way to draw a map. */
export const cannotDrawMaps = readonly(isMissing)

/**
 * Asks the phone for a drawing place, as MapLibre does, and gives it back at once.
 * An old phone has none, and a browser takes it away after its graphics fail again
 * and again. A good answer stays true. After a bad one, the next page asks again.
 */
export function checkDrawing(): boolean {
  // The unit tests have no browser that draws, and their pages show no map.
  if (wasThere || import.meta.env.MODE === 'test') return true
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
  context?.getExtension('WEBGL_lose_context')?.loseContext()
  wasThere = context !== null
  isMissing.value = !wasThere
  return wasThere
}
