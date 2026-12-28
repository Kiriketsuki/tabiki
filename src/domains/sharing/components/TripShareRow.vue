<script setup lang="ts">
import { inject } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import { useShareStatus } from '@/domains/sharing/composables/use-share-status'
import type { ShareStatus } from '@/domains/sharing/services/share-status'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

const props = defineProps<{ db: ISqliteAdapter; trip: FullTrip }>()

const sharing = inject(SHARING_KEY, null) ?? sharingFor(props.db)
const { status } = useShareStatus(sharing, () => props.trip)

const TEXTS: Readonly<Record<ShareStatus, string>> = {
  'not-shared': 'Only you can see it',
  published: 'Published',
  changed: 'Not published yet',
  'from-other': 'Another phone published',
  unsure: 'Not confirmed yet',
  unchecked: 'Not checked yet',
  waiting: 'Not confirmed yet',
  stopping: 'Not stopped yet',
  stopped: 'Link stopped',
}
</script>

<template>
  <router-link
    v-if="sharing && status"
    class="share-row"
    :to="{ name: 'share', params: { slug: trip.trip.slug } }"
  >
    <FieldIcon name="upload" />
    <span class="share-row__label">Share with your group</span>
    <span
      class="share-row__state"
      :class="{ 'share-row__state--open': status !== 'published' }"
    >
      {{ TEXTS[status] }}
    </span>
  </router-link>
</template>

<style scoped>
.share-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--paper-unit) var(--paper-gap);
  min-block-size: var(--paper-hit);
  margin-inline: var(--paper-margin);
  border-block-end: var(--paper-line);
  color: var(--paper-ink);
  text-decoration: none;
}

/* The same sign as "Add day", so both words start in one column. */
.share-row > svg {
  width: var(--paper-section);
  height: var(--paper-section);
}

.share-row__label {
  flex: 1 1 auto;
}

.share-row__state {
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.share-row__state--open {
  color: var(--paper-ink);
  font-weight: 700;
}
</style>
