<script setup lang="ts">
import { inject, onUnmounted, ref, watch } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import type { FullTrip } from '@/domains/trip/models/persisted'
import {
  shareStatusOf,
  type ShareStatus,
} from '@/domains/sharing/services/share-status'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import FieldIcon from '@/shared/ui/FieldIcon.vue'

const props = defineProps<{ db: ISqliteAdapter; trip: FullTrip }>()

const sharing = inject(SHARING_KEY, null) ?? sharingFor(props.db)
const status = ref<ShareStatus>()

// The row shows only what this phone knows. It asks the server for nothing.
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

let latest = 0
async function read(): Promise<void> {
  if (!sharing) return
  const { trip } = props
  const mine = ++latest
  const share = await sharing.publisher.find(trip.trip.id)
  const hasChanges =
    share !== null && (await sharing.publisher.hasChanges(trip, share))
  // A slow answer for an older trip must not win.
  if (mine === latest) status.value = shareStatusOf(share, hasChanges)
}

watch(() => props.trip, read, { immediate: true })
onUnmounted(
  sharing?.publisher.onResult((tripId) => {
    if (tripId === props.trip.trip.id) void read()
  }) ?? (() => undefined),
)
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
  gap: var(--space-1) var(--space-2);
  min-height: var(--tap-target);
  margin: var(--space-3) var(--space-3) 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-rule);
  border-radius: var(--radius-card);
  background: var(--color-card);
  color: var(--color-ink);
  text-decoration: none;
}

.share-row__label {
  flex: 1 1 auto;
  font-weight: 600;
}

.share-row__state {
  font-size: var(--text-sm);
}

.share-row__state--open {
  padding: 0 var(--space-2);
  border: 1px dashed var(--color-ink);
  border-radius: var(--radius-stamp);
}
</style>
