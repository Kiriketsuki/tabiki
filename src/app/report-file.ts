import { downloadBlob } from '@/shared/download'
import { isPhoneApp } from '@/shared/phone-app'

const NAME = 'tabiki-report.txt'
const file = (text: string) => new File([text], NAME, { type: 'text/plain' })

export function canShareReport(): boolean {
  if (isPhoneApp()) return true
  try {
    return (
      typeof navigator.share === 'function' &&
      navigator.canShare?.({ files: [file('Tabiki')] }) === true
    )
  } catch {
    return false
  }
}

export function saveReport(text: string): void {
  downloadBlob(file(text), NAME)
}

export async function shareReport(text: string): Promise<void> {
  if (isPhoneApp()) {
    const { tripFiles } = await import('@/domains/booking/services/phone-files')
    return tripFiles.shareReport({ text })
  }
  try {
    await navigator.share({ files: [file(text)] })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
    throw error
  }
}
