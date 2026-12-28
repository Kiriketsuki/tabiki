<script setup lang="ts">
import { MAX_NAME } from '@/domains/sharing/planner-name'
import { PaperField } from '@/shared/ui/paper'

defineProps<{ disabled: boolean }>()
const name = defineModel<string>({ required: true })
const emit = defineEmits<{ save: [] }>()
</script>

<template>
  <PaperField
    v-model="name"
    label="Your name for the group"
    help='Each person with the link can read it, for example in "Ana has the code". The server cannot read it. You can leave this empty.'
    type="text"
    autocomplete="given-name"
    placeholder="for example Ana"
    :maxlength="MAX_NAME"
    :disabled="disabled"
    @change="emit('save')"
  />
</template>
