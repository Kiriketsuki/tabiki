<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref } from 'vue'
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

async function wipeDatabase(): Promise<void> {
  if (!confirm('This will delete ALL trips and data. Are you sure?')) return
  wiping.value = true
  try {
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
    <AmbientContour corner="bottom-right" size="220px" :opacity="0.45" />
    <AmbientContour corner="top-left" size="160px" :opacity="0.35" />
    <h1 class="settings__title">Settings</h1>
    <DashedDivider variant="waved" />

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
        :disabled="wiping"
        @click="wipeDatabase"
      >
        {{ wiping ? 'Wiping…' : 'Wipe Database' }}
      </button>
      <p class="settings__hint">Deletes all local data and reloads the app.</p>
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
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
}

.settings__segment {
  padding: var(--space-2) var(--space-4);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--color-ink-dim);
  background: transparent;
  border: none;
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
  background: var(--color-surface);
  color: var(--color-accent-primary);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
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
