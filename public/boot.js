// Keep this classic script in ES5. The browser may not understand the app bundle.
;(function () {
  var root = document.documentElement
  // Tailwind uses this colour syntax. Chrome has it from version 111 on.
  var mix = 'color-mix(in srgb, red, blue)'

  // Safari reads this pattern from version 16.4 on. An older one cannot load the files
  // of Tabiki that use it. Each phone browser of Apple works like Safari.
  function readsPatterns() {
    try {
      return new RegExp('(?<!a)b').test('b')
    } catch (error) {
      void error
      return false
    }
  }
  function isApplePhone() {
    var agent = navigator.userAgent
    return (
      /iPhone|iPad|iPod/.test(agent) ||
      (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
    )
  }

  try {
    if (!readsPatterns()) {
      root.setAttribute(
        'data-browser-issue',
        isApplePhone() ? 'ios' : 'features',
      )
    } else if (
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
  var bar = document.querySelector('meta[name="theme-color"]')
  if (bar && dark) bar.setAttribute('content', '#142329')

  // Tabiki moved, and a chat still holds a link with the old address. The trip would
  // stay at the old address, so the new one opens the link. The browser keeps the part
  // after the # to itself, so no server gets the secret.
  var move = document.querySelector('meta[name="tabiki-new-address"]')
  var address = move && move.getAttribute('content')
  // The phone app opens the link itself.
  var shell = window.Capacitor
  var isApp = !!(shell && shell.isNativePlatform && shell.isNativePlatform())
  if (
    address &&
    !isApp &&
    address !== location.origin &&
    /^\/s\/?$/.test(location.pathname) &&
    location.hash.length > 1
  ) {
    root.setAttribute('data-moving', '')
    location.replace(address + '/s' + location.hash)
  }

  // Asks for the files of the start before the start file does. The build names them
  // (startHints in vite.config.ts). The first words need the style, so all this waits
  // until the style is there. A phone app has another database and holds all its files.
  // Safari loads the engine two times with a normal hint. So the database takes it from
  // here (SqliteAdapter.ts), and loads it itself when this does not work.
  function fetchEngine(file) {
    window.tabikiEngine = fetch(file, { priority: 'low' })
      .then(function (answer) {
        var type = answer.headers.get('Content-Type') || ''
        return answer.ok && /wasm/.test(type) ? answer.arrayBuffer() : undefined
      })
      .catch(function () {
        return undefined
      })
  }
  function askEarly(name) {
    var list = document.querySelector('meta[name="' + name + '"]')
    var files = list ? list.getAttribute('content').split(' ') : []
    for (var i = 0; i < files.length; i += 1) {
      if (/\.wasm$/.test(files[i])) {
        fetchEngine(files[i])
        continue
      }
      var hint = document.createElement('link')
      var isScript = /\.js$/.test(files[i])
      hint.rel = isScript ? 'modulepreload' : 'preload'
      if (!isScript) hint.as = 'style'
      hint.crossOrigin = 'anonymous'
      hint.href = files[i]
      document.head.appendChild(hint)
    }
  }
  function onStyle(event) {
    if (event.target.rel !== 'stylesheet') return
    document.removeEventListener('load', onStyle, true)
    if (/^\/s\/?$/.test(location.pathname)) askEarly('tabiki-cover')
    askEarly('tabiki-engine')
  }
  if (
    !isApp &&
    !root.hasAttribute('data-moving') &&
    !root.hasAttribute('data-browser-issue')
  )
    document.addEventListener('load', onStyle, true)
})()
