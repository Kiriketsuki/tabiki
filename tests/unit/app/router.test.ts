import { describe, it, expect } from 'vitest'
import { router } from '@/app/router'

describe('router', () => {
  it('exports a Vue Router instance', () => {
    expect(router).toBeDefined()
    expect(router.getRoutes).toBeDefined()
  })

  it('has three routes', () => {
    const routes = router.getRoutes()
    expect(routes.length).toBe(3)
  })

  it('defines / as trips with tabIndex 0', () => {
    const route = router.getRoutes().find((r) => r.name === 'trips')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/')
    expect(route!.meta.tabIndex).toBe(0)
  })

  it('defines /map with tabIndex 1', () => {
    const route = router.getRoutes().find((r) => r.name === 'map')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/map')
    expect(route!.meta.tabIndex).toBe(1)
  })

  it('defines /settings with tabIndex 2', () => {
    const route = router.getRoutes().find((r) => r.name === 'settings')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/settings')
    expect(route!.meta.tabIndex).toBe(2)
  })

  it('uses lazy-loaded components for all routes', () => {
    const routes = router.getRoutes()
    for (const route of routes) {
      expect(typeof route.components?.default).toBe('function')
    }
  })

  it('lazy component loaders resolve when called', async () => {
    const routes = router.getRoutes()
    for (const route of routes) {
      const loader = route.components?.default as () => Promise<unknown>
      await expect(loader()).resolves.toBeDefined()
    }
  })
})
