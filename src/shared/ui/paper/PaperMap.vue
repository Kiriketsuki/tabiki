<template>
  <figure class="paper-map">
    <div><slot /></div>
    <figcaption v-if="$slots.margin"><slot name="margin" /></figcaption>
  </figure>
</template>
