<script setup lang="ts">
import { computed, onUnmounted, shallowRef, useTemplateRef, watch } from 'vue'
import {
  ShareRepository,
  type OtherLink,
} from '@/domains/sharing/repositories/ShareRepository'
import type { PublishResult } from '@/domains/sharing/services/publish-service'
import type { Sharing } from '@/domains/sharing/sharing'
import type { ISqliteAdapter } from '@/shared/db/SqliteAdapter'
import { PaperButton } from '@/shared/ui/paper'
import SafeQuestion from '@/shared/ui/SafeQuestion.vue'
import { useAsk } from '@/shared/ui/use-ask'

const props = defineProps<{
  db: ISqliteAdapter
  sharing: Sharing
  /** Counts the restores, because each one can bring other links. */
  restores: number
}>()

const links = shallowRef<readonly OtherLink[]>([])
const open = computed(() => links.value.filter((link) => !link.isStopping))
const stopping = computed(() => links.value.filter((link) => link.isStopping))
const isBusy = shallowRef(false)
const first = useTemplateRef<InstanceType<typeof PaperButton>>('first')
const {
  open: question,
  ask,
  keep,
  lose,
} = useAsk(() => first.value?.$el as HTMLElement | undefined)
const answer = shallowRef('')

let latest = 0
async function read(): Promise<void> {
  const mine = ++latest
  try {
    const found = await new ShareRepository(props.db).findOtherLinks()
    if (mine === latest) links.value = found
  } catch (error) {
    console.error('Tabiki could not read the links of a backup', error)
  }
}
watch(
  () => props.restores,
  () => {
    answer.value = ''
    void read()
  },
  { immediate: true },
)
const { publisher, windows } = props.sharing
const stops = [
  publisher.onResult(() => void read()),
  windows.listen(() => void read()),
]
onUnmounted(() => stops.forEach((stop) => stop()))

const namesOf = (rows: readonly OtherLink[]): string =>
  rows.map(({ tripName }) => tripName).join(', ')

function describe(results: readonly PublishResult[]): string {
  const problem = results.find(
    ({ kind }) => kind !== 'stopped' && kind !== 'replaced',
  )
  switch (problem?.kind) {
    case undefined:
      return results.some(({ kind }) => kind === 'replaced')
        ? 'Another window changed this list, so Tabiki stopped only the links that were still in it.'
        : 'Nobody can open these links now.'
    case 'sign-in-needed':
    case 'not-a-planner':
      return 'Not stopped yet. Open a trip, tap "Share with your group" and sign in. Then Tabiki stops the links by itself.'
    case 'other-planner':
      return `Not stopped yet. The link belongs to ${problem.email}. Sign in with that address and try again.`
    default:
      return 'Not stopped yet. Tabiki tries again by itself when the phone has a signal.'
  }
}

async function run(work: () => Promise<string>): Promise<void> {
  if (isBusy.value) return
  isBusy.value = true
  try {
    answer.value = await work()
  } catch (error) {
    console.error('Tabiki could not change a link of a backup', error)
    answer.value = 'Tabiki could not change the links. Try again.'
  } finally {
    isBusy.value = false
    await read()
  }
}

async function stopAll(): Promise<void> {
  const chosen = open.value
  const isSure = await ask({
    question: 'Stop these links?',
    note: `${namesOf(chosen)}. Nobody can open them after that. An old phone that still shares the trip with this link loses the link too. The links that your trips on this device use stay.`,
    isFinal: true,
    keepLabel: 'Keep the links',
    loseLabel: 'Stop the links',
  })
  if (!isSure) return
  await run(async () => {
    const results: PublishResult[] = []
    for (const { id } of chosen) results.push(await publisher.endOtherLink(id))
    return describe(results)
  })
}

async function leaveAll(): Promise<void> {
  const chosen = open.value
  const isSure = await ask({
    question: 'Let these links stay open?',
    note: `${namesOf(chosen)}. A person with such a link can still open the trip, and this device forgets the link. To stop it later, you need the backup again.`,
    keepLabel: 'Decide later',
    loseLabel: 'Let them stay open',
  })
  if (!isSure) return
  await run(async () => {
    for (const { id } of chosen) await publisher.leaveOtherLink(id)
    return ''
  })
}
</script>

<template>
  <div v-if="links.length || answer" class="other-links" role="alert">
    <template v-if="open.length">
      The backup holds one more link for these trips, and it is not the link
      that this device uses. Your group can possibly still open it.
      <ul>
        <li v-for="{ id, tripName } in open" :key="id">
          <bdi>{{ tripName }}</bdi>
        </li>
      </ul>
      <SafeQuestion
        v-if="question"
        v-bind="question.words"
        @keep="keep"
        @lose="lose"
        @keydown.esc="keep"
      />
      <template v-else>
        <PaperButton ref="first" :disabled="isBusy" @click="stopAll">
          {{ isBusy ? 'One moment…' : 'Stop the links of the backup' }}
        </PaperButton>
        <PaperButton :disabled="isBusy" @click="leaveAll">
          Let them stay open
        </PaperButton>
      </template>
    </template>
    <p v-if="answer">{{ answer }}</p>
    <p v-else-if="stopping.length">
      Tabiki still stops the link of a backup for: {{ namesOf(stopping) }}. This
      needs a signal and your sign-in.
    </p>
  </div>
</template>

<style scoped>
.other-links {
  display: grid;
  gap: var(--paper-gap);
}
</style>
