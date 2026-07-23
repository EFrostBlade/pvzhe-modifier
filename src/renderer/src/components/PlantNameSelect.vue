<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { ConfigFCItem } from '../composables/useGameState'
import { useIncrementalList } from '../composables/useIncrementalList'
import IncrementalListFooter from './IncrementalListFooter.vue'

const props = withDefaults(defineProps<{
  modelValue: string
  items: ConfigFCItem[]
  placeholder?: string
  disabled?: boolean
}>(), { placeholder: '搜索或选择植物...', disabled: false })

const emit = defineEmits<{ 'update:modelValue': [v: string] }>()

const search = ref('')
const isOpen = ref(false)

// 同步外部 modelValue → 显示文字
watch(() => props.modelValue, v => {
  if (isOpen.value) return
  const item = props.items.find(i => i.packetName === v)
  search.value = v ? (item ? (item.display || item.packetName) : v) : ''
}, { immediate: true })

// 当 items 加载后补全显示文字
watch(() => props.items, items => {
  if (!props.modelValue) return
  const item = items.find(i => i.packetName === props.modelValue)
  if (item && !search.value) search.value = item.display || item.packetName
})

const filtered = computed(() => {
  const q = search.value.toLowerCase()
  if (!q) return props.items
  return props.items.filter(i =>
    i.packetName.toLowerCase().includes(q) ||
    (i.display ?? '').toLowerCase().includes(q)
  )
})
const {
  items: visibleItems,
  total: filteredCount,
  loadMore
} = useIncrementalList(filtered)

function select(item: ConfigFCItem) {
  if (props.disabled) return
  emit('update:modelValue', item.packetName)
  search.value = item.display || item.packetName
  isOpen.value = false
}

function onInput() {
  if (props.disabled) return
  isOpen.value = true
  if (!search.value.trim()) emit('update:modelValue', '')
}

function onFocus() { if (!props.disabled) isOpen.value = true }
function onBlur()  { setTimeout(() => { isOpen.value = false }, 150) }

watch(() => props.disabled, disabled => {
  if (disabled) isOpen.value = false
})
</script>

<template>
  <div class="relative">
    <input
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      :placeholder="placeholder"
      :disabled="disabled"
      class="w-full px-3 py-1.5 bg-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 outline-none focus:ring-1 focus:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50"
    />
    <div
      v-if="isOpen"
      class="absolute top-full left-0 right-0 mt-1 z-50 bg-gray-800 border border-gray-600 rounded-lg overflow-hidden shadow-xl"
    >
      <div class="max-h-52 overflow-y-auto">
        <button
          v-for="item in visibleItems"
          :key="item.packetName"
          :disabled="disabled"
          @mousedown.prevent="select(item)"
          class="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-gray-700 text-left transition-colors disabled:opacity-50"
          :class="modelValue === item.packetName ? 'bg-orange-700/30' : ''"
        >
          <span class="flex-1 text-sm truncate" :class="modelValue === item.packetName ? 'text-orange-200' : 'text-gray-300'">
            {{ item.display || item.packetName }}
          </span>
          <span class="text-[10px] text-gray-500 shrink-0 font-mono">{{ item.packetName }}</span>
        </button>
        <div v-if="!filteredCount" class="px-3 py-2 text-xs text-gray-500 text-center">无匹配结果</div>
        <IncrementalListFooter :shown="visibleItems.length" :total="filteredCount" @more="loadMore" />
      </div>
      <div v-if="!items.length" class="px-3 py-2 text-xs text-amber-500 text-center border-t border-gray-700">
        暂无数据 — 请先点击「查询配置列表」
      </div>
    </div>
  </div>
</template>
