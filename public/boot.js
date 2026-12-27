// Keep this classic script in ES5. The browser may not understand the app bundle.
;(function () {
  var root = document.documentElement
  // Tailwind uses this colour syntax on iOS 16.4 and Chrome 111.
  var mix = 'color-mix(in srgb, red, blue)'
  try {
    if (
      !navigator.locks ||
      typeof navigator.locks.request !== 'function' ||
      !window.indexedDB ||
      typeof window.indexedDB.open !== 'function'
    ) {
      root.setAttribute('data-browser-issue', 'storage')
    } else if (
      window.WebAssembly &&
      typeof window.WebAssembly.instantiate === 'function' &&
      'noModule' in document.createElement('script') &&
      typeof window.BigInt === 'function' &&
      typeof Array.prototype.at === 'function' &&
      typeof String.prototype.replaceAll === 'function' &&
      window.crypto &&
      typeof window.crypto.randomUUID === 'function' &&
      window.CSS &&
      typeof window.CSS.supports === 'function' &&
      window.CSS.supports('color', mix)
    ) {
      root.removeAttribute('data-browser-issue')
    } else {
      root.setAttribute('data-browser-issue', 'features')
    }
  } catch (error) {
    // ES5 needs a catch binding even when we do not use the error.
    void error
    root.setAttribute('data-browser-issue', 'storage')
  }

  // Match the theme store before the first paint.
  var stored = null
  try {
    stored = localStorage.getItem('trkip:theme')
  } catch (error) {
    // The phone setting wins when the browser blocks local storage.
    void error
  }
  var dark =
    stored === 'dark' ||
    (stored !== 'light' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.setAttribute('data-theme', dark ? 'dark' : 'light')
})()
