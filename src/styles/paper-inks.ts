// MapLibre needs colour literals even when a saved map opens without a DOM.
// The theme test checks these values against the CSS that the page uses.
export const paperInks = {
  day: {
    bg: '#f8f3e4',
    ink: '#172f36',
    quiet: '#476167',
    rule: '#b6beb1',
    pen: '#a3321b',
    stamp: '#17634e',
    panel: '#eae7d6',
  },
  night: {
    bg: '#142329',
    ink: '#f6eedb',
    quiet: '#b3c5c6',
    rule: '#455b60',
    pen: '#ff986f',
    stamp: '#9bd8b8',
    panel: '#20353b',
  },
} as const
