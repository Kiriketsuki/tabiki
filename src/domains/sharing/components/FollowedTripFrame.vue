<script setup lang="ts">
import { ref } from 'vue'
import { isOnHomeScreen, isSafariOnPhone } from '@/app/home-screen'
import AppWindowHint from '@/domains/sharing/components/AppWindowHint.vue'
import { linkFor } from '@/domains/sharing/link-address'
import { PaperFold } from '@/shared/ui/paper'

/**
 * What a person sees of the bar of a shared trip. It is light, so the page shows it at
 * once, without its words. The part that knows the trip comes later on a slow signal, and
 * the days must not move then.
 */
withDefaults(
  defineProps<{
    tripId: string
    /** Without it, the bar only keeps its room. */
    linkSecret?: string
    times?: string
    answer?: string
    copied?: string
    canCheck?: boolean
    isChecking?: boolean
  }>(),
  {
    linkSecret: undefined,
    times: '',
    answer: '',
    copied: '',
    canCheck: true,
    isChecking: false,
  },
)
const emit = defineEmits<{ check: []; copy: [] }>()

const USUAL_TIMES = 'Published Wed 28 Dec, 22:10. Checked 22:10.'
const HIDDEN_KEY = 'tabiki:home-screen-hint-hidden'

// Safari and an app on the home screen do not share their data, and Safari deletes
// the data of a page after some weeks without a visit (#538).
const showsSteps = ref(
  isSafariOnPhone(navigator) && !isOnHomeScreen() && !isHidden(),
)

function isHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) !== null
  } catch {
    return false
  }
}

function hideSteps(): void {
  showsSteps.value = false
  try {
    localStorage.setItem(HIDDEN_KEY, '1')
  } catch {
    // Without storage, the steps come back at the next visit.
  }
}
</script>

<template>
  <section
    class="followed-row"
    :class="{ 'followed-row--coming': linkSecret === undefined }"
    aria-label="Shared trip"
  >
    <div class="followed-row__top">
      <span class="followed-row__times" :data-room="USUAL_TIMES">
        <span>{{ times }}</span>
      </span>
      <span class="followed-row__actions">
        <button
          v-if="canCheck"
          type="button"
          :disabled="isChecking"
          @click="emit('check')"
        >
          {{ isChecking ? 'Checking…' : 'Check now' }}
        </button>
        <button type="button" @click="emit('copy')">
          <span aria-live="polite">{{ copied || 'Copy link' }}</span>
        </button>
      </span>
    </div>
    <p role="status" class="followed-row__answer">{{ answer }}</p>
    <AppWindowHint :trip-id="tripId" :link="linkFor(linkSecret ?? '')" />
    <PaperFold
      v-if="showsSteps"
      class="followed-row__steps"
      label="Keep this trip for flight mode"
    >
      <ol>
        <li>Tap <strong>Copy link</strong> above.</li>
        <li>
          In Safari, tap the share button and then
          <strong>Add to Home Screen</strong>. If you do not see them, look
          behind the three dots and behind <strong>View More</strong>.
        </li>
        <li>
          Open Tabiki from your home screen, tap
          <strong>Open a shared trip</strong> and paste the link.
        </li>
      </ol>
      <button type="button" @click="hideSteps">Hide these steps</button>
    </PaperFold>
  </section>
</template>

<style scoped>
.followed-row {
  margin-inline: var(--paper-margin);
  border-block-end: var(--paper-line);
  color: var(--paper-ink);
}

.followed-row__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0 var(--paper-gap);
}

/* The usual words keep their room, so the days below stay when the real ones come. */
.followed-row__times {
  display: grid;
  font: var(--paper-small);
  color: var(--paper-quiet);
}

.followed-row__times::before {
  content: attr(data-room);
  visibility: hidden;
}

.followed-row__times > *,
.followed-row__times::before {
  grid-area: 1 / 1;
}

.followed-row--coming {
  visibility: hidden;
}

.followed-row__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--paper-margin);
}

.followed-row__answer:not(:empty) {
  padding-block-end: var(--paper-gap);
}

.followed-row button {
  min-block-size: var(--paper-hit);
  color: inherit;
  text-decoration: underline;
  text-underline-offset: var(--paper-unit);
  cursor: pointer;
}

.followed-row__steps ol {
  display: grid;
  gap: var(--paper-unit);
  padding-inline-start: var(--paper-section);
  list-style: decimal;
}
</style>
