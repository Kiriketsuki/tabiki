<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import {
  useShareScreen,
  type ShareStatus,
} from '@/domains/sharing/composables/use-share-screen'
import type { Sharing } from '@/domains/sharing/sharing'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import CodeLineCheck from './CodeLineCheck.vue'
import PlannerSignIn from './PlannerSignIn.vue'
import ShareLinkBox from './ShareLinkBox.vue'
import ShareSwitchList from './ShareSwitchList.vue'

const props = defineProps<{
  db: ISqliteAdapter
  sharing: Sharing
  slug: string
}>()

const trips = new TripRepository(props.db)
const {
  trip,
  share,
  loaded,
  busy,
  problem,
  status,
  switches,
  codeLines,
  link,
  signedIn,
  askToReplace,
  load,
  publish,
  replaceOther,
  keepOther,
  setSwitches,
  signIn,
} = useShareScreen(props.slug, props.sharing, (id) =>
  trips.findWithEverything(id),
)

const accepted = ref(false)
// A new line needs a new look.
watch(codeLines, () => {
  accepted.value = false
})

const ICONS: Readonly<Record<ShareStatus, string>> = {
  'not-shared': 'pin',
  published: 'check',
  changed: 'pending',
  waiting: 'offline',
  stopped: 'close',
}

function timeOf(iso: string): string {
  const time = new Date(iso)
  const isToday = time.toDateString() === new Date().toDateString()
  return time.toLocaleString(undefined, {
    ...(isToday ? {} : { day: 'numeric', month: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  })
}

const statusText = computed(() => {
  const at = share.value?.published?.at
  const published = at ? `Published ${timeOf(at)}.` : ''
  switch (status.value) {
    case 'not-shared':
      return 'Only you can see this trip.'
    case 'published':
      return `${published} The group can see the latest version.`
    case 'changed':
      return `${published} Not published yet: your changes since then.`
    case 'waiting':
      return `${published} Your last publish did not reach the server yet.`.trim()
    default:
      return 'You stopped this link.'
  }
})

const canPublish = computed(
  () =>
    signedIn.value &&
    !busy.value &&
    status.value !== 'published' &&
    status.value !== 'stopped' &&
    (codeLines.value.length === 0 || accepted.value),
)

onMounted(load)
</script>

<template>
  <p v-if="!loaded" role="status">Loading…</p>
  <p v-else-if="!trip" role="alert">Tabiki cannot find this trip.</p>
  <div v-else class="share-panel">
    <h1>
      Share <bdi>{{ trip.trip.name }}</bdi>
    </h1>
    <p class="share-panel__status" role="status">
      <FieldIcon :name="ICONS[status]" />
      <span>{{ statusText }}</span>
    </p>

    <section v-if="link" aria-labelledby="share-link-title">
      <h2 id="share-link-title">Link</h2>
      <ShareLinkBox :link="link" />
    </section>

    <section aria-labelledby="share-content-title">
      <h2 id="share-content-title">What the group sees</h2>
      <p>
        The group always sees the days, the stops, the places, the times and the
        bookings. Tabiki does not share files yet.
      </p>
      <ShareSwitchList
        class="share-panel__switches"
        :switches="switches"
        :disabled="busy"
        @change="setSwitches"
      />
    </section>

    <section v-if="codeLines.length > 0" aria-labelledby="share-codes-title">
      <h2 id="share-codes-title">Check these lines</h2>
      <CodeLineCheck v-model="accepted" :lines="codeLines" />
    </section>

    <section v-if="!signedIn" aria-labelledby="share-sign-in-title">
      <h2 id="share-sign-in-title">Sign in to publish</h2>
      <PlannerSignIn :busy="busy" @submit="signIn" />
    </section>

    <section v-if="askToReplace" class="share-panel__question" role="alert">
      <h2>Another phone published a newer version</h2>
      <p>The group sees that version now. You can replace it with this trip.</p>
      <div class="share-panel__actions">
        <button type="button" :disabled="busy" @click="keepOther">
          Keep the newer version
        </button>
        <button
          type="button"
          class="share-panel__replace"
          :disabled="busy"
          @click="replaceOther"
        >
          Replace it with this trip
        </button>
      </div>
    </section>

    <p v-if="problem" class="share-panel__problem" role="alert">
      <FieldIcon name="warning" /> <span>{{ problem }}</span>
    </p>

    <button
      v-if="signedIn && !askToReplace && status !== 'stopped'"
      type="button"
      class="share-panel__publish"
      :disabled="!canPublish"
      @click="publish"
    >
      {{
        busy
          ? 'Please wait…'
          : status === 'not-shared'
            ? 'Publish the trip'
            : 'Publish changes'
      }}
    </button>
  </div>
</template>

<style scoped>
.share-panel h1 {
  margin: var(--space-3) 0;
  font-size: var(--text-3xl);
  overflow-wrap: anywhere;
}

.share-panel h2 {
  margin-bottom: var(--space-2);
  font-size: var(--text-xl);
}

.share-panel section {
  margin-top: var(--space-8);
}

.share-panel__status,
.share-panel__problem {
  display: flex;
  gap: var(--space-2);
}

.share-panel__status svg,
.share-panel__problem svg {
  margin-top: 0.3em;
}

.share-panel__switches {
  margin-top: var(--space-4);
}

.share-panel__question {
  padding: var(--space-4);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-card);
  background: var(--color-card);
}

.share-panel__problem {
  margin-top: var(--space-6);
  color: var(--color-accent-danger);
  font-weight: 600;
}

.share-panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-4);
}

.share-panel__actions button,
.share-panel__publish {
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.share-panel__publish {
  width: 100%;
  margin-top: var(--space-6);
  background: var(--color-ink);
  color: var(--color-surface);
}

.share-panel__actions .share-panel__replace {
  border-color: var(--color-accent-danger);
  background: var(--color-accent-danger);
  color: var(--color-on-accent);
}

.share-panel button:disabled {
  opacity: 0.55;
  cursor: default;
}
</style>
