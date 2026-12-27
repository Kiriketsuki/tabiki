// Sets the theme before the first paint, so that the boot screen matches it on
// a slow load. The content policy blocks an inline script. The theme store in
// src/shared/theme/useThemeStore.ts takes over when the app starts, and both
// read the same key.
;(function () {
  var stored = null
  try {
    stored = localStorage.getItem('trkip:theme')
  } catch {
    // Storage can be closed in a private window. The phone setting then wins.
  }
  var dark =
    stored === 'dark' ||
    (stored !== 'light' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
})()
