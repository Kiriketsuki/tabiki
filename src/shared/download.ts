export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    document.body.removeChild(link)
    // Safari may read the file only after the person confirms the download.
    setTimeout(() => URL.revokeObjectURL(url), 40_000)
  }
}
