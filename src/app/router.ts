import {
  createRouter,
  createWebHistory,
  type RouteLocationNormalized,
} from 'vue-router'
import { isPhoneApp } from '@/shared/phone-app'
import { closeBeforeLeavingTabiki } from './first-page-back'
import { closeBeforeStepBack } from './step-back'

declare module 'vue-router' {
  interface RouteMeta {
    tabIndex?: number
    /** The page shows itself only, with no tab bar and no banner. */
    bare?: boolean
  }
}

const TripsView = () => import('@/domains/trip/views/TripsView.vue')
const SettingsView = () => import('@/app/views/SettingsView.vue')
const TripDetailView = () =>
  import('@/domains/itinerary/views/TripDetailView.vue')
const BookingDetailView = () =>
  import('@/domains/booking/views/BookingDetailView.vue')
const OpenFileView = () => import('@/domains/booking/views/OpenFileView.vue')
const OpenLinkView = () => import('@/domains/sharing/views/OpenLinkView.vue')
const ShareView = () => import('@/domains/sharing/views/ShareView.vue')
const TodayView = () => import('@/domains/today/views/TodayView.vue')
const ImportView = () => import('@/domains/trip-data/views/ImportView.vue')

const showLicences = (to: RouteLocationNormalized) =>
  to.name === 'settings' && to.query['show'] === 'licences' && isPhoneApp()

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'trips', component: TripsView, meta: { tabIndex: 1 } },
    { path: '/trips/:slug', name: 'trip-detail', component: TripDetailView },
    {
      path: '/trips/:slug/today',
      name: 'today',
      component: TodayView,
      meta: { tabIndex: 0 },
    },
    {
      path: '/trips/:slug/bookings',
      redirect: (to) => ({
        name: 'trip-detail',
        params: { slug: to.params.slug },
        query: { sheet: 'bookings' },
      }),
    },
    {
      path: '/trips/:slug/bookings/:bookingId',
      name: 'booking-detail',
      component: BookingDetailView,
    },
    {
      path: '/trips/:slug/budget',
      redirect: (to) => ({
        name: 'trip-detail',
        params: { slug: to.params.slug },
        query: { sheet: 'budget' },
      }),
    },
    { path: '/trips/:slug/share', name: 'share', component: ShareView },
    {
      path: '/s',
      name: 'open-link',
      component: OpenLinkView,
      meta: { bare: true },
    },
    { path: '/import', name: 'import', component: ImportView },
    // Only the phone app opens this page, for a file from another app.
    { path: '/open-file', name: 'open-file', component: OpenFileView },
    { path: '/map', redirect: '/' },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
      props: (to) => ({ licences: showLicences(to) }),
      meta: { tabIndex: 2 },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

closeBeforeStepBack(router)
closeBeforeLeavingTabiki(router)

// A screen reader announces the title, so it names the screen.
const TITLES: Record<string, string> = {
  trips: 'Your trips',
  'trip-detail': 'Trip',
  today: 'Today',
  'booking-detail': 'Booking',
  import: 'Import',
  'open-file': 'Open a file',
  settings: 'Settings',
  share: 'Share',
}

router.afterEach((to, _from, failure) => {
  if (failure) return
  const title = showLicences(to)
    ? 'Open source licences'
    : TITLES[String(to.name)]
  document.title = title ? `${title} - Tabiki` : 'Tabiki'
})
