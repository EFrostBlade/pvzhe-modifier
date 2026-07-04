<script setup lang="ts">
import { computed } from 'vue'
import { propertyTooltip } from '../utils/propertyTooltips'

const props = withDefaults(defineProps<{
  propKey: string
  label: string
  labelClass?: string
  side?: 'left' | 'right'
}>(), {
  labelClass: '',
  side: 'left',
})

const tooltip = computed(() => propertyTooltip(props.propKey))
const sideClass = computed(() => props.side === 'right' ? 'left-0' : 'right-0')
</script>

<template>
  <span :class="['inline-flex min-w-0 items-center gap-1', labelClass]">
    <span class="truncate">{{ label }}</span>
    <span class="group relative inline-flex shrink-0">
      <button
        type="button"
        class="inline-flex h-4 w-4 items-center justify-center rounded-full border border-gray-500 text-[10px] leading-none text-gray-400 outline-none hover:border-blue-400 hover:text-blue-300 focus:border-blue-400 focus:text-blue-300 focus:ring-1 focus:ring-blue-500"
        :aria-label="`${label}(${propKey})属性说明`"
      >?</button>
      <span
        role="tooltip"
        :class="[
          'pointer-events-none absolute bottom-full z-50 mb-1 hidden w-72 rounded-lg border border-gray-600 bg-gray-950 px-3 py-2 text-left text-xs shadow-xl group-hover:block group-focus-within:block',
          sideClass,
        ]"
      >
        <span class="block text-gray-100">
          {{ label }} <span class="font-mono text-gray-500">({{ propKey }})</span>
        </span>
        <span class="mt-1 block whitespace-normal leading-relaxed text-gray-300">{{ tooltip }}</span>
      </span>
    </span>
  </span>
</template>