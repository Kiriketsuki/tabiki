<template>
  <div class="space-y-4">
    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <!-- Trip Name -->
      <div class="sm:col-span-2">
        <label class="form-label" for="trip-name"
          >Name of the trip
          <span class="text-[color:var(--color-accent-danger)]">*</span></label
        >
        <input
          id="trip-name"
          type="text"
          class="form-input"
          placeholder="for example Tokyo in spring"
          :value="tripData.name"
          required
          @input="handleNameInput"
        />
      </div>

      <!-- Start Date -->
      <div>
        <label class="form-label" for="trip-start"
          >Start
          <span class="text-[color:var(--color-accent-danger)]">*</span></label
        >
        <input
          id="trip-start"
          type="date"
          class="form-input"
          :value="tripData.start_date"
          required
          @change="
            emit('update', {
              start_date: ($event.target as HTMLInputElement).value,
            })
          "
        />
      </div>

      <!-- End Date -->
      <div>
        <label class="form-label" for="trip-end"
          >End
          <span class="text-[color:var(--color-accent-danger)]">*</span></label
        >
        <input
          id="trip-end"
          type="date"
          class="form-input"
          :value="tripData.end_date"
          :min="tripData.start_date"
          required
          @change="
            emit('update', {
              end_date: ($event.target as HTMLInputElement).value,
            })
          "
        />
      </div>

      <!-- Home Currency -->
      <div>
        <label class="form-label" for="trip-currency"
          >Your currency
          <span class="text-[color:var(--color-accent-danger)]">*</span></label
        >
        <select
          id="trip-currency"
          class="form-input"
          :value="tripData.home_currency"
          @change="
            emit('update', {
              home_currency: ($event.target as HTMLSelectElement).value,
            })
          "
        >
          <option
            v-for="currency in sortedCurrencies"
            :key="currency"
            :value="currency"
          >
            {{ currency }}
          </option>
        </select>
      </div>

      <!-- Status -->
      <div>
        <label class="form-label" for="trip-status">Stage of the trip</label>
        <select
          id="trip-status"
          class="form-input"
          :value="tripData.status"
          @change="
            emit('update', {
              status: ($event.target as HTMLSelectElement).value,
            })
          "
        >
          <option
            v-for="(label, stage) in TRIP_STAGES"
            :key="stage"
            :value="stage"
          >
            {{ label }}
          </option>
        </select>
      </div>
    </div>

    <!-- Destinations -->
    <div>
      <div class="flex items-center justify-between mb-3">
        <label class="form-label mb-0">Destinations</label>
        <button
          type="button"
          class="btn-secondary text-xs"
          @click="startAddingDestination"
        >
          <FieldIcon name="add" /> Add destination
        </button>
      </div>

      <div
        v-if="tripData.destinations.length === 0"
        class="text-[color:var(--color-ink-dim)] text-sm italic py-2"
      >
        No destinations yet.
      </div>

      <div class="space-y-3">
        <div
          v-for="(dest, i) in tripData.destinations"
          :key="i"
          class="dest-card"
        >
          <div class="grid grid-cols-2 gap-2 flex-1">
            <div class="col-span-2">
              <input
                type="text"
                class="form-input form-input-sm"
                placeholder="Name *"
                :value="dest.name"
                @input="
                  updateDest(i, {
                    name: ($event.target as HTMLInputElement).value,
                  })
                "
              />
            </div>
            <input
              type="text"
              class="form-input form-input-sm"
              placeholder="Latitude"
              :aria-invalid="wrong[`${i}:lat`] || undefined"
              :value="typed[`${i}:lat`] ?? dest.lat ?? ''"
              @input="
                typed[`${i}:lat`] = ($event.target as HTMLInputElement).value
              "
              @change="leaveCoordinate(i, 'lat')"
            />
            <input
              type="text"
              class="form-input form-input-sm"
              placeholder="Longitude"
              :aria-invalid="wrong[`${i}:lng`] || undefined"
              :value="typed[`${i}:lng`] ?? dest.lng ?? ''"
              @input="
                typed[`${i}:lng`] = ($event.target as HTMLInputElement).value
              "
              @change="leaveCoordinate(i, 'lng')"
            />
            <input
              type="text"
              class="form-input form-input-sm col-span-2"
              placeholder="Country (optional)"
              :value="dest.country || ''"
              @input="
                updateDest(i, {
                  country:
                    ($event.target as HTMLInputElement).value || undefined,
                })
              "
            />
          </div>
          <button
            type="button"
            class="remove-btn"
            aria-label="Remove destination"
            @click="removeDestination(i)"
          >
            <FieldIcon name="close" />
          </button>
        </div>
      </div>
      <p v-if="hasWrong" role="alert" class="coordinate-error">
        Type a number, for example -9.14.
      </p>

      <!-- Inline new destination form -->
      <div v-if="showDestForm" class="dest-card mt-3">
        <div class="grid grid-cols-2 gap-2 flex-1">
          <div class="col-span-2">
            <input
              ref="newDestNameRef"
              v-model="newDest.name"
              type="text"
              class="form-input form-input-sm"
              placeholder="Name *"
            />
          </div>
          <input
            v-model="newDest.lat"
            type="text"
            class="form-input form-input-sm"
            placeholder="Latitude"
            :aria-invalid="wrong['new:lat'] || undefined"
            @change="wrong['new:lat'] = readCoordinate(newDest.lat) === null"
          />
          <input
            v-model="newDest.lng"
            type="text"
            class="form-input form-input-sm"
            placeholder="Longitude"
            :aria-invalid="wrong['new:lng'] || undefined"
            @change="wrong['new:lng'] = readCoordinate(newDest.lng) === null"
          />
          <input
            v-model="newDest.country"
            type="text"
            class="form-input form-input-sm col-span-2"
            placeholder="Country (optional)"
          />
          <div class="col-span-2 flex gap-2 justify-end">
            <button
              type="button"
              class="btn-ghost text-xs"
              @click="cancelAddDestination"
            >
              <FieldIcon name="close" /> Cancel
            </button>
            <button
              type="button"
              class="btn-primary text-xs"
              :disabled="!newDest.name.trim() || !newCoordinatesRead"
              @click="confirmAddDestination"
            >
              <FieldIcon name="add" /> Add
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, computed, nextTick } from 'vue'
import { COMMON_CURRENCIES } from '../../../lib/trkip-format'
import { TRIP_STAGES } from '../composables/use-form-builder'
import type {
  TripFormData,
  DestinationForm,
} from '../composables/use-form-builder'

interface Props {
  tripData: TripFormData
}

const props = defineProps<Props>()
const emit = defineEmits<{
  update: [partial: Partial<TripFormData>]
  addDestination: [dest: DestinationForm]
  removeDestination: [index: number]
}>()

const sortedCurrencies = computed(() => Array.from(COMMON_CURRENCIES).sort())

const showDestForm = ref(false)
const newDestNameRef = ref<HTMLInputElement | null>(null)
// The coordinates stay text while the person types. A number field drops the
// sign of "-0" and refuses a decimal comma.
type NewDestination = Omit<DestinationForm, 'lat' | 'lng'> & {
  lat?: string
  lng?: string
}
type Axis = 'lat' | 'lng'

// The text of the list fields, and which field holds no number. The keys are
// "row:axis".
const typed = ref<Record<string, string>>({})
const wrong = ref<Record<string, boolean>>({})
const hasWrong = computed(() => Object.values(wrong.value).some(Boolean))
const newDest = ref<NewDestination>({ name: '' })

function handleNameInput(event: Event): void {
  const name = (event.target as HTMLInputElement).value
  emit('update', { name })
}

function updateDest(index: number, partial: Partial<DestinationForm>): void {
  const destinations = props.tripData.destinations.map((d, i) =>
    i === index ? { ...d, ...partial } : d,
  )
  emit('update', { destinations })
}

/** An empty field has no coordinate. Text that is no number reads as null. */
function readCoordinate(text = ''): number | null | undefined {
  if (!text.trim()) return undefined
  // A pasted text can hold the minus sign of a map app, U+2212.
  const value = Number(text.trim().replace(',', '.').replace('\u2212', '-'))
  return Number.isFinite(value) ? value : null
}

function leaveCoordinate(index: number, axis: Axis): void {
  const key = `${index}:${axis}`
  const value = readCoordinate(typed.value[key])
  wrong.value[key] = value === null
  // A wrong text keeps the number from before.
  if (value !== null) updateDest(index, { [axis]: value })
}

function removeDestination(index: number): void {
  // The rows move up, so the kept texts would belong to other rows.
  typed.value = {}
  wrong.value = {}
  emit('removeDestination', index)
}

const newCoordinatesRead = computed(
  () =>
    readCoordinate(newDest.value.lat) !== null &&
    readCoordinate(newDest.value.lng) !== null,
)

/** The marks of the list rows stay, because their texts stay too. */
function clearNewMarks(): void {
  delete wrong.value['new:lat']
  delete wrong.value['new:lng']
}

function startAddingDestination(): void {
  newDest.value = { name: '' }
  clearNewMarks()
  showDestForm.value = true
  void nextTick(() => newDestNameRef.value?.focus())
}

function cancelAddDestination(): void {
  clearNewMarks()
  showDestForm.value = false
}

function confirmAddDestination(): void {
  if (!newDest.value.name.trim()) return
  const dest: DestinationForm = {
    name: newDest.value.name.trim(),
    lat: readCoordinate(newDest.value.lat) ?? undefined,
    lng: readCoordinate(newDest.value.lng) ?? undefined,
  }
  if (newDest.value.country?.trim()) {
    dest.country = newDest.value.country.trim()
  }
  emit('addDestination', dest)
  showDestForm.value = false
}
</script>

<style scoped>
.coordinate-error {
  margin-top: var(--space-2);
  font-size: var(--text-xs);
  color: var(--color-accent-danger);
}

.form-label {
  display: block;
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  margin-bottom: var(--space-1);
  font-weight: 500;
}

.form-input {
  width: 100%;
  background: var(--color-surface);
  border: 1px solid var(--color-edge);
  border-radius: var(--radius-paper);
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  outline: none;
  transition:
    border-color var(--motion-feedback),
    box-shadow var(--motion-feedback);
}

.form-input:focus {
  border-color: var(--color-accent-primary);
  box-shadow: 0 0 0 3px
    color-mix(in oklch, var(--color-accent-primary) 18%, transparent);
}

.form-input-sm {
  padding: var(--space-1) var(--space-2);
  font-size: var(--text-xs);
}

.form-input[readonly] {
  opacity: 0.6;
  cursor: default;
}

.dest-card {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  padding: var(--space-3);
}

.remove-btn {
  flex-shrink: 0;
  width: var(--tap-target);
  height: var(--tap-target);
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: var(--radius-stamp);
  color: var(--color-ink-dim);
  font-size: var(--text-xs);
  cursor: pointer;
  transition:
    color var(--motion-feedback),
    background var(--motion-feedback);
}

.remove-btn:hover {
  color: var(--color-accent-danger);
  background: color-mix(in oklch, var(--color-accent-danger) 10%, transparent);
}

.btn-primary {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border: none;
  border-radius: var(--radius-stamp);
  padding: var(--space-1) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: opacity var(--motion-feedback);
}

.btn-primary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-secondary {
  background: transparent;
  color: var(--color-accent-primary);
  border: 1px solid var(--color-accent-primary);
  border-radius: var(--radius-stamp);
  padding: var(--space-1) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: background var(--motion-feedback);
}

.btn-secondary:hover {
  background: color-mix(in oklch, var(--color-accent-primary) 10%, transparent);
}

.btn-ghost {
  background: transparent;
  color: var(--color-ink-dim);
  border: none;
  border-radius: var(--radius-stamp);
  padding: var(--space-1) var(--space-3);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
}

.btn-ghost:hover {
  background: var(--color-border);
}
</style>
