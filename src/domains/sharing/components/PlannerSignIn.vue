<script setup lang="ts">
import { ref } from 'vue'
import { PaperButton, PaperField } from '@/shared/ui/paper'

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
    <PaperField
      v-model="email"
      label="Email"
      type="email"
      name="email"
      autocomplete="username"
      required
    />
    <PaperField
      v-model="password"
      label="Password"
      type="password"
      name="password"
      autocomplete="current-password"
      required
    />
    <PaperButton type="submit" kind="primary" :busy="busy">
      {{ busy ? 'Please wait…' : 'Sign in' }}
    </PaperButton>
  </form>
</template>

<style scoped>
.planner-sign-in {
  display: grid;
  gap: var(--paper-margin);
}
</style>
