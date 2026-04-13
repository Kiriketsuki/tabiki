import { createRouter, createWebHistory } from 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    tabIndex?: number
  }
}

const TripsView = () => import('@/domains/trip/views/TripsView.vue')
const MapView = () => import('@/domains/map/views/MapView.vue')
const SettingsView = () => import('@/app/views/SettingsView.vue')
const TripDetailView = () => import('@/domains/itinerary/views/TripDetailView.vue')
const BookingListView = () => import('@/domains/booking/views/BookingListView.vue')
const BookingDetailView = () =>
  import('@/domains/booking/views/BookingDetailView.vue')
const BudgetView = () => import('@/domains/budget/views/BudgetView.vue')
const ImportView = () => import('@/domains/trip-data/views/ImportView.vue')

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'trips', component: TripsView, meta: { tabIndex: 0 } },
    { path: '/trips/:slug', name: 'trip-detail', component: TripDetailView },
    {
      path: '/trips/:slug/bookings',
      name: 'bookings',
      component: BookingListView,
    },
    {
      path: '/trips/:slug/bookings/:bookingId',
      name: 'booking-detail',
      component: BookingDetailView,
    },
    { path: '/trips/:slug/budget', name: 'budget', component: BudgetView },
    { path: '/import', name: 'import', component: ImportView },
    { path: '/map', name: 'map', component: MapView, meta: { tabIndex: 1 } },
    {
      path: '/settings',
      name: 'settings',
      component: SettingsView,
      meta: { tabIndex: 2 },
    },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})
