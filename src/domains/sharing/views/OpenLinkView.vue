<script setup lang="ts">
import { computed, inject, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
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
const secret = computed(() => incomingLink.value ?? route.hash.slice(1))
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

let left = false
onUnmounted(() => {
  left = true
  forgetLink()
})

function leave(): void {
  if (router.options.history.state['back']) router.back()
  else void router.replace({ name: 'trips' })
}

// A second link in the same tab changes only the part after the #.
watch(secret, () => {
  pasted.value = ''
  if (sharing) problem.value = null
})

async function open(linkSecret: string): Promise<void> {
  if (!sharing || isOpening.value) return
  isOpening.value = true
  problem.value = null
  const original = secret.value
  try {
    const result = await sharing.opener.open(linkSecret)
    // A second link or the back button can arrive before the server answers.
    if (left || secret.value !== original) return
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
    if (left || secret.value !== original) return
    console.error('The link did not open')
    problem.value = 'failed'
  } finally {
    isOpening.value = false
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
              :type="onPhone ? 'password' : 'text'"
              inputmode="url"
              autocomplete="off"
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
            @click="open(secret)"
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
