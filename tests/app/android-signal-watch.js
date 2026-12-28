// The virtual phone adds this to boot.js. Only the signal test sets the flag.
;(() => {
  if (!localStorage.getItem('test:signal')) return
  const record = () => performance.mark(`signal:${navigator.onLine}`)
  record()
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
