<script setup lang="ts">
import { storageAdvice } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { inject, ref, shallowRef, onBeforeUnmount } from 'vue'
import RestoreDialog from '@/domains/trip-data/components/RestoreDialog.vue'
import type { RestoreQuestion } from '@/domains/trip-data/services/backup-comparison'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import {
  backupDue,
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import AmbientContour from '@/shared/ui/AmbientContour.vue'
import DashedDivider from '@/shared/ui/DashedDivider.vue'
import CurrencyPicker from '@/domains/budget/components/CurrencyPicker.vue'
import type { ThemeChoice } from '@/shared/theme/useThemeStore'
import type { TripCardStyle } from '@/shared/stores/preferences-store'

const theme = useThemeStore()
const prefs = usePreferencesStore()
const wiping = ref(false)
const db = inject(DB_KEY, null)
const givenSharing = inject(SHARING_KEY, null)
const picker = ref<HTMLInputElement>()
const busy = ref<'save' | 'restore' | null>(null)
const last = ref(lastBackup())
const message = ref('')
const error = ref('')
const skipped = ref<string[]>([])
const skippedTrips = ref<string[]>([])

async function backUp() {
  if (!db || busy.value) return
  busy.value = 'save'
  skippedTrips.value = []
  skipped.value = []
  error.value = message.value = ''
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
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError
        ? reason.message
        : 'Tabiki could not save a complete backup. Check your attachments and free space, then try again.')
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
    message.value =
      count === 1
        ? 'Tabiki restored one trip.'
        : count
          ? `Tabiki restored ${count} trips.`
          : 'Tabiki restored no trips.'
  } catch (reason) {
    error.value =
      storageAdvice(reason) ??
      (reason instanceof BackupError
        ? reason.message
        : 'Tabiki could not restore the backup. Check the ZIP file and free space, then try again.')
  } finally {
    if (picker.value) picker.value.value = ''
    busy.value = null
  }
}

/** Stops each link, and returns the names of the trips whose link stays open. */
async function findOpenLinks(): Promise<readonly string[]> {
  const sharing = givenSharing ?? (db ? sharingFor(db) : null)
  if (!db || !sharing) return []
  const open = await sharing.publisher.stopAll()
  const rows = await db.execute('SELECT id, name FROM trips')
  const names = new Map(rows.map(({ id, name }) => [id, String(name)]))
  return open.map((id) => names.get(id) ?? 'a deleted trip')
}

/** After the wipe, nobody can stop a link. Returns false when the person waits. */
async function stopLinks(): Promise<boolean> {
  let open: readonly string[]
  try {
    open = await findOpenLinks()
  } catch (reason) {
    // A wipe must also work for a damaged database.
    console.error('Tabiki could not stop the links before a wipe', reason)
    return confirm(
      'Tabiki could not read your shared links. If you shared a trip, your group can still open it after the wipe, and nobody can stop it. Wipe now?',
    )
  }
  if (open.length === 0) return true
  const list = open.join(', ')
  return confirm(
    `Tabiki could not stop the link of: ${list}. Your group can still open it, and after the wipe nobody can stop it. To stop it first, tap Cancel, check the signal and your sign-in, and try again. Wipe now?`,
  )
}

async function wipeDatabase(): Promise<void> {
  const question =
    'This will delete ALL trips and data, and stop each link that you shared. Are you sure?'
  if (!confirm(question)) return
  wiping.value = true
  try {
    if (!(await stopLinks())) {
      wiping.value = false
      return
    }
    const dbs = await indexedDB.databases()
    for (const db of dbs) {
      if (db.name) indexedDB.deleteDatabase(db.name)
    }
    window.location.reload()
  } catch {
    wiping.value = false
  }
}

const themeOptions: { value: ThemeChoice; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
]

const cardStyleOptions: { value: TripCardStyle; label: string }[] = [
  { value: 'compact', label: 'Compact' },
  { value: 'cover', label: 'Cover' },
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
        Save all trips, bookings, budgets and attachments in one ZIP file. Keep
        it private.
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
      <p aria-live="polite" :role="message ? 'status' : undefined">
        {{ message }}
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Appearance</h2>
      <div class="settings__segmented" role="group" aria-label="Theme">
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
      <h2 class="settings__section-title">Trip Cards</h2>
      <div
        class="settings__segmented"
        role="group"
        aria-label="Trip card style"
      >
        <button
          v-for="option in cardStyleOptions"
          :key="option.value"
          class="settings__segment"
          :class="{
            'settings__segment--active': prefs.tripCardStyle === option.value,
          }"
          @click="prefs.setTripCardStyle(option.value)"
        >
          <FieldIcon :name="option.value" /> {{ option.label }}
        </button>
      </div>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Planning</h2>
      <div
        class="settings__segmented"
        role="group"
        aria-label="Show guided hints when planning"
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
        Re-enables the first-trip planning hints, including the first-drop
        prompt and auto-rise behavior.
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Trip Defaults</h2>
      <label class="settings__control">
        <span class="settings__control-label">Base currency</span>
        <CurrencyPicker
          :model-value="prefs.defaultHomeCurrency"
          @update:model-value="prefs.setDefaultHomeCurrency($event)"
        />
      </label>
      <p class="settings__hint">
        New trips start in this currency unless you change them later.
      </p>
    </section>

    <section class="settings__section">
      <h2 class="settings__section-title">Danger Zone</h2>
      <button
        class="settings__danger-btn"
        :disabled="wiping || !!busy"
        @click="wipeDatabase"
      >
        {{ wiping ? 'Wiping…' : 'Wipe Database' }}
      </button>
      <p class="settings__hint">
        Stops your shared links, deletes all local data and reloads the app.
      </p>
    </section>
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
  padding: var(--space-2) var(--space-4);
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

.settings__backup button {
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

.settings__backup button:first-child {
  background: var(--color-ink);
  color: var(--color-surface);
}

.settings__backup button:disabled {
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

.settings__hint {
  margin: var(--space-2) 0 0;
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
}
</style>
