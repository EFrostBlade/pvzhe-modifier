<script setup lang="ts">
defineProps<{
  shown: number
  total: number
}>()

const emit = defineEmits<{
  more: []
}>()
</script>

<template>
  <div v-if="total > 0" class="incremental-list-footer">
    <span>{{ shown }} / {{ total }}</span>
    <button
      v-if="shown < total"
      type="button"
      aria-label="加载更多列表项"
      @mousedown.prevent
      @click="emit('more')"
    >加载更多</button>
  </div>
</template>

<style scoped>
.incremental-list-footer {
  @apply sticky bottom-0 flex min-h-10 items-center justify-between border-t border-gray-700 bg-gray-900 px-3 text-[10px] text-gray-500;
}

.incremental-list-footer button {
  @apply min-h-8 rounded bg-gray-700 px-3 text-xs font-medium text-gray-200;
}
</style>
