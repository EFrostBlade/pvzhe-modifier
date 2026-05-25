<script setup lang="ts">
import { ref } from 'vue'

type BadgeColor = 'orange' | 'yellow' | 'blue' | 'purple' | 'green' | 'red' | 'gray' | 'teal'

const BADGE_CLASS: Record<BadgeColor, string> = {
  orange: 'bg-orange-900 text-orange-200',
  yellow: 'bg-yellow-900 text-yellow-200',
  blue:   'bg-blue-900 text-blue-200',
  purple: 'bg-purple-900 text-purple-200',
  green:  'bg-green-900 text-green-200',
  red:    'bg-red-900 text-red-200',
  gray:   'bg-gray-600 text-gray-200',
  teal:   'bg-teal-900 text-teal-200',
}

const props = withDefaults(defineProps<{
  badge: string
  title: string
  color?: BadgeColor
  defaultOpen?: boolean
}>(), { color: 'orange', defaultOpen: true })

const open = ref(props.defaultOpen)
</script>

<template>
  <section class="border border-gray-700 rounded-xl">
    <button
      @click="open = !open"
      class="w-full flex items-center px-4 py-2.5 bg-gray-700/50 hover:bg-gray-700 transition-colors text-left gap-2"
      :class="open ? 'rounded-t-xl' : 'rounded-xl'"
    >
      <span :class="['text-xs font-mono rounded px-2 py-0.5', BADGE_CLASS[color!]]">{{ badge }}</span>
      <span class="text-sm text-gray-300 flex-1">{{ title }}</span>
      <slot name="header-extra" />
      <span class="text-gray-500 text-xs ml-2">{{ open ? '▲' : '▼' }}</span>
    </button>
    <div v-show="open" class="p-4 rounded-b-xl overflow-hidden">
      <slot />
    </div>
  </section>
</template>
