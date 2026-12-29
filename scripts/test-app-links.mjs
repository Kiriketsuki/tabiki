// Only the Hosting emulator and the local Apple tool use these made-up values.
process.env.PUBLISH_APP_LINKS = 'true'
process.env.PLAY_APP_SHA256 = ['AB', 'CD', 'EF']
  .map((pair) => Array(32).fill(pair).join(':'))
  .join(',')
process.env.PUBLISH_APPLE_LINKS = 'true'
process.env.APPLE_APP_ID_PREFIX = 'AB12CD34EF'
await import('./app-links.mjs')
