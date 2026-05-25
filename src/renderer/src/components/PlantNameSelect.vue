<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { ConfigFCItem } from '../composables/useGameState'

const props = withDefaults(defineProps<{
  modelValue: string
  items: ConfigFCItem[]
  placeholder?: string
}>(), { placeholder: '搜索或选择植物...' })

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

function select(item: ConfigFCItem) {
  emit('update:modelValue', item.packetName)
  search.value = item.display || item.packetName
  isOpen.value = false
}

function onInput() {
  isOpen.value = true
  if (!search.value.trim()) emit('update:modelValue', '')
}

function onFocus() { isOpen.value = true }
function onBlur()  { setTimeout(() => { isOpen.value = false }, 150) }
</script>

<template>
  <div class="relative">
    <input
      v-model="search"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      :placeholder="placeholder"
      class="w-full px-3 py-1.5 bg-gray-700 rounded-lg text-sm text-gray-100 placeholder-gray-500 outline-none focus:ring-1 focus:ring-orange-500"
    />
    <div
      v-if="isOpen"
      class="absolute top-full left-0 right-0 mt-1 z-50 bg-gray-800 border border-gray-600 rounded-lg overflow-hidden shadow-xl"
    >
      <div class="max-h-52 overflow-y-auto">
        <button
          v-for="item in filtered"
          :key="item.packetName"
          @mousedown.prevent="select(item)"
          class="w-full flex items-center gap-2 px-3 py-1.5 hover:bg-gray-700 text-left transition-colors"
          :class="modelValue === item.packetName ? 'bg-orange-700/30' : ''"
        >
          <span class="flex-1 text-sm truncate" :class="modelValue === item.packetName ? 'text-orange-200' : 'text-gray-300'">
            {{ item.display || item.packetName }}
          </span>
          <span class="text-[10px] text-gray-500 shrink-0 font-mono">{{ item.packetName }}</span>
        </button>
        <div v-if="!filtered.length" class="px-3 py-2 text-xs text-gray-500 text-center">无匹配结果</div>
      </div>
      <div v-if="!items.length" class="px-3 py-2 text-xs text-amber-500 text-center border-t border-gray-700">
        暂无数据 — 请先点击「查询配置列表」
      </div>
    </div>
  </div>
</template>
