<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import type { CardInfo } from '@/composables/useGameState'
import { useIncrementalList } from '@/composables/useIncrementalList'
import IncrementalListFooter from '@/components/IncrementalListFooter.vue'

const props = defineProps<{
  cards: CardInfo[]
  modelValue: string
  emptyText?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'focus-change': [enabled: boolean]
}>()

const open = ref(false)
const search = ref('')
const searchInput = ref<HTMLInputElement | null>(null)

const selected = computed(() => props.cards.find(card => card.name === props.modelValue))
const filteredCards = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  const matches = query
    ? props.cards.filter(card => `${card.display} ${card.name}`.toLocaleLowerCase().includes(query))
    : [...props.cards]
  const selectedIndex = matches.findIndex(card => card.name === props.modelValue)
  if (selectedIndex > 0) matches.unshift(...matches.splice(selectedIndex, 1))
  return matches
})
const {
  items: visibleCards,
  total: filteredCardCount,
  loadMore: loadMoreCards
} = useIncrementalList(filteredCards)

function togglePicker() {
  if (open.value) {
    closePicker()
    return
  }
  open.value = true
  emit('focus-change', true)
  void nextTick(() => searchInput.value?.focus())
}

function closePicker() {
  open.value = false
  search.value = ''
  searchInput.value?.blur()
  emit('focus-change', false)
}

function choose(card: CardInfo) {
  emit('update:modelValue', card.name)
  closePicker()
}

onBeforeUnmount(() => {
  if (open.value) emit('focus-change', false)
})
</script>

<template>
  <div class="card-picker">
    <button class="picker-trigger" type="button" :disabled="cards.length === 0" @click="togglePicker">
      <span class="min-w-0 flex-1 text-left">
        <b class="block truncate">{{ selected?.display || modelValue || emptyText || '卡牌列表加载中' }}</b>
        <small v-if="selected?.display" class="block truncate">{{ selected.name }}</small>
      </span>
      <span class="picker-count">{{ cards.length || '...' }}</span>
      <span class="picker-arrow" :class="open ? 'open' : ''">⌄</span>
    </button>

    <div v-if="open" class="picker-panel">
      <div class="picker-search-row">
        <input
          ref="searchInput"
          v-model="search"
          class="picker-search"
          type="search"
          inputmode="search"
          enterkeyhint="search"
          placeholder="搜索中文名或内部名"
        />
        <button type="button" class="picker-close" @click="closePicker">×</button>
      </div>
      <div class="picker-results">
        <button
          v-for="card in visibleCards"
          :key="card.name"
          type="button"
          class="picker-item"
          :class="card.name === modelValue ? 'selected' : ''"
          @click="choose(card)"
        >
          <span class="min-w-0 flex-1">
            <b class="block truncate">{{ card.display || card.name }}</b>
            <small class="block truncate">{{ card.name }}</small>
          </span>
          <span class="shrink-0 text-amber-300">{{ card.cost }}</span>
        </button>
        <p v-if="filteredCardCount === 0" class="p-3 text-center text-xs text-slate-500">无匹配卡牌</p>
        <IncrementalListFooter :shown="visibleCards.length" :total="filteredCardCount" @more="loadMoreCards" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.card-picker {
  @apply relative;
}

.picker-trigger {
  @apply flex min-h-12 w-full items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 disabled:opacity-60;
}

.picker-trigger small,
.picker-item small {
  @apply mt-0.5 text-[10px] font-normal text-slate-500;
}

.picker-count {
  @apply shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400;
}

.picker-arrow {
  @apply shrink-0 text-lg text-slate-400 transition-transform;
}

.picker-arrow.open {
  @apply rotate-180;
}

.picker-panel {
  @apply mt-1.5 overflow-hidden rounded-lg border border-slate-600 bg-slate-950 shadow-xl;
}

.picker-search-row {
  @apply flex gap-1.5 border-b border-slate-800 p-2;
}

.picker-search {
  @apply h-10 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-white outline-none focus:border-blue-500;
}

.picker-close {
  @apply h-10 w-10 shrink-0 rounded-md bg-slate-800 text-xl text-slate-300;
}

.picker-results {
  @apply max-h-52 overflow-y-auto overscroll-contain;
}

.picker-item {
  @apply flex min-h-12 w-full items-center gap-2 border-b border-slate-900 px-3 py-2 text-left text-xs text-slate-200 last:border-b-0;
}

.picker-item.selected {
  @apply bg-blue-950 text-blue-100;
}
</style>
