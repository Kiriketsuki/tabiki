<script setup lang="ts">
import { ref } from 'vue'
import { useThemeStore } from '@/shared/theme/useThemeStore'
import { usePreferencesStore } from '@/shared/stores/preferences-store'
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
</script>

<template>
  <div class="mx-auto max-w-lg px-4 py-8">
    <h1 class="mb-8 text-2xl font-bold text-gray-900">Settings</h1>

    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold text-gray-800">Appearance</h2>
      <div class="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
        <button
          v-for="option in themeOptions"
          :key="option.value"
          class="rounded-md px-4 py-2 text-sm transition-colors"
          :class="
            theme.currentTheme === option.value
              ? 'bg-indigo-100 font-semibold text-indigo-700 ring-2 ring-indigo-500'
              : 'bg-white text-gray-700 hover:bg-gray-100'
          "
          @click="theme.setTheme(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </section>

    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold text-gray-800">Trip Cards</h2>
      <div class="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1">
        <button
          v-for="option in cardStyleOptions"
          :key="option.value"
          class="rounded-md px-4 py-2 text-sm transition-colors"
          :class="
            prefs.tripCardStyle === option.value
              ? 'bg-indigo-100 font-semibold text-indigo-700 ring-2 ring-indigo-500'
              : 'bg-white text-gray-700 hover:bg-gray-100'
          "
          @click="prefs.setTripCardStyle(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </section>

    <section class="mb-8">
      <h2 class="mb-3 text-lg font-semibold text-gray-800">Danger Zone</h2>
      <button
        class="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
        :disabled="wiping"
        @click="wipeDatabase"
      >
        {{ wiping ? 'Wiping...' : 'Wipe Database' }}
      </button>
      <p class="mt-2 text-xs text-gray-500">Deletes all local data and reloads the app.</p>
    </section>
  </div>
</template>
