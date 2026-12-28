<script setup lang="ts">
import {
  areTripsKept,
  askAgainToKeepTrips,
  askToKeepTrips,
  canKeepTrips,
} from '@/shared/db/persistent-storage'
import { deleteDatabases, FilesLeftError } from '@/shared/db/delete-databases'
import { storageAdvice } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { computed, inject, ref, shallowRef, onBeforeUnmount } from 'vue'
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
import {
  PaperButton,
  PaperChoice,
  PaperSheet,
  PaperTitle,
} from '@/shared/ui/paper'
import { appCopy } from '@/app/app-copy'
import { homeScreenSteps, isOnHomeScreen } from '@/app/home-screen'
import TestDaySetting from '@/domains/today/components/TestDaySetting.vue'
import { dayWords } from '@/shared/date-words'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import { COMMON_CURRENCY_OPTIONS } from '@/shared/currency-options'
import type { ThemeChoice } from '@/shared/theme/useThemeStore'

const version = import.meta.env.VITE_APP_VERSION || 'local build'
/** The address for questions. Without it, the line stays away. */
const contact = import.meta.env.VITE_CONTACT
const theme = useThemeStore()
const prefs = usePreferencesStore()
const wiping = ref(false)
const wipeError = ref('')
const db = inject(DB_KEY, null)
const sharing = inject(SHARING_KEY, null) ?? (db ? sharingFor(db) : null)
const picker = ref<HTMLInputElement>()
const busy = ref<'save' | 'restore' | null>(null)
const last = ref(lastBackup())
function dateWords(moment: number): string {
  const date = localDate(new Date(moment), phoneTimeZone())
  return `${dayWords(date)} ${date.slice(0, 4)}`
}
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
  try {
    await deleteDatabases()
  } catch (reason) {
    if (!(reason instanceof FilesLeftError)) throw reason
    console.error('Tabiki could not delete all files', reason)
    // The trips are gone, so this page must also go. A line on it would go with it.
    alert(reason.message)
  }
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
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
]
const colours = computed({
  get: () => theme.currentTheme as string,
  set: (choice) => theme.setTheme(choice as ThemeChoice),
})
const tips = computed({
  get: () => (prefs.guidedPlanningEnabled ? 'on' : 'off'),
  set: (choice) => prefs.setGuidedPlanningEnabled(choice === 'on'),
})
const currency = computed({
  get: () => prefs.defaultHomeCurrency,
  set: (choice) => prefs.setDefaultHomeCurrency(choice),
})
</script>

<template>
  <PaperSheet class="settings" split>
    <RestoreDialog
      v-if="pending"
      :question="pending.question"
      @answer="answer"
    />
    <PaperTitle title="Settings" />

    <section class="settings__section" aria-labelledby="backup-title">
      <h2 id="backup-title" class="settings__section-title">Backup</h2>
      <p v-if="!db" role="alert">Storage is unavailable. Reload Tabiki.</p>
      <p v-else>
        {{
          last
            ? 'Last backup on this device: ' + dateWords(last)
            : 'No backup on this device yet.'
        }}
        <strong v-if="backupDue(last)">Save a new backup this week.</strong>
      </p>
      <div class="settings__backup">
        <PaperButton
          kind="primary"
          :disabled="!db || !!busy || wiping"
          @click="backUp"
        >
          <FieldIcon name="download" />
          {{ busy === 'save' ? 'Saving…' : 'Back up everything' }}
        </PaperButton>
        <PaperButton
          :disabled="!db || !!busy || wiping"
          @click="picker?.click()"
        >
          <FieldIcon name="upload" />
          {{ busy === 'restore' ? 'Restoring…' : 'Restore' }}
        </PaperButton>
        <input
          ref="picker"
          hidden
          type="file"
          accept=".zip,application/zip"
          aria-label="Choose a backup"
          @change="restore"
        />
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p>
        One ZIP file holds everything, also your codes and links. Keep it
        private.
      </p>
      <details class="settings__file">
        <summary>What is in the file?</summary>
        <p>
          All trips, bookings, budgets and files. It also holds your booking
          codes, the links that you shared and the email address of your
          sign-in. A person with the file can open your shared trips, also later
          versions, until you stop the link.
        </p>
      </details>
      <PaperButton v-if="isTestDayOpen" @click="endTestDay">
        End the test day
      </PaperButton>
      <div v-if="skippedTrips.length" role="alert">
        Tabiki could not back up these trips.
        <ul>
          <li v-for="(name, index) in skippedTrips" :key="index">
            <bdi>{{ name }}</bdi>
          </li>
        </ul>
      </div>
      <div v-if="skipped.length" role="alert">
        Tabiki could not copy these files.
        <ul>
          <li v-for="(name, index) in skipped" :key="index">
            <bdi>{{ name }}</bdi>
          </li>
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
        <p>
          This browser can delete your trips when the device has no more space.
        </p>
        <PaperButton :disabled="keeping === 'waiting'" @click="keepTrips">
          Keep my trips on this device
        </PaperButton>
      </template>
      <p v-if="keeping" role="status">
        {{
          keeping === 'waiting'
            ? 'Answer the question of your browser.'
            : 'The browser does not promise to keep your trips. Save a backup.'
        }}
      </p>
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">Without a signal</h2>
      <p>{{ APP_COPY_TEXT[appCopy] }}</p>
    </section>

    <section v-if="homeScreen.length > 0" class="settings__section paper-fold">
      <h2 class="settings__section-title">Home screen</h2>
      <p>Put Tabiki on your home screen. Then it opens like an app.</p>
      <ol class="settings__steps">
        <li v-for="step in homeScreen" :key="step">{{ step }}</li>
      </ol>
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">Colours</h2>
      <PaperChoice
        v-model="colours"
        class="settings__colours"
        aria-label="Colours"
        :items="themeOptions"
      />
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">New trips</h2>
      <label class="settings__currency">
        <small>Your currency</small>
        <select v-model="currency">
          <option
            v-for="option in COMMON_CURRENCY_OPTIONS"
            :key="option"
            :value="option"
          >
            {{ option }}
          </option>
        </select>
      </label>
      <small>New trips start in this currency.</small>
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">Tips for the first trip</h2>
      <PaperChoice
        v-model="tips"
        class="settings__tips"
        aria-label="Tips for the first trip"
        :items="guidedPlanningOptions"
      />
      <small>Shows the tips again that help you to plan your first trip.</small>
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">Test a travel day</h2>
      <TestDaySetting />
      <small>
        Shows any day of a trip on the Today screen, as if it is now.
      </small>
    </section>

    <section class="settings__section paper-fold">
      <h2 class="settings__section-title">Delete everything</h2>
      <p>
        Deletes all trips, bookings and files on this device. Each link for a
        group ends too. Save a backup first.
      </p>
      <PaperButton
        class="settings__danger-btn"
        :disabled="wiping || !!busy"
        @click="wipeDatabase"
      >
        {{ wiping ? 'Deleting…' : 'Delete all trips' }}
      </PaperButton>
      <p v-if="wipeError" role="alert">{{ wipeError }}</p>
    </section>
    <small class="paper-fold settings__version">
      Version {{ version }}
      <br />
      <!-- A page of its own, so a person can read it before the app starts. -->
      <a class="settings__privacy" href="/privacy.html"
        >What Tabiki knows about you</a
      >
      <template v-if="contact">
        <br />
        Questions about Tabiki:
        <a :href="`mailto:${contact}`">{{ contact }}</a>
      </template>
    </small>
  </PaperSheet>
</template>

<style scoped>
.settings {
  row-gap: var(--paper-section);
  padding-block-end: var(--paper-section);
}

.settings__section {
  display: grid;
  gap: var(--paper-gap);
  align-content: start;
  justify-items: start;
}

.settings__section.paper-fold,
.settings__version {
  padding-block-start: var(--paper-margin);
}

.settings__privacy {
  display: inline-flex;
  align-items: center;
  min-height: var(--paper-hit);
  text-decoration: underline;
}

.settings__section-title {
  font-weight: 700;
}

.settings [role='alert'] {
  color: var(--paper-pen);
}

.settings p:empty {
  display: none;
}

/* Each button takes half a line or a full line. A phone has no room for halves. */
.settings__section :deep(.paper-button) {
  inline-size: 100%;
}

.settings__backup {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(min(100%, calc(5 * var(--paper-hit))), 1fr)
  );
  gap: var(--paper-gap);
  inline-size: 100%;
}

.settings__file {
  inline-size: 100%;
}

.settings__file summary {
  align-content: center;
  min-block-size: var(--paper-hit);
  font-weight: 700;
  cursor: pointer;
}

.settings__colours,
.settings__tips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--paper-gap);
  inline-size: 100%;
}

.settings__colours > :deep(*),
.settings__tips > :deep(*) {
  flex: 1 1 auto;
}

.settings__steps,
.settings ul {
  padding-inline-start: var(--paper-section);
  list-style: revert;
}

.settings__currency {
  display: grid;
  inline-size: 100%;
}

.settings__currency select {
  min-block-size: var(--paper-hit);
  border-block-end: var(--paper-line);
  border-color: currentColor;
  color: inherit;
}

.settings > .paper-title {
  grid-column: 1 / -1;
}
</style>
