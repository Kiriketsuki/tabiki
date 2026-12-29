import {
  Capacitor,
  registerPlugin,
  SystemBars,
  SystemBarsStyle,
} from '@capacitor/core'
import { watch } from 'vue'
import { logger } from '@/shared/logger'
import { useThemeStore, type ResolvedTheme } from '@/shared/theme/useThemeStore'

/** The part of the Android app that paints behind the bars: PageColorPlugin.java. */
interface PageColor {
  set(call: { readonly color: string }): Promise<void>
}

const pageColor = registerPlugin<PageColor>('PageColor')

/** The phone knows only red, green and blue, so one painted point translates it. */
function toHex(color: string): string {
  const pen = new OffscreenCanvas(1, 1).getContext('2d')
  if (!pen) throw new Error('This phone cannot paint.')
  pen.fillStyle = color
  pen.fillRect(0, 0, 1, 1)
  const [red, green, blue] = pen.getImageData(0, 0, 1, 1).data
  const parts = [red, green, blue].map((part = 0) =>
    part.toString(16).padStart(2, '0'),
  )
  return `#${parts.join('')}`
}

async function paintBars(theme: ResolvedTheme): Promise<void> {
  // "Dark" names the page here, and its clock and signs are then light.
  const style = theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light
  await SystemBars.setStyle({ style })
  // The page of an iPhone reaches to each edge, so it paints there by itself.
  if (Capacitor.getPlatform() !== 'android') return
  const page = getComputedStyle(document.documentElement)
  await pageColor.set({ color: toHex(page.getPropertyValue('--paper-bg')) })
}

/** Android scales the page itself. WebKit gives the size to the system font only. */
function followTextSize(): void {
  if (Capacitor.getPlatform() !== 'ios') return
  if (!globalThis.CSS?.supports?.('font', '-apple-system-body')) return
  const measure = document.createElement('span')
  measure.setAttribute('aria-hidden', 'true')
  measure.className = 'paper-system-size'
  document.body.append(measure)

  // The usual body of the iPhone and the body on paper both measure 17.
  const fit = () => {
    const size = measure.getBoundingClientRect().width
    document.documentElement.style.fontSize =
      size > 17 ? `${(size / 17) * 100}%` : ''
  }
  fit()
  if (typeof ResizeObserver === 'undefined') measure.remove()
  else new ResizeObserver(fit).observe(measure)
}

/** The clock and the signs of the phone stay readable on day and on night paper. */
export function keepBarsReadable(): void {
  followTextSize()
  const theme = useThemeStore()
  watch(
    () => theme.resolvedTheme,
    (resolved) => {
      paintBars(resolved).catch((error: unknown) => {
        logger.error('[bars] the bars of the phone keep their colour', error)
      })
    },
    { immediate: true, flush: 'post' },
  )
}
