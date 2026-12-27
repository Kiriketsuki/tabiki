export const STOP_LAYER_ID = 'itinerary-markers-pin'
export const CLUSTER_LAYER_ID = 'itinerary-markers-clusters'
export const POI_LAYER_ID = 'trkip-poi-pins-circle'
export const STREET_LEVEL_LAYER_ID = 'trkip-streetlevel-layer'

const ROUTE_LAYER_PREFIX = 'trkip-route-threads'

export const ROUTE_LAYER_IDS = {
  activeSolid: `${ROUTE_LAYER_PREFIX}-active-solid`,
  activeStale: `${ROUTE_LAYER_PREFIX}-active-stale`,
  activeFallback: `${ROUTE_LAYER_PREFIX}-active-fallback`,
  inactiveSolid: `${ROUTE_LAYER_PREFIX}-inactive-solid`,
  inactiveStale: `${ROUTE_LAYER_PREFIX}-inactive-stale`,
  inactiveFallback: `${ROUTE_LAYER_PREFIX}-inactive-fallback`,
} as const
