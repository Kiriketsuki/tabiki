<script setup lang="ts">
import { computed, onMounted, useTemplateRef } from 'vue'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { TripRepository } from '@/domains/trip/repositories/TripRepository'
import { useShareScreen } from '@/domains/sharing/composables/use-share-screen'
import { useMomentWords } from '@/domains/sharing/composables/use-moment-words'
import type { ShareStatus } from '@/domains/sharing/services/share-status'
import type { Sharing } from '@/domains/sharing/sharing'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { PaperButton } from '@/shared/ui/paper'
import SafeQuestion from '@/shared/ui/SafeQuestion.vue'
import { useSafeQuestion } from '@/shared/ui/use-safe-question'
import CodeLineCheck from './CodeLineCheck.vue'
import PlannerNameField from './PlannerNameField.vue'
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
  plannerName,
  savePlannerName,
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

const timeOf = useMomentWords()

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
// A ref with the name of a function calls it, and "stop" ends the link.
const stopButton =
  useTemplateRef<InstanceType<typeof PaperButton>>('stopButton')
const {
  asked: asksToStop,
  ask: askToStop,
  keep: keepLink,
  close: closeStopQuestion,
} = useSafeQuestion<true>(() => stopButton.value?.$el as HTMLElement)

async function confirmStop(): Promise<void> {
  closeStopQuestion()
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
    <header class="paper-title">
      <h1>
        Share <bdi class="tabiki-hand">{{ trip.trip.name }}</bdi>
      </h1>
    </header>
    <p class="share-panel__status" role="status">
      <FieldIcon :name="ICONS[status]" />
      <span>{{ statusText }}</span>
    </p>

    <section v-if="link" aria-labelledby="share-link-title">
      <h2 id="share-link-title">Link</h2>
      <ShareLinkBox :link="link" :is-next="status === 'published'" />
    </section>

    <section v-if="!isOver" aria-labelledby="share-content-title">
      <h2 id="share-content-title">What the group sees</h2>
      <p>
        The group always sees the days, the stops, the places, the times and the
        bookings. Tabiki does not share files yet.
      </p>
      <ShareSwitchList
        :switches="switches"
        :disabled="busy"
        @change="setSwitches"
      />
      <PlannerNameField
        v-model="plannerName"
        :disabled="busy"
        @save="savePlannerName"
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
        <PaperButton :disabled="busy" @click="dropWaiting">
          Drop the publish that waits
        </PaperButton>
      </div>
    </section>

    <section v-if="canChange && askToReplace && !isOver" role="alert">
      <h2>Another phone published a newer version</h2>
      <p>The group sees that version now. You can replace it with this trip.</p>
      <div class="share-panel__actions">
        <PaperButton :disabled="busy" @click="dropWaiting">
          Keep the newer version
        </PaperButton>
        <PaperButton
          class="share-panel__replace"
          :disabled="busy || !linesAreFine"
          @click="replaceOther"
        >
          {{ busy ? 'Please wait…' : 'Replace it with this trip' }}
        </PaperButton>
      </div>
    </section>

    <p v-if="problem" class="share-panel__problem" role="alert">
      <FieldIcon name="warning" /> <span>{{ problem }}</span>
    </p>

    <PaperButton
      v-if="canChange && !askToReplace && !isOver"
      kind="primary"
      class="share-panel__publish"
      :disabled="!canPublish"
      @click="publish"
    >
      {{
        busy ? 'Please wait…' : link ? 'Publish changes' : 'Publish the trip'
      }}
    </PaperButton>

    <section v-if="canStop && !otherPlanner" aria-labelledby="share-stop-title">
      <h2 id="share-stop-title">Stop sharing</h2>
      <SafeQuestion
        v-if="asksToStop"
        question="Stop the link?"
        note="The link then opens nothing. The app of each person deletes the trip at its next check."
        is-final
        keep-label="Keep the link"
        lose-label="Stop the link now"
        :is-busy="busy"
        @keep="keepLink"
        @lose="confirmStop"
        @keydown.esc="keepLink"
      />
      <div v-else class="share-panel__actions">
        <PaperButton ref="stopButton" :disabled="busy" @click="askToStop(true)">
          Stop sharing…
        </PaperButton>
      </div>
    </section>

    <section v-if="status === 'stopped'" aria-labelledby="share-again-title">
      <h2 id="share-again-title">Share again</h2>
      <p>The old link stays closed. Send the new link only to your group.</p>
      <div class="share-panel__actions">
        <PaperButton kind="primary" :disabled="busy" @click="newLink">
          Make a new link
        </PaperButton>
      </div>
    </section>

    <section v-if="planner" aria-labelledby="share-planner-title">
      <h2 id="share-planner-title">Your sign-in</h2>
      <p>
        You signed in as <bdi>{{ planner }}</bdi
        >. After a sign-out, this phone does not send a publish that waits.
      </p>
      <div class="share-panel__actions">
        <PaperButton :disabled="busy" @click="signOut"> Sign out </PaperButton>
      </div>
    </section>
  </div>
</template>

<style scoped>
.share-panel,
.share-panel section {
  display: grid;
  gap: var(--paper-gap);
  min-inline-size: 0;
}

.share-panel section {
  margin-block-start: var(--paper-margin);
}

/* A fold starts each new question of the planner. */
.share-panel section + section,
.share-panel__publish + section {
  padding-block-start: var(--paper-margin);
  border-block-start: var(--paper-fold);
}

.share-panel h2 {
  color: inherit;
  font: var(--paper-text);
  font-weight: 700;
}

.share-panel__status,
.share-panel__problem {
  display: flex;
  gap: var(--paper-gap);
}

.share-panel__status svg,
.share-panel__problem svg {
  flex: none;
  inline-size: var(--paper-section);
  block-size: var(--paper-section);
}

.share-panel__owner {
  font-weight: 700;
}

.share-panel__problem {
  margin-block-start: var(--paper-margin);
  color: var(--paper-pen);
  font-weight: 700;
}

.share-panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
}

.share-panel__actions button {
  padding-inline: var(--paper-margin);
}

.share-panel__publish {
  margin-block-start: var(--paper-margin);
}

/* This act takes something away from the group. */
.share-panel__replace:enabled {
  border-color: currentColor;
  color: var(--paper-pen);
  font-weight: 700;
}
</style>
