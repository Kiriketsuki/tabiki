<script setup lang="ts">
import {
  areTripsKept,
  askAgainToKeepTrips,
  askToKeepTrips,
  canKeepTrips,
} from '@/shared/db/persistent-storage'
import { storageAdvice } from '@/shared/db/storage-full'
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { RouterLink } from 'vue-router'
import {
  computed,
  defineAsyncComponent,
  inject,
  ref,
  shallowRef,
  onBeforeUnmount,
} from 'vue'
import RestoreDialog from '@/domains/trip-data/components/RestoreDialog.vue'
import type { RestoreQuestion } from '@/domains/trip-data/services/backup-comparison'
import { DB_KEY } from '@/domains/trip-data/injection-keys'
import { isPhoneApp } from '@/shared/phone-app'
import { BackupService } from '@/domains/trip-data/services/backup-service'
import DeleteAllTrips from '@/app/components/DeleteAllTrips.vue'
import OtherLinks from '@/domains/sharing/components/OtherLinks.vue'
import { BackupError } from '@/domains/trip-data/adapters/backup-archive'
import {
  backupDue,
  lastBackup,
  saveBackup,
} from '@/domains/trip-data/adapters/backup-file'
import { SHARING_KEY, sharingFor } from '@/domains/sharing/sharing'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
import {
  PaperButton,
  PaperChoice,
  PaperSheet,
  PaperTitle,
  PaperFold,
} from '@/shared/ui/paper'
import { appCopy } from '@/app/app-copy'
import { updateDoesNotFit } from '@/app/app-update'
import {
  homeScreenSteps,
  isOnHomeScreen,
  isSafariOnPhone,
} from '@/app/home-screen'
import HomeScreenSteps from '@/app/components/HomeScreenSteps.vue'
import { browserThatForgets } from '@/app/lost-trips'
import TestDaySetting from '@/domains/today/components/TestDaySetting.vue'
import { dayWords } from '@/shared/date-words'
import { localDate, phoneTimeZone } from '@/shared/clock'
import { useActiveTripStore } from '@/domains/today/stores/active-trip-store'
import { useTestDayStore } from '@/domains/today/stores/test-day-store'
import { TestDayOpenError } from '@/domains/trip-data/services/test-day-open-error'
import { COMMON_CURRENCY_OPTIONS } from '@/shared/currency-options'
import type { ThemeChoice } from '@/shared/theme/useThemeStore'

defineProps<{ licences?: boolean }>()

// Only the phone app needs these, so the web app does not load them.
const LicencesView = defineAsyncComponent(() => import('./LicencesView.vue'))
const PhoneCopyWords = defineAsyncComponent(
  () => import('@/domains/trip-data/components/PhoneCopyWords.vue'),
)
const version = import.meta.env.VITE_APP_VERSION || 'local build'
/** The address for questions. Without it, the line stays away. */
const contact = import.meta.env.VITE_CONTACT
const theme = useThemeStore()
const prefs = usePreferencesStore()
const activeTrip = useActiveTripStore()
const wiping = ref(false)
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
/** Only the home screen protects the trips on an iPhone, so it comes first there. */
const isHomeScreenFirst = homeScreen.length > 0 && isSafariOnPhone(navigator)
const forgets = ref(false)
const kept = ref(true)
const keeping = ref<'waiting' | 'refused' | null>(null)

async function readKept() {
  forgets.value = (await browserThatForgets()) !== null
  kept.value = !forgets.value && (!canKeepTrips() || (await areTripsKept()))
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
    if (count) {
      void askToKeepTrips().then(readKept)
      // The next load of a page takes "Today" from a list that this renews.
      await activeTrip.refresh(db)
    }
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
  <LicencesView v-if="licences" />
  <PaperSheet v-else class="settings" split>
    <RestoreDialog
      v-if="pending"
      :question="pending.question"
      @answer="answer"
    />
    <PaperTitle title="Settings" />

    <HomeScreenSteps v-if="isHomeScreenFirst" :steps="homeScreen" is-safer />

    <section
      class="settings__section"
      :class="{ 'paper-fold': isHomeScreenFirst }"
      aria-labelledby="backup-title"
    >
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
      <PaperFold label="What is in the file?">
        <p>
          All trips, bookings, budgets and files. It also holds your booking
          codes, the links that you shared and the email address of your
          sign-in. A person with the file can open your shared trips, also later
          versions, until you stop the link.
        </p>
      </PaperFold>
      <PhoneCopyWords v-if="isPhoneApp()" />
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
          This browser can delete your trips
          {{ forgets ? 'after some weeks without a visit, or' : '' }}
          when the device has no more space.
        </p>
        <PaperButton
          v-if="!forgets"
          :disabled="keeping === 'waiting'"
          @click="keepTrips"
        >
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
      <p v-if="updateDoesNotFit" role="status">
        A new version of Tabiki does not fit on this device. Free some space,
        and Tabiki loads it by itself.
      </p>
    </section>

    <HomeScreenSteps
      v-if="homeScreen.length > 0 && !isHomeScreenFirst"
      class="paper-fold"
      :steps="homeScreen"
      :is-safer="false"
    />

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
      <h2 class="settings__section-title">Delete all trips</h2>
      <p>
        Deletes all trips, bookings and files on this device. Tabiki stops your
        links for a group first, and asks you again if one stays open. Save a
        backup first.
      </p>
      <DeleteAllTrips v-model:wiping="wiping" :disabled="!!busy" />
    </section>
    <small class="paper-fold settings__version">
      Version {{ version }}
      <br />
      <!-- A page of its own, so a person can read it before the app starts. -->
      <a class="settings__privacy" href="/privacy.html"
        >What Tabiki knows about you</a
      >
      <template v-if="isPhoneApp()">
        <br />
        <RouterLink class="settings__privacy" to="/settings?show=licences">
          Open source licences
        </RouterLink>
      </template>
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
  font: var(--paper-text);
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
