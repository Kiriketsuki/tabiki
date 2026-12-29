<script setup lang="ts">
import { inject, onBeforeUnmount, ref, useTemplateRef } from 'vue'
import { isOtherLink, tripOfLink } from '@/domains/sharing/models/planned-share'
import { ActsClosedError } from '@/domains/sharing/services/act-gate'
import { forgetPhoneSession } from '@/domains/sharing/services/planner-session'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  deleteDatabases,
  FilesLeftError,
  PhoneFullError,
} from '@/shared/db/delete-databases'
import { isPhoneApp } from '@/shared/phone-app'
import { pendingSignInForDelete } from '@/shared/phone-choices'
import {
  deleteTraces,
  noteDelete,
  restartClean,
} from '@/shared/db/delete-traces'
import { PaperButton } from '@/shared/ui/paper'
import SafeQuestion from '@/shared/ui/SafeQuestion.vue'
import { useAsk } from '@/shared/ui/use-ask'

defineProps<{ disabled: boolean }>()

const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
/** The page stops its other work while the delete runs. */
const isWiping = defineModel<boolean>('wiping', { default: false })
const problem = ref('')
const shownSignIn = ref<string>()
const signsOut = ref(false)
const start = useTemplateRef<InstanceType<typeof PaperButton>>('start')
const { open, ask, keep, lose, signal } = useAsk(
  () => start.value?.$el as HTMLElement | undefined,
)
// A page can stay while this button goes away. Once files start to go,
// no backup can begin until the delete ends.
let erasing = false
onBeforeUnmount(() => {
  if (isWiping.value && !erasing) isWiping.value = false
})

const FIRST_QUESTION = 'Delete all trips?'
const ANSWERS = {
  isFinal: true,
  keepLabel: 'Keep my trips',
  loseLabel: 'Delete all trips',
} as const

/** Asks again when a link stays open, because nobody can stop it after the delete. */
async function askForOpenLinks(links: readonly string[] | null) {
  if (signal.aborted) return false
  if (!links || !db) {
    return ask({
      ...ANSWERS,
      question: 'Delete all trips now?',
      note: 'Tabiki could not read your shared links. If you shared a trip, your group can still open it later, and nobody can stop it.',
    })
  }
  const rows = await db.execute('SELECT id, name FROM trips')
  const names = new Map(rows.map(({ id, name }) => [id, String(name)]))
  const list = links
    .map((id) => {
      const name = names.get(tripOfLink(id)) ?? 'a deleted trip'
      return isOtherLink(id) ? `${name} (a link of a backup)` : name
    })
    .join(', ')
  return ask({
    ...ANSWERS,
    question: 'Delete all trips now?',
    note: `Tabiki could not stop the link of: ${list}. Your group can still open it, and nobody can stop it after you delete the trips. To stop it first, keep your trips, check the signal and your sign-in, and try again.`,
  })
}

async function eraseAll(): Promise<void> {
  if (signal.aborted) return
  erasing = true
  if (!isPhoneApp()) noteDelete()
  try {
    await deleteDatabases(signsOut.value ? shownSignIn.value : undefined)
  } catch (reason) {
    if (!(reason instanceof FilesLeftError)) throw reason
    console.error('Tabiki could not delete all files', reason)
    // The trips are gone, so this page must also go. A line on it would go with it.
    alert(reason.message)
  }
  if (isPhoneApp()) noteDelete()
  await deleteTraces()
  // Not before this, because only a planner with a sign-in can stop the links.
  if (signsOut.value) {
    if (isPhoneApp() && shownSignIn.value) forgetPhoneSession(shownSignIn.value)
    else sharing?.sessions.save(null)
  }
  restartClean()
}

async function wipe(): Promise<void> {
  shownSignIn.value =
    sharing?.sessions.load()?.signInId ??
    (isPhoneApp() ? pendingSignInForDelete() : undefined)
  signsOut.value = false
  // The text above the button says what goes away.
  const isSure = await ask({
    ...ANSWERS,
    question: FIRST_QUESTION,
    note: shownSignIn.value
      ? 'Your settings and your sign-in for sharing stay.'
      : 'Your settings stay.',
  })
  if (!isSure || signal.aborted) return
  isWiping.value = true
  problem.value = ''
  let haveLinksEnded = false
  try {
    if (!sharing) return await eraseAll()
    const isDeleted = await sharing.publisher.deleteAll(
      askForOpenLinks,
      (haveEnded) => {
        haveLinksEnded = haveEnded
        return eraseAll()
      },
      signal,
    )
    if (!isDeleted) isWiping.value = false
  } catch (reason) {
    erasing = false
    console.error('Tabiki could not delete all trips', reason)
    const advice =
      reason instanceof PhoneFullError ? reason.message : 'Try again.'
    problem.value =
      reason instanceof ActsClosedError
        ? reason.message
        : `Tabiki could not delete the trips. ${haveLinksEnded ? 'Your group can no longer open the links that you shared. ' : ''}${advice}`
    isWiping.value = false
  }
}
</script>

<template>
  <p>
    Deletes all trips, bookings and files on this device. Tabiki stops your
    links for a group first, and asks you again if one stays open. Save a backup
    first.
  </p>
  <SafeQuestion
    v-if="open"
    :key="open.words.question"
    v-bind="open.words"
    @keep="keep"
    @lose="lose"
    @keydown.esc="keep"
  >
    <label
      v-if="shownSignIn && open.words.question === FIRST_QUESTION"
      class="paper-check"
    >
      <input v-model="signsOut" type="checkbox" />
      Sign out of sharing too
    </label>
  </SafeQuestion>
  <PaperButton
    v-else
    ref="start"
    class="delete-all"
    :disabled="isWiping || disabled"
    @click="wipe"
  >
    {{ isWiping ? 'Deleting…' : 'Delete all trips' }}
  </PaperButton>
  <p v-if="problem" role="alert">{{ problem }}</p>
</template>

<style scoped>
.delete-all:enabled {
  border-color: var(--paper-pen);
  color: var(--paper-pen);
}
</style>
