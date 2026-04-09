import { describe, it, expect } from 'vitest'
import { router } from '@/app/router'

describe('router', () => {
  it('exports a Vue Router instance', () => {
    expect(router).toBeDefined()
    expect(router.getRoutes).toBeDefined()
  })

  it('has five routes (4 views + catch-all redirect)', () => {
    const routes = router.getRoutes()
    expect(routes.length).toBe(5)
  })

  it('defines /trips/:slug as trip-detail', () => {
    const route = router.getRoutes().find((r) => r.name === 'trip-detail')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/trips/:slug')
    expect(typeof route!.components?.default).toBe('function')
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

  it('uses lazy-loaded components for all named routes', () => {
    const routes = router.getRoutes().filter((r) => r.name)
    for (const route of routes) {
      expect(typeof route.components?.default).toBe('function')
    }
  })

  it('lazy component loaders resolve when called', async () => {
    const routes = router.getRoutes().filter((r) => r.name)
    for (const route of routes) {
      const loader = route.components?.default as () => Promise<unknown>
      await expect(loader()).resolves.toBeDefined()
    }
  })

  it('has a catch-all redirect to /', () => {
    const catchAll = router.getRoutes().find((r) => r.path === '/:pathMatch(.*)*')
    expect(catchAll).toBeDefined()
    expect(catchAll!.redirect).toBe('/')
  })
})
