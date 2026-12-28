// Only the build for the virtual phone adds this to boot.js.
;(() => {
  if (location.pathname !== '/') return
  const record = () => performance.mark(`signal:${navigator.onLine}`)
  record()
  console.log(`Signal at boot: navigator.onLine=${navigator.onLine}`)
  window.addEventListener('online', record)
  window.addEventListener('offline', record)

  // Remember even a line that goes away before Playwright sees the first page.
  const watch = new MutationObserver(() => {
    const line = document.querySelector('.offline-banner')
    if (line?.textContent?.includes('No signal.')) {
      performance.mark('signal:warning')
      watch.disconnect()
    }
  })
  watch.observe(document, {
    subtree: true,
    childList: true,
    characterData: true,
  })
})()
