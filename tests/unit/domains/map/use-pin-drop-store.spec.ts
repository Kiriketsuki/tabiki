import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { usePinDropStore } from '@/domains/map/stores/use-pin-drop-store'

describe('usePinDropStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('starts inactive', () => {
    const store = usePinDropStore()
    expect(store.active).toBe(false)
  })

  it('activate() sets active to true', () => {
    const store = usePinDropStore()
    store.activate()
    expect(store.active).toBe(true)
  })

  it('deactivate() sets active to false', () => {
    const store = usePinDropStore()
    store.activate()
    store.deactivate()
    expect(store.active).toBe(false)
  })

  it('deactivate() is idempotent', () => {
    const store = usePinDropStore()
    store.deactivate()
    expect(store.active).toBe(false)
  })
})
