<script setup lang="ts">
defineProps<{ trips: readonly string[]; files: readonly string[] }>()
</script>

<template>
  <div v-if="trips.length" role="alert">
    Tabiki could not back up these trips.
    <ul>
      <li v-for="(name, index) in trips" :key="index">
        <bdi>{{ name }}</bdi>
      </li>
    </ul>
  </div>
  <div v-if="files.length" role="alert">
    Tabiki could not copy these files.
    <ul>
      <li v-for="(name, index) in files" :key="index">
        <bdi>{{ name }}</bdi>
      </li>
    </ul>
  </div>
</template>
