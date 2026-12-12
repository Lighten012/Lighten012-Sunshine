<script setup>
defineProps({ name: { type: String, required: true } })
const paths = {
  minimize: 'M5 12h14',
  close: 'M5 5l14 14M19 5 5 19',
  copy: 'M9 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2ZM4 16H3V3h13v1',
  check: 'm4 12 5 5L20 6',
  device: 'M4 4h16v12H4zM8 20h8m-4-4v4',
  visible: 'M2 12q10-15 20 0-10 15-20 0Zm7 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  hidden: 'M3 3l18 18M5 6.5Q3 9 2 12q7 11 15 5M9 5q8-2 13 7l-2 3m-11-5q-1 6 5 5',
  refresh: 'M20 10a8 8 0 1 0-.8 6M20 4v6h-6',
  shield: 'M12 2Q8 5 4 5v6q0 7 8 11 8-4 8-11V5q-4 0-8-3Zm-3.5 9.5 2.5 2.4 5-5',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3m-4 5v2'
}
</script>

<template>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"
       fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path :d="paths[name]" />
  </svg>
</template>
