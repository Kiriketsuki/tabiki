<script setup lang="ts">
import { inject } from 'vue'
import { useRoute } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import SharePanel from '@/domains/sharing/components/SharePanel.vue'
import { keepPlannerFiles } from '@/shared/planner-files'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperSheet, PaperTitle } from '@/shared/ui/paper'

void keepPlannerFiles()

const route = useRoute()
const slug = String(route.params['slug'])
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
</script>

<template>
  <PaperSheet class="share-view">
    <router-link
      class="share-view__back paper-button"
      data-kind="quiet"
      :to="{ name: 'trip-detail', params: { slug } }"
    >
      <FieldIcon name="back" /> Back to the trip
    </router-link>
    <SharePanel v-if="db && sharing" :db="db" :sharing="sharing" :slug="slug" />
    <template v-else>
      <PaperTitle title="Share this trip" />
      <p role="alert">
        {{
          db
            ? 'This version of Tabiki cannot share trips yet.'
            : 'Storage is unavailable. Reload Tabiki.'
        }}
      </p>
    </template>
  </PaperSheet>
</template>

<style scoped>
.share-view {
  max-inline-size: calc(12 * var(--paper-hit));
  padding-block-end: var(--paper-section);
}

.share-view__back {
  justify-self: start;
  padding-inline: 0;
}
</style>
