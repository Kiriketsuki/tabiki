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

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'trips', component: TripsView, meta: { tabIndex: 0 } },
    { path: '/trips/:slug', name: 'trip-detail', component: TripDetailView },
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
