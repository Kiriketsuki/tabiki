<script setup lang="ts">
import { computed, inject, ref, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  compareWithBackup,
  hasNothingToMove,
  saveNothingToMove,
  type OwnTrips,
} from '@/app/address-move'
import { phoneOfAppWindow } from '@/app/app-window'
import { homeScreenSteps, isOnHomeScreen } from '@/app/home-screen'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import {
  backupTurns,
  lastBackup,
  lastContents,
} from '@/domains/trip-data/adapters/backup-file'
import { phoneKind } from '@/domains/today/maps-link'
import { logger } from '@/shared/logger'
import { moveSide, nameOf, newAddress } from '@/shared/new-address'

const db = inject(DB_KEY, null)
const route = useRoute()
const router = useRouter()

const side = moveSide()
const address = newAddress() ?? ''
const name = address && nameOf(address)
/** The day of a backup with a list of its trips. An older backup can lack the links. */
const backupDay = ref<string | null>(null)
const trips = shallowRef<OwnTrips | null>(null)
const isHidden = ref(side === 'new' && hasNothingToMove())
const homeScreen =
  isOnHomeScreen() ||
  phoneKind(navigator.userAgent, navigator.maxTouchPoints) !== 'iphone'
    ? []
    : homeScreenSteps(navigator)

/** Such a window keeps its own trips, so a restore there helps nobody. */
const isInAppWindow = phoneOfAppWindow(navigator) !== null

const isInSettings = computed(() => route.name === 'settings')
const changed = computed(() => trips.value?.changed.join(', ') ?? '')
const deleted = computed(() => trips.value?.deleted.join(', ') ?? '')
const state = computed(() => {
  if (!side || !trips.value || isHidden.value) return null
  if (side === 'new') {
    const isOffer =
      trips.value.count === 0 && route.name === 'trips' && !isInAppWindow
    return isOffer ? 'restore' : null
  }
  if (!isInSettings.value && route.name !== 'trips') return null
  if (trips.value.count === 0) return 'empty'
  if (!backupDay.value) return 'back-up'
  return changed.value ? 'changed' : 'ready'
})

let reads = 0
async function read(): Promise<void> {
  if (!side || !db || isHidden.value) return
  reads += 1
  const turn = reads
  try {
    const contents = lastContents()
    const day = lastBackup()
    const found = await compareWithBackup(db, contents ?? [])
    if (turn !== reads) return
    trips.value = found
    backupDay.value =
      contents && day ? new Date(day).toLocaleDateString() : null
  } catch (error) {
    logger.error('[move] Tabiki could not read the trips', error)
  }
}
// A person can edit a trip and come back to the list.
watch([() => route.name, backupTurns], () => void read(), { immediate: true })

async function openBackup(): Promise<void> {
  await router.push({ name: 'settings' })
}

function hide(): void {
  saveNothingToMove()
  isHidden.value = true
}
</script>

<template>
  <section v-if="state" class="address-move" aria-label="New address">
    <template v-if="state === 'restore'">
      <p>
        Did you use Tabiki at its old address? Make a backup there and restore
        it here.
      </p>
      <p v-if="homeScreen.length">
        On an iPhone, first put Tabiki on the home screen and open it there. The
        app on the home screen keeps its own trips.
      </p>
      <div class="address-move__actions">
        <button type="button" @click="openBackup">Restore a backup</button>
        <button type="button" @click="hide">I have no trips to move</button>
      </div>
    </template>

    <template v-else>
      <p>
        <strong>Tabiki has a new home: {{ name }}.</strong>
        {{ ' ' }}
        <template v-if="state === 'empty'">
          You have no trips of your own here.
        </template>
        <template v-else-if="state === 'back-up'">
          To take your trips along, make a backup here and restore it there.
        </template>
        <template v-else-if="state === 'ready'">
          Your backup of {{ backupDay }} has all your trips. Restore it there. A
          change that you make here stays here.
        </template>
      </p>
      <p v-if="state === 'changed'" role="alert">
        Your backup of {{ backupDay }} does not hold all of: {{ changed }}. Make
        a new backup and restore it there.
      </p>
      <p v-if="deleted">
        You deleted a trip here after your backup of {{ backupDay }}, and that
        backup still holds it: {{ deleted }}.
      </p>
      <div class="address-move__actions">
        <button
          v-if="!isInSettings && (state === 'back-up' || state === 'changed')"
          type="button"
          @click="openBackup"
        >
          Go to the backup
        </button>
        <a v-if="state !== 'back-up'" :href="address">Open {{ name }}</a>
      </div>
      <details v-if="state !== 'empty'">
        <summary>What does not move</summary>
        <ul>
          <li>Saved maps. Save them again.</li>
          <li>
            Trips from another planner. Open the link from the chat again.
          </li>
          <li>Your sign-in. Sign in again to change or stop a link.</li>
          <li>Your settings, such as the colours and your currency.</li>
          <li>
            Tabiki on the home screen. Put it there again from {{ name }}.
            Remove the old one only when all your trips are there, because the
            phone can delete them with it.
          </li>
        </ul>
      </details>
    </template>
  </section>
</template>

<style scoped>
.address-move {
  flex: none;
  position: relative;
  z-index: 10;
  display: grid;
  gap: var(--space-2);
  max-height: 60vh;
  overflow-y: auto;
  padding: calc(var(--space-3) + env(safe-area-inset-top)) var(--space-4)
    var(--space-3);
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--paper-ink);
}

.address-move p {
  margin: 0;
}

.address-move__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.address-move__actions:empty {
  display: none;
}

.address-move__actions button,
.address-move__actions a {
  display: flex;
  align-items: center;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  background: var(--color-surface);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-stamp);
  font: inherit;
  color: var(--paper-ink);
  text-decoration: none;
  cursor: pointer;
}

.address-move summary {
  display: flex;
  align-items: center;
  min-height: var(--tap-target);
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}

.address-move ul {
  margin: 0;
  padding-left: var(--space-4);
  list-style: disc;
}
</style>
