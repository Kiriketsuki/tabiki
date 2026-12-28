<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useShareScreen } from '@/domains/sharing/composables/use-share-screen'
import type { ShareStatus } from '@/domains/sharing/services/share-status'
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
  loaded,
  busy,
  problem,
  status,
  switches,
  codeLines,
  accepted,
  link,
  planner,
  publishedAt,
  canStop,
  otherPlanner,
  canDrop,
  askToReplace,
  load,
  publish,
  stop,
  replaceOther,
  dropWaiting,
  newLink,
  setSwitches,
  signIn,
  signOut,
} = useShareScreen(props.slug, props.sharing, (id) =>
  trips.findWithEverything(id),
)

const ICONS: Readonly<Record<ShareStatus, string>> = {
  'not-shared': 'pin',
  published: 'check',
  changed: 'pending',
  'from-other': 'pending',
  unsure: 'warning',
  unchecked: 'warning',
  waiting: 'offline',
  stopping: 'warning',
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
  const at = publishedAt.value
  const published = at ? `Published ${timeOf(at)}.` : ''
  switch (status.value) {
    case 'not-shared':
      return 'Only you can see this trip.'
    case 'published':
      return `${published} The trip has no changes since then.`
    case 'changed':
      return `${published} Not published yet: your changes since then.`
    case 'from-other':
      return 'Another phone published the last version. This phone does not know what it holds.'
    case 'unsure':
      if (otherPlanner.value) {
        return `The server did not confirm the last publish of ${otherPlanner.value}.`
      }
      return 'The server did not confirm your last publish. The group can already see it. Publish again to be sure.'
    case 'unchecked':
      return 'This link came back from a backup. Tabiki asks the server if it is still open. That needs a signal.'
    case 'waiting':
      return `${published} The server did not confirm your last publish yet.`.trim()
    case 'stopping':
      if (!planner.value) {
        return 'Sign in to stop the link. The group can still open the trip.'
      }
      return 'Not stopped yet. The group can still open the trip. Tabiki tries again by itself when the phone has a signal.'
    default:
      return 'You stopped this link. It opens nothing now. The app of each person deletes the trip at its next check.'
  }
})

// A link that the planner stopped, or wants to stop, has nothing more to set.
const isOver = computed(
  () => status.value === 'stopping' || status.value === 'stopped',
)
const asksToStop = ref(false)

async function confirmStop(): Promise<void> {
  asksToStop.value = false
  await stop()
}

/** Nothing goes out before the planner looked at the lines. */
const linesAreFine = computed(
  () => codeLines.value.length === 0 || accepted.value,
)
const canChange = computed(
  () => planner.value !== null && otherPlanner.value === null,
)
const canPublish = computed(
  () => !busy.value && status.value !== 'published' && linesAreFine.value,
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

    <section v-if="!isOver" aria-labelledby="share-content-title">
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

    <section
      v-if="!isOver && codeLines.length > 0"
      aria-labelledby="share-codes-title"
    >
      <h2 id="share-codes-title">Check these lines</h2>
      <CodeLineCheck v-model="accepted" :lines="codeLines" />
    </section>

    <section
      v-if="!canChange && status !== 'stopped'"
      aria-labelledby="share-sign-in-title"
    >
      <h2 id="share-sign-in-title">
        {{
          status === 'stopping'
            ? 'Sign in to stop the link'
            : 'Sign in to publish'
        }}
      </h2>
      <p v-if="otherPlanner" class="share-panel__owner" role="alert">
        This link belongs to {{ otherPlanner }}. Only this person can publish or
        stop it.
      </p>
      <PlannerSignIn :busy="busy" @submit="signIn" />
      <div v-if="canDrop" class="share-panel__actions">
        <button type="button" :disabled="busy" @click="dropWaiting">
          Drop the publish that waits
        </button>
      </div>
    </section>

    <section
      v-if="canChange && askToReplace && !isOver"
      class="share-panel__question"
      role="alert"
    >
      <h2>Another phone published a newer version</h2>
      <p>The group sees that version now. You can replace it with this trip.</p>
      <div class="share-panel__actions">
        <button type="button" :disabled="busy" @click="dropWaiting">
          Keep the newer version
        </button>
        <button
          type="button"
          class="share-panel__replace"
          :disabled="busy || !linesAreFine"
          @click="replaceOther"
        >
          {{ busy ? 'Please wait…' : 'Replace it with this trip' }}
        </button>
      </div>
    </section>

    <p v-if="problem" class="share-panel__problem" role="alert">
      <FieldIcon name="warning" /> <span>{{ problem }}</span>
    </p>

    <button
      v-if="canChange && !askToReplace && !isOver"
      type="button"
      class="share-panel__publish"
      :disabled="!canPublish"
      @click="publish"
    >
      {{
        busy ? 'Please wait…' : link ? 'Publish changes' : 'Publish the trip'
      }}
    </button>

    <section v-if="canStop && !otherPlanner" aria-labelledby="share-stop-title">
      <h2 id="share-stop-title">Stop sharing</h2>
      <template v-if="asksToStop">
        <p>
          The link then opens nothing, and you cannot start it again. The app of
          each person deletes the trip at its next check.
        </p>
        <div class="share-panel__actions">
          <button type="button" :disabled="busy" @click="asksToStop = false">
            Keep the link
          </button>
          <button
            type="button"
            class="share-panel__replace"
            :disabled="busy"
            @click="confirmStop"
          >
            Stop the link now
          </button>
        </div>
      </template>
      <div v-else class="share-panel__actions">
        <button type="button" :disabled="busy" @click="asksToStop = true">
          Stop sharing…
        </button>
      </div>
    </section>

    <section v-if="status === 'stopped'" aria-labelledby="share-again-title">
      <h2 id="share-again-title">Share again</h2>
      <p>The old link stays closed. Send the new link only to your group.</p>
      <div class="share-panel__actions">
        <button type="button" :disabled="busy" @click="newLink">
          Make a new link
        </button>
      </div>
    </section>

    <section v-if="planner" aria-labelledby="share-planner-title">
      <h2 id="share-planner-title">Your sign-in</h2>
      <p class="share-panel__planner">
        You signed in as <bdi>{{ planner }}</bdi
        >. After a sign-out, this phone does not send a publish that waits.
      </p>
      <div class="share-panel__actions">
        <button type="button" :disabled="busy" @click="signOut">
          Sign out
        </button>
      </div>
    </section>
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

.share-panel__planner {
  overflow-wrap: anywhere;
}

.share-panel__owner {
  margin-bottom: var(--space-3);
  font-weight: 600;
  overflow-wrap: anywhere;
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
