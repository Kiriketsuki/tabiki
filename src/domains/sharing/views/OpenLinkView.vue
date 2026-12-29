<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  OPEN_MESSAGES,
  secretFromPaste,
} from '@/domains/sharing/services/open-messages'
import { openContact } from '@/domains/sharing/early-contact'
import { FIRESTORE_URL } from '@/domains/sharing/services/firebase-share-store'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { isPhoneApp } from '@/shared/phone-app'
import { forgetLink, incomingLink } from '@/shared/incoming-link'
import {
  PaperButton,
  PaperField,
  PaperPage,
  PaperTitle,
} from '@/shared/ui/paper'

// The page loads nothing by itself. A chat app that makes a preview runs this page
// too, and it must not get the trip. An open way to the server asks for nothing.

const route = useRoute()
const router = useRouter()
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)

const onPhone = isPhoneApp()
const secret = computed(() => incomingLink.value?.secret ?? route.hash.slice(1))
const pasted = ref('')
const isOpening = ref(false)
const problem = ref<keyof typeof OPEN_MESSAGES | null>(
  !db ? 'no-storage' : !sharing ? 'no-server' : null,
)
const message = computed(() =>
  problem.value ? OPEN_MESSAGES[problem.value] : null,
)
const title = computed(() => {
  if (message.value) return message.value.title
  return asksForLink.value
    ? 'Open a shared trip'
    : 'Someone in your group shared a trip with you.'
})
const asksForLink = computed(() =>
  message.value ? message.value.action === 'paste' : secret.value === '',
)

onMounted(() => {
  if (sharing && secret.value && !onPhone) openContact(FIRESTORE_URL)
})

// A slow answer must never take over a second cover, even if the first
// link comes again. Only the latest choice may change this page.
let choice = 0
// A paste can repair a cut link. Retry that submission, even if a different
// draft still sits in the field behind a new cover.
let submitted: string | undefined
// The next page can still be loading when the phone brings a different
// link. Leave that one for the waiting line on the next page.
let leavingWith: typeof incomingLink.value | undefined
onUnmounted(() => {
  choice++
  if (
    leavingWith === undefined ||
    leavingWith?.secret === incomingLink.value?.secret
  )
    forgetLink()
})

function restorePaste(): boolean {
  if (!incomingLink.value?.secret || !pasted.value || asksForLink.value)
    return false
  forgetLink()
  return true
}

// The Android back button also returns to the unfinished paste.
if (onPhone) {
  onBeforeRouteLeave(() => {
    if (!isOpening.value && restorePaste()) return false
    leavingWith = incomingLink.value
  })
}

function leave(): void {
  if (restorePaste()) return
  if (router.options.history.state['back']) router.back()
  else void router.replace({ name: 'trips' })
}

// The web changes its hash. A phone can send the same link again after
// an error. A double tap during a read must leave that read alone.
watch([secret, incomingLink], ([current], [previous]) => {
  if (isOpening.value && current === previous) return
  choice++
  submitted = undefined
  isOpening.value = false
  // On the phone a new link can arrive while someone types a different one.
  if (!onPhone) pasted.value = ''
  if (sharing) problem.value = null
})

async function open(linkSecret: string): Promise<void> {
  if (!sharing || isOpening.value) return
  submitted = linkSecret
  isOpening.value = true
  problem.value = null
  const selected = ++choice
  try {
    const result = await sharing.opener.open(linkSecret)
    // A second link or the back button can arrive before the server answers.
    if (choice !== selected) return
    if (result.kind === 'problem') {
      problem.value = result.problem
      return
    }
    // This also takes the secret out of the address and out of the history.
    await router.replace({
      name: 'trip-detail',
      params: { slug: result.tripId },
    })
  } catch {
    if (choice !== selected) return
    console.error('The link did not open')
    problem.value = 'failed'
  } finally {
    if (choice === selected) isOpening.value = false
  }
}

const openPasted = () => open(secretFromPaste(pasted.value))
</script>

<template>
  <PaperPage class="open-link">
    <!-- The cover of a folded map. It says whose page this is before the trip opens. -->
    <div class="cover">
      <div class="cover__sheet">
        <header>
          <p class="cover__name tabiki-hand">Tabiki</p>
          <p>The travel plan of your group.</p>
        </header>

        <div>
          <PaperTitle :title="title" />
          <p v-if="message" role="alert">{{ message.nextStep }}</p>
          <p v-else-if="asksForLink">
            Paste the link that you got in the chat.
          </p>
        </div>

        <footer>
          <form v-if="asksForLink" @submit.prevent="openPasted">
            <PaperField
              v-model="pasted"
              label="Link to the trip"
              type="text"
              :class="{ 'private-link': onPhone }"
              inputmode="url"
              autocomplete="off"
              :autocorrect="onPhone ? 'off' : undefined"
              autocapitalize="off"
              spellcheck="false"
              required
            />
            <PaperButton type="submit" kind="primary" :busy="isOpening">
              {{ isOpening ? 'Opening…' : 'Open trip' }}
            </PaperButton>
          </form>
          <PaperButton
            v-else-if="!message || message.action === 'try-again'"
            kind="primary"
            :busy="isOpening"
            @click="open(submitted ?? secret)"
          >
            {{ isOpening ? 'Opening…' : message ? 'Try again' : 'Open trip' }}
          </PaperButton>
          <small v-if="!message">
            You need no account. Tabiki saves the trip on this phone.
          </small>
          <PaperButton v-if="onPhone" @click="leave">Not now</PaperButton>
        </footer>
      </div>
    </div>
  </PaperPage>
</template>

<style scoped>
/* Cover the paste in both phone WebViews without a password field. */
.open-link :deep(.private-link) {
  -webkit-text-security: disc;
}

.open-link :deep(main) {
  display: grid;
  padding: var(--paper-gap);
  padding-block-end: calc(var(--paper-gap) + var(--safe-bottom));
}

/* The two lines around a map also frame its cover. */
.cover {
  display: grid;
  inline-size: 100%;
  max-inline-size: calc(12 * var(--paper-hit));
  margin-inline: auto;
  padding: var(--paper-unit);
  border: var(--paper-frame);
}

.cover__sheet {
  display: grid;
  grid-template-rows: auto minmax(min-content, 1fr) auto;
  gap: var(--paper-section);
  align-items: center;
  min-inline-size: 0;
  padding: var(--paper-margin);
  border: var(--paper-line);
  border-color: var(--paper-quiet);
}

/* The name works as a mark, so it keeps its size when the text grows. */
.cover__name {
  font-size: calc(1.5 * var(--paper-hit));
  line-height: normal;
}

.cover footer,
form {
  display: grid;
  gap: var(--paper-margin);
}
</style>
