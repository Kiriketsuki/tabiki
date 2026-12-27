<script setup lang="ts">
import { PaperButton } from '@/shared/ui/paper'
import { useTestDayStore } from '../stores/test-day-store'

const store = useTestDayStore()
</script>

<template>
  <PaperButton aria-haspopup="dialog" @click="store.isSheetOpen = true">
    {{ store.test ? 'Change the test' : 'Choose a day' }}
  </PaperButton>
</template>
