import { describe, it, expect } from 'vitest'
import { router } from '@/app/router'

describe('router', () => {
  it('exports a Vue Router instance', () => {
    expect(router).toBeDefined()
    expect(router.getRoutes).toBeDefined()
  })

  it('has thirteen routes (12 views + catch-all redirect)', () => {
    const routes = router.getRoutes()
    expect(routes.length).toBe(13)
  })

  it('has a page for a file from another app', () => {
    expect(router.resolve('/open-file').name).toBe('open-file')
  })

  it('defines /trips/:slug as trip-detail', () => {
    const route = router.getRoutes().find((r) => r.name === 'trip-detail')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/trips/:slug')
    expect(typeof route!.components?.default).toBe('function')
  })

  it('defines /trips/:slug/today as the Today screen', () => {
    const route = router.getRoutes().find((r) => r.name === 'today')
    expect(route?.path).toBe('/trips/:slug/today')
  })

  it('defines /trips/:slug/bookings as a redirect to trip-detail', () => {
    const route = router
      .getRoutes()
      .find((r) => r.path === '/trips/:slug/bookings')
    expect(route).toBeDefined()
    expect(route!.redirect).toBeDefined()
  })

  it('defines /trips/:slug/bookings/:bookingId as booking-detail', () => {
    const route = router.getRoutes().find((r) => r.name === 'booking-detail')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/trips/:slug/bookings/:bookingId')
  })

  it('defines / as trips with tabIndex 1', () => {
    const route = router.getRoutes().find((r) => r.name === 'trips')
    expect(route).toBeDefined()
    expect(route!.path).toBe('/')
    expect(route!.meta.tabIndex).toBe(1)
  })

  it('defines /map as a redirect to /', () => {
    const route = router.getRoutes().find((r) => r.path === '/map')
    expect(route).toBeDefined()
    expect(route!.redirect).toBe('/')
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

  it('lazy component loaders return promises when called', () => {
    const routes = router.getRoutes().filter((r) => r.name)
    for (const route of routes) {
      const loader = route.components?.default as () => Promise<unknown>
      expect(loader()).toBeInstanceOf(Promise)
    }
  })

  it('has a catch-all redirect to /', () => {
    const catchAll = router
      .getRoutes()
      .find((r) => r.path === '/:pathMatch(.*)*')
    expect(catchAll).toBeDefined()
    expect(catchAll!.redirect).toBe('/')
  })
})
