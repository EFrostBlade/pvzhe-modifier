<script setup lang="ts">
import { computed, ref } from 'vue'
import type { CardInfo } from '@/composables/useGameState'
import OverlayCardPicker from './OverlayCardPicker.vue'
import type { RecentCard } from './mobilePreferences'
import { buildPlacementGrid, buildPlacementLines } from './placementCoordinates'

type CardType = 'plant' | 'zombie'

const props = defineProps<{
  cards: CardInfo[]
  recentCards: RecentCard[]
  cardType: CardType
  cardName: string
  plantX: number
  plantY: number
  zombieLine: number
  catalogMessage: string
  catalogLoading: boolean
  connected: boolean
  pending: boolean
}>()

const emit = defineEmits<{
  'update:cardType': [value: CardType]
  'update:cardName': [value: string]
  'update:plantX': [value: number]
  'update:plantY': [value: number]
  'update:zombieLine': [value: number]
  'select-recent': [card: RecentCard]
  refresh: []
  'focus-change': [enabled: boolean]
  place: [options: { cells?: Array<{ x: number; y: number }>; lines?: number[]; xOffset?: number }]
}>()

const selectedCells = ref<string[]>([])
const selectedLines = ref<number[]>([])
const xOffset = ref(0)
const gridCells = buildPlacementGrid(9, 6)
const lineOptions = buildPlacementLines(9)
const selectedCellSet = computed(() => new Set(selectedCells.value))
const selectedLineSet = computed(() => new Set(selectedLines.value))

function step(value: number, delta: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value + delta))
}

function toggleCell(x: number, y: number) {
  const key = `${x},${y}`
  selectedCells.value = selectedCellSet.value.has(key)
    ? selectedCells.value.filter(item => item !== key)
    : [...selectedCells.value, key]
}

function toggleLine(line: number) {
  selectedLines.value = selectedLineSet.value.has(line)
    ? selectedLines.value.filter(item => item !== line)
    : [...selectedLines.value, line]
}

function placeSelected() {
  if (props.cardType === 'plant') {
    const cells = selectedCells.value.map(value => {
      const [x, y] = value.split(',').map(Number)
      return { x, y }
    })
    emit('place', cells.length ? { cells } : {})
    return
  }
  emit('place', {
    lines: selectedLines.value.length ? [...selectedLines.value] : undefined,
    xOffset: Number(xOffset.value) || 0
  })
}
</script>

<template>
  <div class="space-y-2.5">
    <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
      <button
        v-for="card in recentCards"
        :key="card.name"
        class="recent-card"
        @click="emit('select-recent', card)"
      >{{ card.type === 'zombie' ? '僵' : '植' }} · {{ card.display || card.name }}</button>
    </div>
    <div class="grid grid-cols-2 gap-1.5">
      <button class="segment" :class="cardType === 'plant' ? 'active' : ''" @click="emit('update:cardType', 'plant')">放置植物</button>
      <button class="segment" :class="cardType === 'zombie' ? 'active red' : ''" @click="emit('update:cardType', 'zombie')">生成僵尸</button>
    </div>
    <div class="catalog-state">
      <span class="truncate">{{ catalogMessage }}</span>
      <button type="button" :disabled="!connected || catalogLoading" @click="emit('refresh')">{{ catalogLoading ? '加载中' : '刷新' }}</button>
    </div>
    <OverlayCardPicker
      :model-value="cardName"
      :cards="cards"
      empty-text="卡片列表尚未就绪"
      @update:model-value="emit('update:cardName', $event)"
      @focus-change="emit('focus-change', $event)"
    />

    <template v-if="cardType === 'plant'">
      <div class="stepper-row">
        <span>列 X</span>
        <button @click="emit('update:plantX', step(plantX, -1, 1, 16))">−</button>
        <b>{{ plantX }}</b>
        <button @click="emit('update:plantX', step(plantX, 1, 1, 16))">＋</button>
      </div>
      <div class="stepper-row">
        <span>行 Y</span>
        <button @click="emit('update:plantY', step(plantY, -1, 1, 9))">−</button>
        <b>{{ plantY }}</b>
        <button @click="emit('update:plantY', step(plantY, 1, 1, 9))">＋</button>
      </div>
      <details class="placement-grid-panel">
        <summary>多点网格 <span>{{ selectedCells.length }}</span></summary>
        <div class="placement-grid">
          <button
            v-for="cell in gridCells"
            :key="`${cell.x},${cell.y}`"
            :class="selectedCellSet.has(`${cell.x},${cell.y}`) ? 'selected' : ''"
            @click="toggleCell(cell.x, cell.y)"
          >{{ cell.x }},{{ cell.y }}</button>
        </div>
        <button v-if="selectedCells.length" class="clear-selection" @click="selectedCells = []">清空选择</button>
      </details>
    </template>
    <template v-else>
      <div class="stepper-row">
        <span>行 Line</span>
        <button @click="emit('update:zombieLine', step(zombieLine, -1, 1, 9))">−</button>
        <b>{{ zombieLine }}</b>
        <button @click="emit('update:zombieLine', step(zombieLine, 1, 1, 9))">＋</button>
      </div>
      <div class="line-picker">
        <button v-for="line in lineOptions" :key="line" :class="selectedLineSet.has(line) ? 'selected' : ''" @click="toggleLine(line)">{{ line }}</button>
      </div>
      <label class="offset-row">X Offset<input v-model.number="xOffset" type="number" step="0.5" /></label>
    </template>
    <button class="action w-full" :class="cardType === 'plant' ? 'green' : 'red'" :disabled="!connected || !cardName || pending" @click="placeSelected">
      {{ pending ? '等待回包' : cardType === 'plant' ? '放置植物' : '生成僵尸' }}
    </button>
  </div>
</template>

<style scoped>
.recent-card {
  @apply shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300;
}

.segment {
  @apply rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-400;
}

.segment.active { @apply border-emerald-600 bg-emerald-950 text-emerald-100; }
.segment.active.red { @apply border-red-700 bg-red-950 text-red-100; }

.catalog-state {
  @apply flex min-h-8 items-center gap-2 rounded-md bg-slate-950 px-2 text-[10px] text-slate-500;
}

.catalog-state span { @apply min-w-0 flex-1; }
.catalog-state button { @apply shrink-0 rounded bg-slate-800 px-2 py-1 text-slate-300 disabled:opacity-40; }

.stepper-row {
  @apply grid grid-cols-[1fr_2.5rem_2.5rem_2.5rem] items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs;
}

.stepper-row button { @apply h-9 rounded-md bg-slate-700 text-lg text-white; }
.stepper-row b { @apply text-center text-base text-blue-200; }

.action {
  @apply min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-40;
}

.action.green { @apply bg-emerald-700; }
.action.red { @apply bg-red-800; }

.placement-grid-panel { @apply rounded-md border border-slate-800 bg-slate-900 p-2; }
.placement-grid-panel summary { @apply flex cursor-pointer items-center justify-between text-xs text-slate-400; }
.placement-grid-panel summary span { @apply rounded bg-blue-950 px-2 py-0.5 text-blue-300; }
.placement-grid { @apply mt-2 grid grid-cols-9 gap-1; }
.placement-grid button { @apply aspect-square min-w-0 rounded bg-slate-800 text-[8px] text-slate-500; }
.placement-grid button.selected { @apply bg-emerald-700 text-white; }
.clear-selection { @apply mt-2 min-h-9 w-full rounded-md bg-slate-800 text-xs text-slate-300; }
.line-picker { @apply grid grid-cols-9 gap-1; }
.line-picker button { @apply aspect-square rounded-md bg-slate-800 text-xs text-slate-400; }
.line-picker button.selected { @apply bg-red-700 text-white; }
.offset-row { @apply flex min-h-10 items-center gap-2 rounded-md border border-slate-800 bg-slate-900 px-2 text-[10px] text-slate-500; }
.offset-row input { @apply min-w-0 flex-1 bg-transparent text-right text-xs text-white outline-none; }
</style>
