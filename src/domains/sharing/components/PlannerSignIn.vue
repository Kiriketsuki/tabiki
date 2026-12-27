<script setup lang="ts">
import { ref } from 'vue'

defineProps<{ busy: boolean }>()
const emit = defineEmits<{ submit: [email: string, password: string] }>()

const email = ref('')
const password = ref('')

function submit(): void {
  emit('submit', email.value.trim(), password.value)
  // The app never keeps the password.
  password.value = ''
}
</script>

<template>
  <form class="planner-sign-in" @submit.prevent="submit">
    <p>
      Only you sign in, and only once on this phone. Your group opens the link
      with no account.
    </p>
    <label>
      <span>Email</span>
      <input
        v-model="email"
        type="email"
        name="email"
        autocomplete="username"
        required
      />
    </label>
    <label>
      <span>Password</span>
      <input
        v-model="password"
        type="password"
        name="password"
        autocomplete="current-password"
        required
      />
    </label>
    <button type="submit" :disabled="busy">
      {{ busy ? 'Please wait…' : 'Sign in' }}
    </button>
  </form>
</template>

<style scoped>
.planner-sign-in {
  display: grid;
  gap: var(--space-3);
  max-width: 24rem;
}

.planner-sign-in label span {
  display: block;
  margin-bottom: var(--space-1);
  font-size: var(--text-sm);
  font-weight: 600;
}

.planner-sign-in input {
  width: 100%;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-ink-dim);
  border-radius: var(--radius-paper);
  background: var(--color-card);
  color: var(--color-ink);
  font: inherit;
}

.planner-sign-in button {
  justify-self: start;
  min-height: var(--tap-target);
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--color-ink);
  border-radius: var(--radius-stamp);
  background: var(--color-ink);
  color: var(--color-surface);
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.planner-sign-in button:disabled {
  cursor: wait;
  opacity: 0.6;
}
</style>
