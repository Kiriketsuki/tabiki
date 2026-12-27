<template>
  <div class="space-y-4">
    <div v-if="days.length === 0" class="empty-state">
      <FieldIcon name="add" /> Add days first. Then add your stops.
    </div>

    <!-- Day sections -->
    <div v-for="(day, dayIndex) in days" :key="dayIndex" class="day-section">
      <!-- Day header (accordion toggle) -->
      <button
        type="button"
        class="day-section-header"
        :aria-expanded="expandedDays.has(dayIndex)"
        @click="toggleDay(dayIndex)"
      >
        <span class="day-badge">Day {{ dayIndex + 1 }}</span>
        <span class="day-title">{{ day.title || `Day ${dayIndex + 1}` }}</span>
        <span class="day-item-count"
          >{{ day.items.length }} stop{{
            day.items.length !== 1 ? 's' : ''
          }}</span
        >
        <span
          class="chevron"
          :class="{ 'chevron--open': expandedDays.has(dayIndex) }"
        >
          <FieldIcon name="down" width="12" height="12" />
        </span>
      </button>

      <!-- Day content -->
      <div v-if="expandedDays.has(dayIndex)" class="day-section-body">
        <!-- Existing items -->
        <div class="items-list">
          <div
            v-for="(item, itemIndex) in day.items"
            :key="item.id"
            class="item-card"
            :class="{ 'item-card--blurred': addingItemForDay === dayIndex }"
          >
            <div class="item-card-header">
              <span
                class="item-type-badge"
                :class="`item-type-badge--${item.type}`"
                ><FieldIcon :name="item.type" /> {{ item.type }}</span
              >
              <span class="item-name">{{ item.name }}</span>
              <span v-if="item.time_start" class="item-time"
                >{{ item.time_start
                }}<template v-if="item.time_end">
                  – {{ item.time_end }}</template
                ></span
              >
              <span v-if="item.cost" class="item-cost"
                >{{ item.cost.currency }} {{ costAmountText(item.cost) }}</span
              >
              <button
                type="button"
                class="item-remove-btn"
                :aria-label="`Remove ${item.name}`"
                @click="emit('removeItem', dayIndex, itemIndex)"
              >
                <FieldIcon name="close" />
              </button>
            </div>
          </div>
        </div>

        <!-- Add item form -->
        <div
          v-if="addingItemForDay === dayIndex"
          class="add-item-form"
          :class="{ 'add-item-form--animated': !prefersReducedMotion }"
        >
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <!-- Name -->
            <div class="sm:col-span-2">
              <label class="form-label"
                >Name <span class="text-danger">*</span></label
              >
              <input
                ref="newItemNameRef"
                v-model="newItem.name"
                type="text"
                class="form-input"
                placeholder="for example Belém Tower"
              />
            </div>

            <!-- Type -->
            <div>
              <label class="form-label">Kind of stop</label>
              <select v-model="newItem.type" class="form-input">
                <option v-for="t in ITEM_TYPES" :key="t" :value="t">
                  {{ t }}
                </option>
              </select>
            </div>

            <!-- Category -->
            <div>
              <label class="form-label">Theme</label>
              <input
                v-model="newItem.category"
                type="text"
                class="form-input"
                placeholder="for example sightseeing"
                list="categories-list"
              />
              <datalist id="categories-list">
                <option
                  v-for="cat in COMMON_CATEGORIES"
                  :key="cat"
                  :value="cat"
                />
              </datalist>
            </div>

            <!-- Time start -->
            <div>
              <label class="form-label">Start</label>
              <input
                v-model="newItem.time_start"
                type="time"
                class="form-input"
                @change="recalcDuration"
              />
            </div>

            <!-- Time end -->
            <div>
              <label class="form-label">End</label>
              <input
                v-model="newItem.time_end"
                type="time"
                class="form-input"
                @change="recalcDuration"
              />
            </div>

            <!-- Duration (auto-calc, readonly) -->
            <div>
              <label class="form-label">How long, in minutes</label>
              <input
                type="number"
                class="form-input"
                :value="newItem.duration ?? ''"
                readonly
                placeholder="Tabiki works it out"
              />
            </div>

            <!-- Location name -->
            <div>
              <label class="form-label">Place</label>
              <input
                v-model="newItemLocation"
                type="text"
                class="form-input"
                placeholder="Name of the place"
              />
            </div>

            <!-- Location address -->
            <div class="sm:col-span-2">
              <label class="form-label">Address</label>
              <input
                v-model="newItemAddress"
                type="text"
                class="form-input"
                placeholder="Street and number (optional)"
              />
            </div>

            <!-- Cost amount -->
            <div>
              <label class="form-label">Price</label>
              <input
                v-model.number="newItemCostAmount"
                type="number"
                inputmode="decimal"
                class="form-input"
                placeholder="0.00"
                min="0"
                :step="costStep(newItemCostCurrency)"
                aria-label="Price"
                :aria-invalid="costError !== null"
              />
              <p v-if="costError" class="cost-error" role="alert">
                {{ costError }}
              </p>
            </div>

            <!-- Cost currency -->
            <div>
              <label class="form-label">Currency</label>
              <input
                v-model="newItemCostCurrency"
                type="text"
                class="form-input"
                placeholder="USD"
                maxlength="3"
                list="currencies-list"
              />
              <datalist id="currencies-list">
                <option v-for="c in sortedCurrencies" :key="c" :value="c" />
              </datalist>
            </div>

            <!-- Booked -->
            <div class="sm:col-span-2 flex items-center gap-2">
              <input
                id="item-booked"
                v-model="newItem.booked"
                type="checkbox"
                class="booked-checkbox"
              />
              <label for="item-booked" class="form-label mb-0 cursor-pointer"
                >Booked</label
              >
            </div>
          </div>

          <div class="add-item-form-actions">
            <button type="button" class="btn-ghost" @click="cancelAddItem">
              <FieldIcon name="close" /> Cancel
            </button>
            <button
              type="button"
              class="btn-primary"
              :disabled="!newItem.name.trim() || costError !== null"
              @click="confirmAddItem(dayIndex)"
            >
              <FieldIcon name="check" /> Save stop
            </button>
          </div>
        </div>

        <!-- Add item trigger -->
        <button
          v-if="addingItemForDay !== dayIndex"
          type="button"
          class="add-item-btn"
          @click="startAddingItem(dayIndex)"
        >
          <FieldIcon name="add" /> Add stop
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import FieldIcon from '@/shared/ui/FieldIcon.vue'
import { ref, computed, nextTick } from 'vue'
import {
  ITEM_TYPES,
  COMMON_CATEGORIES,
  COMMON_CURRENCIES,
} from '../../../lib/trkip-format'
import type { ItemType } from '../../../lib/trkip-format'
import type { FormItem } from '../composables/use-form-builder'
import { toCurrencyCode } from '@/shared/currency-options'
import {
  costAmountText,
  costStep,
  decimalsAdvice,
  toMinorUnits,
} from '@/shared/stop-cost'

interface DayForm {
  title: string
  cities: string[]
  items: FormItem[]
}

interface Props {
  days: DayForm[]
}

defineProps<Props>()
const emit = defineEmits<{
  addItem: [dayIndex: number, item: Omit<FormItem, 'id'>]
  removeItem: [dayIndex: number, itemIndex: number]
  updateItem: [dayIndex: number, itemIndex: number, partial: Partial<FormItem>]
}>()

const expandedDays = ref<Set<number>>(new Set([0]))
const addingItemForDay = ref<number | null>(null)
// Vue gives a list, because the field is inside the loop over the days.
const newItemNameRef = ref<HTMLInputElement[]>([])

const prefersReducedMotion = window.matchMedia(
  '(prefers-reduced-motion: reduce)',
).matches

const sortedCurrencies = computed(() => Array.from(COMMON_CURRENCIES).sort())

function defaultNewItem(): Omit<FormItem, 'id'> {
  return {
    type: 'activity' as ItemType,
    name: '',
    time_start: '',
    time_end: '',
    duration: null,
    category: '',
    location: null,
    cost: null,
    booked: false,
  }
}

const newItem = ref<Omit<FormItem, 'id'>>(defaultNewItem())
const newItemLocation = ref('')
const newItemAddress = ref('')
const newItemCostAmount = ref<number | null>(null)
const newItemCostCurrency = ref('USD')

const newItemCost = computed(() => {
  // An empty number field gives "" and not null.
  const amount = Number(newItemCostAmount.value ?? 0)
  const currency = toCurrencyCode(newItemCostCurrency.value) || 'USD'
  return amount > 0
    ? { amount: toMinorUnits(amount, currency), currency }
    : null
})
const costError = computed(() =>
  newItemCost.value?.amount === null
    ? decimalsAdvice(newItemCost.value.currency)
    : null,
)

function toggleDay(index: number): void {
  const next = new Set(expandedDays.value)
  if (next.has(index)) {
    next.delete(index)
  } else {
    next.add(index)
  }
  expandedDays.value = next
}

function startAddingItem(dayIndex: number): void {
  newItem.value = defaultNewItem()
  newItemLocation.value = ''
  newItemAddress.value = ''
  newItemCostAmount.value = null
  newItemCostCurrency.value = 'USD'
  addingItemForDay.value = dayIndex
  void nextTick(() => newItemNameRef.value[0]?.focus())
}

function cancelAddItem(): void {
  addingItemForDay.value = null
}

function recalcDuration(): void {
  const ts = newItem.value.time_start
  const te = newItem.value.time_end
  if (!ts || !te) {
    newItem.value = { ...newItem.value, duration: null }
    return
  }
  const [sh, sm] = ts.split(':').map(Number)
  const [eh, em] = te.split(':').map(Number)
  const diff = eh * 60 + em - (sh * 60 + sm)
  newItem.value = { ...newItem.value, duration: diff > 0 ? diff : null }
}

function confirmAddItem(dayIndex: number): void {
  if (!newItem.value.name.trim() || costError.value) return

  const location = newItemLocation.value.trim()
    ? {
        name: newItemLocation.value.trim(),
        ...(newItemAddress.value.trim()
          ? { address: newItemAddress.value.trim() }
          : {}),
      }
    : null

  const amount = newItemCost.value?.amount
  const cost = amount ? { amount, currency: newItemCost.value.currency } : null

  const item: Omit<FormItem, 'id'> = {
    ...newItem.value,
    name: newItem.value.name.trim(),
    location,
    cost,
  }

  emit('addItem', dayIndex, item)
  addingItemForDay.value = null
}
</script>

<style scoped>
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

.cost-error {
  margin-top: var(--space-1);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-accent-danger);
}

.form-input:focus {
  border-color: var(--color-accent-primary);
  box-shadow: 0 0 0 3px
    color-mix(in oklch, var(--color-accent-primary) 18%, transparent);
}

.form-input[readonly] {
  opacity: 0.6;
  cursor: default;
}

.text-danger {
  color: var(--color-accent-danger);
}

.empty-state {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  font-style: italic;
  text-align: center;
  padding: var(--space-6) 0;
}

.day-section {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-card);
  overflow: hidden;
}

.day-section-header {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  background: var(--color-surface);
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background var(--motion-feedback);
}

.day-section-header:hover {
  background: var(--color-bg);
}

.day-badge {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  font-family: var(--font-body);
  font-size: var(--text-xs);
  font-weight: 600;
  padding: 2px var(--space-2);
  border-radius: var(--radius-pill);
  white-space: nowrap;
  flex-shrink: 0;
}

.day-title {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  font-weight: 500;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.day-item-count {
  font-family: var(--font-body);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.chevron {
  color: var(--color-ink-dim);
  transition: transform var(--motion-panel);
  flex-shrink: 0;
}

.chevron--open {
  transform: rotate(180deg);
}

.day-section-body {
  padding: var(--space-3) var(--space-4);
  background: var(--color-bg);
  border-top: 1px solid var(--color-border);
}

.items-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.item-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-paper);
  padding: var(--space-2) var(--space-3);
  transition: opacity var(--motion-reveal);
}

.item-card--blurred {
  opacity: 0.5;
}

.item-card-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.item-type-badge {
  font-family: var(--font-body);
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  padding: 1px var(--space-2);
  border-radius: var(--radius-pill);
  background: var(--color-border);
  color: var(--color-ink-dim);
  flex-shrink: 0;
}

.item-type-badge--activity {
  background: color-mix(in oklch, var(--color-accent-primary) 15%, transparent);
  color: var(--color-accent-primary);
}
.item-type-badge--meal {
  background: color-mix(
    in oklch,
    var(--color-accent-decorative) 18%,
    transparent
  );
  color: var(--color-accent-decorative);
}
.item-type-badge--transport {
  background: color-mix(in oklch, var(--color-accent-info) 18%, transparent);
  color: var(--color-accent-info);
}
.item-type-badge--stay {
  background: color-mix(in oklch, var(--color-accent-success) 15%, transparent);
  color: var(--color-accent-success);
}
.item-type-badge--shopping {
  background: color-mix(in oklch, var(--color-accent-danger) 15%, transparent);
  color: var(--color-accent-danger);
}
.item-type-badge--rest {
  background: var(--color-border);
  color: var(--color-ink-dim);
}

.item-name {
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink);
  font-weight: 500;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-time {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.item-cost {
  font-family: var(--font-mono);
  font-size: var(--text-xs);
  color: var(--color-ink-dim);
  white-space: nowrap;
}

.item-remove-btn {
  background: transparent;
  border: none;
  color: var(--color-ink-dim);
  font-size: var(--text-xs);
  cursor: pointer;
  padding: 2px;
  border-radius: var(--radius-stamp);
  transition: color var(--motion-feedback);
  flex-shrink: 0;
}

.item-remove-btn:hover {
  color: var(--color-accent-danger);
}

.add-item-form {
  background: var(--color-surface);
  border: 1px solid var(--color-accent-primary);
  border-radius: var(--radius-card);
  padding: var(--space-4);
  box-shadow: var(--shadow-lg);
  position: relative;
  z-index: 1;
  margin-bottom: var(--space-3);
}

@media (prefers-reduced-motion: no-preference) {
  .add-item-form--animated {
    animation: form-pop-in var(--motion-reveal) var(--ease-enter);
  }
}

@keyframes form-pop-in {
  from {
    opacity: 0;
    transform: scale(0.95) translateY(4px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

.add-item-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}

.add-item-btn {
  width: 100%;
  padding: var(--space-2) var(--space-3);
  background: transparent;
  border: 1px dashed var(--color-edge);
  border-radius: var(--radius-paper);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  color: var(--color-ink-dim);
  cursor: pointer;
  transition:
    border-color var(--motion-feedback),
    color var(--motion-feedback),
    background var(--motion-feedback);
  text-align: center;
}

.add-item-btn:hover {
  border-color: var(--color-accent-primary);
  color: var(--color-accent-primary);
  background: color-mix(in oklch, var(--color-accent-primary) 6%, transparent);
}

.booked-checkbox {
  width: 16px;
  height: 16px;
  accent-color: var(--color-accent-primary);
  cursor: pointer;
  flex-shrink: 0;
}

.btn-primary {
  background: var(--color-accent-primary);
  color: var(--color-on-accent);
  border: none;
  border-radius: var(--radius-stamp);
  padding: var(--space-2) var(--space-4);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  font-weight: 500;
  transition: opacity var(--motion-feedback);
}

.btn-primary:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.btn-ghost {
  background: transparent;
  color: var(--color-ink-dim);
  border: none;
  border-radius: var(--radius-stamp);
  padding: var(--space-2) var(--space-4);
  font-family: var(--font-body);
  font-size: var(--text-sm);
  cursor: pointer;
  transition: background var(--motion-feedback);
}

.btn-ghost:hover {
  background: var(--color-border);
}
</style>
