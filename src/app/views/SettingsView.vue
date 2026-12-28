<script setup lang="ts">
import {
  areTripsKept,
  askAgainToKeepTrips,
  askToKeepTrips,
  canKeepTrips,
} from '@/shared/db/persistent-storage'
import { deleteDatabases } from '@/shared/db/delete-databases'
import { storageAdvice } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { inject, ref, shallowRef, onBeforeUnmount } from 'vue'
import RestoreDialog from '@/domains/trip-data/components/RestoreDialog.vue'
import type { RestoreQuestion } from '@/domains/trip-data/services/backup-comparison'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import OtherLinks from '@/domains/sharing/components/OtherLinks.vue'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import {
  backupDue,
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { isOtherLink, tripOfLink } from '@/domains/sharing/models/planned-share'
import { ActsClosedError } from '@/domains/sharing/services/act-gate'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import AmbientContour from '@/shared/ui/AmbientContour.vue'
import DashedDivider from '@/shared/ui/DashedDivider.vue'
import { appCopy } from '@/app/app-copy'
import { homeScreenSteps, isOnHomeScreen } from '@/app/home-screen'
import TestDaySetting from '@/domains/today/components/TestDaySetting.vue'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import CurrencyPicker from '@/domains/budget/components/CurrencyPicker.vue'
import type { ThemeChoice } from '@/shared/theme/useThemeStore'

const version = import.meta.env.VITE_APP_VERSION || 'local build'
const theme = useThemeStore()
const prefs = usePreferencesStore()
const wiping = ref(false)
const wipeError = ref('')
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
const picker = ref<HTMLInputElement>()
const busy = ref<'save' | 'restore' | null>(null)
const last = ref(lastBackup())
const homeScreen = isOnHomeScreen() ? [] : homeScreenSteps(navigator)
const kept = ref(true)
const keeping = ref<'waiting' | 'refused' | null>(null)

async function readKept() {
  kept.value = !canKeepTrips() || (await areTripsKept())
}
void readKept()

async function keepTrips() {
  keeping.value = 'waiting'
  const allowed = await askAgainToKeepTrips()
  kept.value = allowed
  keeping.value = allowed ? null : 'refused'
}
const message = ref('')
const error = ref('')
const skipped = ref<string[]>([])
/** The list of the other links reads again after each restore. */
const restores = ref(0)
const testDay = useTestDayStore()
/** The last backup or restore stopped because of a test day. */
const isTestDayOpen = ref(false)

function endTestDay(): void {
  isTestDayOpen.value = false
  error.value = ''
  testDay.endAndAsk()
}
const skippedTrips = ref<string[]>([])

async function backUp() {
  if (!db || busy.value) return
  busy.value = 'save'
  skippedTrips.value = []
  skipped.value = []
  error.value = message.value = ''
  isTestDayOpen.value = false
  try {
    const archive = await new BackupService(db).create(
      (name) => skipped.value.push(name),
      (name) => skippedTrips.value.push(name),
    )
    const result = await saveBackup(archive)
    last.value = lastBackup()
    message.value =
      result === 'download'
        ? 'Check your downloads for the ZIP file.'
        : result === 'shared'
          ? 'You shared the backup.'
          : 'You cancelled the backup.'
  } catch (reason) {
    isTestDayOpen.value = reason instanceof TestDayOpenError
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError || reason instanceof TestDayOpenError
        ? reason.message
        : 'Tabiki could not save a complete backup. Check your files and free space, then try again.')
  } finally {
    busy.value = null
  }
}

const pending = shallowRef<{
  question: RestoreQuestion
  resolve: (replace: boolean) => void
  cancel: () => void
}>()
let closed = false
onBeforeUnmount(() => {
  closed = true
  pending.value?.cancel()
})

function ask(question: RestoreQuestion) {
  return new Promise<boolean>((resolve, reject) => {
    const cancel = () => reject(new Error('Settings closed during restore.'))
    if (closed) return cancel()
    pending.value = { question, resolve, cancel }
  })
}

function answer(replace: boolean) {
  // Unmount before the next question so focus and scroll start fresh.
  const current = pending.value
  pending.value = undefined
  current?.resolve(replace)
}

async function restore() {
  const file = picker.value?.files?.[0]
  if (!db || !file || busy.value) return
  busy.value = 'restore'
  skippedTrips.value = []
  skipped.value = []
  error.value = message.value = ''
  isTestDayOpen.value = false
  try {
    const count = await new BackupService(db).restore(
      new Uint8Array(await file.arrayBuffer()),
      ask,
      (name) => skipped.value.push(name),
    )
    if (count === 'identical') {
      message.value = 'Your trips already match this backup.'
      return
    }
    if (count) void askToKeepTrips().then(readKept)
    message.value =
      count === 1
        ? 'Tabiki restored one trip.'
        : count
          ? `Tabiki restored ${count} trips.`
          : 'Tabiki restored no trips.'
  } catch (reason) {
    isTestDayOpen.value = reason instanceof TestDayOpenError
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError || reason instanceof TestDayOpenError
        ? reason.message
        : 'Tabiki could not restore the backup. Check the ZIP file and free space, then try again.')
  } finally {
    if (picker.value) picker.value.value = ''
    restores.value += 1
    busy.value = null
  }
}

/** Asks again when a link stays open, because nobody can stop it after the delete. */
async function askForOpenLinks(open: readonly string[] | null) {
  if (!open || !db) {
    return confirm(
      'Tabiki could not read your shared links. If you shared a trip, your group can still open it later, and nobody can stop it. Delete all trips now?',
    )
  }
  const rows = await db.execute('SELECT id, name FROM trips')
  const names = new Map(rows.map(({ id, name }) => [id, String(name)]))
  const list = open
    .map((id) => {
      const name = names.get(tripOfLink(id)) ?? 'a deleted trip'
      return isOtherLink(id) ? `${name} (a link of a backup)` : name
    })
    .join(', ')
  return confirm(
    `Tabiki could not stop the link of: ${list}. Your group can still open it, and nobody can stop it after you delete the trips. To stop it first, tap Cancel, check the signal and your sign-in, and try again. Delete all trips now?`,
  )
}

async function eraseAll(): Promise<void> {
  await deleteDatabases()
  window.location.reload()
}

async function wipeDatabase(): Promise<void> {
  if (
    !confirm(
      'Delete all trips, bookings and files on this device? You cannot get them back without a backup. Each link for a group ends too.',
    )
  )
    return
  wiping.value = true
  wipeError.value = ''
  try {
    if (!sharing) return await eraseAll()
    const isDeleted = await sharing.publisher.deleteAll(
      askForOpenLinks,
      eraseAll,
    )
    if (!isDeleted) wiping.value = false
  } catch (reason) {
    console.error('Tabiki could not delete all trips', reason)
    wipeError.value =
      reason instanceof ActsClosedError
        ? reason.message
        : 'Tabiki could not delete the trips. Try again.'
    wiping.value = false
  }
}

const APP_COPY_TEXT = {
  none: 'This browser cannot keep Tabiki for use without a signal. A private window is one possible reason.',
  saving:
    'Tabiki saves itself on this device. Keep it open and stay online for a moment.',
  saved: 'Tabiki works without a signal on this device.',
} as const

const themeOptions: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Like the phone' },
]

const guidedPlanningOptions = [
  { value: true, label: 'On' },
  { value: false, label: 'Off' },
]
</script>

<template>
  <div class="settings">
    <RestoreDialog
      v-if="pending"
      :question="pending.question"
      @answer="answer"
    />
    <AmbientContour corner="bottom-right" size="220px" :opacity="0.45" />
    <AmbientContour corner="top-left" size="160px" :opacity="0.35" />
    <h1 class="settings__title">Settings</h1>
    <DashedDivider variant="waved" />

    <section class="settings__section" aria-labelledby="backup-title">
      <h2 id="backup-title" class="settings__section-title">Backup</h2>
      <p class="settings__hint">
        Save all trips, bookings, budgets and files in one ZIP file. It also
        holds your booking codes, the links that you shared and the email
        address of your sign-in. A person with the file can open your shared
        trips, also later versions, until you stop the link. Keep it private.
      </p>
      <div class="settings__backup">
        <button :disabled="!db || !!busy || wiping" @click="backUp">
          <FieldIcon name="download" />
          {{ busy === 'save' ? 'Saving…' : 'Back up everything' }}
        </button>
        <button :disabled="!db || !!busy || wiping" @click="picker?.click()">
          <FieldIcon name="upload" />
          {{ busy === 'restore' ? 'Restoring…' : 'Restore' }}
        </button>
        <input
          ref="picker"
          hidden
          type="file"
          accept=".zip,application/zip"
          aria-label="Choose a backup"
          @change="restore"
        />
      </div>
      <p v-if="!db" role="alert">Storage is unavailable. Reload Tabiki.</p>
      <p v-else class="settings__hint">
        {{
          last
            ? 'Last backup on this device: ' +
              new Date(last).toLocaleDateString()
            : 'No backup on this device yet.'
        }}
        <strong v-if="backupDue(last)">Save a new backup this week.</strong>
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
      <button
        v-if="isTestDayOpen"
        type="button"
        class="settings__keep"
        @click="endTestDay"
      >
        End the test day
      </button>
      <div v-if="skippedTrips.length" role="alert" class="settings__skipped">
        Tabiki could not back up these trips.
        <ul>
          <li v-for="(name, index) in skippedTrips" :key="index">{{ name }}</li>
        </ul>
      </div>
      <div v-if="skipped.length" role="alert" class="settings__skipped">
        Tabiki could not copy these files.
        <ul>
          <li v-for="(name, index) in skipped" :key="index">{{ name }}</li>
        </ul>
      </div>
      <OtherLinks
        v-if="db && sharing"
        :db="db"
        :sharing="sharing"
        :restores="restores"
      />
      <p aria-live="polite" :role="message ? 'status' : undefined">
        {{ message }}
      </p>
      <template v-if="!kept">
        <p class="settings__hint">
          This browser can delete your trips when the device has no more space.
        </p>
        <button
          type="button"
          class="settings__keep"
          :disabled="keeping === 'waiting'"
          @click="keepTrips"
        >
          Keep my trips on this device
        </button>
      </template>
      <p v-if="keeping" class="settings__hint" role="status">
        {{
          keeping === 'waiting'
            ? 'Answer the question of your browser.'
            : 'The browser does not promise to keep your trips. Save a backup.'
        }}
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Colours</h2>
      <div class="settings__segmented" role="group" aria-label="Colours">
        <button
          v-for="option in themeOptions"
          :key="option.value"
          class="settings__segment"
          :class="{
            'settings__segment--active': theme.currentTheme === option.value,
          }"
          @click="theme.setTheme(option.value)"
        >
          <FieldIcon :name="option.value === 'dark' ? 'rest' : option.value" />
          {{ option.label }}
        </button>
      </div>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Tips for the first trip</h2>
      <div
        class="settings__segmented"
        role="group"
        aria-label="Tips for the first trip"
      >
        <button
          v-for="option in guidedPlanningOptions"
          :key="String(option.value)"
          class="settings__segment"
          :class="{
            'settings__segment--active':
              prefs.guidedPlanningEnabled === option.value,
          }"
          @click="prefs.setGuidedPlanningEnabled(option.value)"
        >
          <FieldIcon :name="option.value ? 'check' : 'close'" />
          {{ option.label }}
        </button>
      </div>
      <p class="settings__hint">
        Shows the tips again that help you to plan your first trip.
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">New trips</h2>
      <label class="settings__control">
        <span class="settings__control-label">Your currency</span>
        <CurrencyPicker
          :model-value="prefs.defaultHomeCurrency"
          @update:model-value="prefs.setDefaultHomeCurrency($event)"
        />
      </label>
      <p class="settings__hint">New trips start in this currency.</p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Without a signal</h2>
      <p>{{ APP_COPY_TEXT[appCopy] }}</p>
    </section>

    <section v-if="homeScreen.length > 0" class="settings__section">
      <h2 class="settings__section-title">Home screen</h2>
      <p class="settings__hint">
        Put Tabiki on your home screen. Then it opens like an app.
      </p>
      <ol class="settings__steps">
        <li v-for="step in homeScreen" :key="step">{{ step }}</li>
      </ol>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Test a travel day</h2>
      <TestDaySetting />
      <p class="settings__hint">
        Shows any day of a trip on the Today screen, as if it is now.
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Delete everything</h2>
      <button
        class="settings__danger-btn"
        :disabled="wiping || !!busy"
        @click="wipeDatabase"
      >
        {{ wiping ? 'Deleting…' : 'Delete all trips' }}
      </button>
      <p v-if="wipeError" role="alert">{{ wipeError }}</p>
      <p class="settings__hint">
        Deletes all trips, bookings and files on this device. Each link for a
        group ends too. Save a backup first.
      </p>
    </section>
    <p class="settings__hint">Version {{ version }}</p>
  </div>
</template>

<style scoped>
.settings {
  position: relative;
  max-width: 32rem;
  margin: 0 auto;
  padding: var(--space-8) var(--space-4);
  color: var(--color-ink);
  font-family: var(--font-body);
  min-height: 100%;
}

.settings__title {
  font-family: var(--font-display);
  font-size: var(--text-3xl);
  font-weight: 700;
  color: var(--color-ink);
  margin: 0 0 var(--space-8);
}

.settings__section {
  margin-bottom: var(--space-8);
}

.settings__section-title {
  font-family: var(--font-display);
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--color-ink);
  margin: 0 0 var(--space-3);
}

.settings__control {
  display: grid;
  gap: var(--space-2);
  max-width: 12rem;
}

.settings__control-label {
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-ink);
}

.settings__segmented {
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  background: var(--color-bg);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-card);
}

.settings__segment {
  padding: var(--space-2) clamp(var(--space-2), 3vw, var(--space-4));
  white-space: nowrap;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-ink-dim);
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-stamp);
  cursor: pointer;
  transition:
    background var(--motion-feedback) var(--ease-standard),
    color var(--motion-feedback) var(--ease-standard);
  min-height: var(--tap-target);
}

.settings__segment:hover {
  color: var(--color-ink);
}

.settings__segment--active {
  border-color: var(--color-edge);
  background: var(--color-surface);
  color: var(--color-accent-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

.settings__skipped {
  overflow-wrap: anywhere;
  margin-top: var(--space-3);
}

.settings__backup {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.settings__backup button,
.settings__keep {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 44px;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-stamp);
  background: var(--color-surface);
  color: var(--color-ink);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.settings__keep {
  margin-top: var(--space-2);
}

.settings__backup button:first-child {
  background: var(--color-ink);
  color: var(--color-surface);
}

.settings__backup button:disabled,
.settings__keep:disabled {
  opacity: 0.6;
  cursor: wait;
}

.settings__danger-btn {
  padding: var(--space-2) var(--space-4);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--color-surface);
  background: var(--color-accent-danger);
  border: 1px solid var(--color-accent-danger);
  border-radius: var(--radius-stamp);
  cursor: pointer;
  min-height: 44px;
}

.settings__danger-btn:hover:not(:disabled) {
  filter: brightness(0.92);
}

.settings__danger-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.settings__steps {
  margin: var(--space-2) 0 0;
  padding-left: var(--space-6);
  font-size: var(--text-sm);
  list-style: decimal;
}

.settings__hint {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}
</style>
