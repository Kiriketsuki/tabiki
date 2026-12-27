<script setup lang="ts">
import { inject } from 'vue'
import { useRoute } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import SharePanel from '@/domains/sharing/components/SharePanel.vue'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

const route = useRoute()
const slug = String(route.params['slug'])
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
</script>

<template>
  <div class="share-view">
    <router-link
      class="share-view__back"
      :to="{ name: 'trip-detail', params: { slug } }"
    >
      <FieldIcon name="back" /> Back to the trip
    </router-link>
    <SharePanel v-if="db && sharing" :db="db" :sharing="sharing" :slug="slug" />
    <template v-else>
      <h1>Share this trip</h1>
      <p role="alert">
        {{
          db
            ? 'This version of Tabiki cannot share trips yet.'
            : 'Storage is unavailable. Reload Tabiki.'
        }}
      </p>
    </template>
  </div>
</template>

<style scoped>
.share-view {
  max-width: 36rem;
  margin: 0 auto;
  padding: var(--space-4) var(--space-4) var(--space-12);
  color: var(--color-ink);
}

.share-view__back {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--tap-target);
  color: var(--color-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

h1 {
  margin: var(--space-3) 0;
  font-size: var(--text-3xl);
}
</style>
