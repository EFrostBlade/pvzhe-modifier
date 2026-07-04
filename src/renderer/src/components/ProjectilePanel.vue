<script setup lang="ts">
import ConfigProjectiles from './ConfigProjectiles.vue'
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden rounded-xl bg-gray-800">
    <div class="flex items-center gap-1 px-3 pt-2 pb-0 shrink-0 border-b border-gray-700">
      <div class="px-4 py-1.5 text-sm font-medium rounded-t -mb-px border border-gray-700 border-b-gray-800 bg-gray-800 text-white">
        基础属性
      </div>
    </div>
    <ConfigProjectiles class="flex-1 min-h-0" />
  </div>
</template>
