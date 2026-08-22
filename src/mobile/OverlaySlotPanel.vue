<script setup lang="ts">
import { computed, ref } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import type { CardInfo, SlotInfo } from '@/composables/useGameState'
import OverlayCardPicker from './OverlayCardPicker.vue'
import type { RecentCard } from './mobilePreferences'

type CardType = 'plant' | 'zombie'

const props = defineProps<{
  slots: SlotInfo[]
  cards: CardInfo[]
  recentCards: RecentCard[]
  selectedSlot: number
  cardType: CardType
  cardName: string
  catalogMessage: string
  catalogLoading: boolean
  connected: boolean
  pending: {
    replace: boolean
    cost: boolean
    cooldown: boolean
    bulkCost: boolean
    bulkCooldown: boolean
    count: boolean
  }
  capabilities: {
    checked: boolean
    pending: boolean
    replaceAvailable: boolean
    countAvailable: boolean
    reason: string
  }
}>()

const emit = defineEmits<{
  'update:cardType': [value: CardType]
  'update:cardName': [value: string]
  'select-slot': [slot: SlotInfo]
  'select-recent': [card: RecentCard]
  refresh: []
  probe: []
  'focus-change': [enabled: boolean]
  replace: []
  cost: [value: number]
  cooldown: [value: number]
  'bulk-cost': [value: number]
  'bulk-cooldown': [value: number]
  count: [value: number]
}>()

const activeSlot = computed(() => props.slots.find(slot => slot.slot === props.selectedSlot) ?? null)
const costValue = ref(0)
const cooldownValue = ref(0)
const countValue = ref(10)
</script>

<template>
  <div class="space-y-2.5">
    <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
      <button
        v-for="card in recentCards"
        :key="card.name"
        class="recent-card"
        @click="emit('select-recent', card)"
      >{{ card.display || card.name }}</button>
    </div>
    <div v-if="slots.length" class="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
      <button
        v-for="slot in slots"
        :key="slot.slot"
        class="slot-item"
        :class="selectedSlot === slot.slot ? 'selected' : ''"
        @click="emit('select-slot', slot)"
      >
        <span class="text-slate-500">槽 {{ slot.slot }}</span>
        <b class="block truncate">{{ slot.display || slot.name }}</b>
        <small class="text-slate-500">☀{{ slot.cost }} · {{ slot.cooldown }}s</small>
      </button>
    </div>
    <p v-else class="rounded-md bg-slate-900 p-2 text-xs text-slate-500">进入战斗后显示卡槽</p>

    <div class="grid grid-cols-2 gap-1.5">
      <button class="segment" :class="cardType === 'plant' ? 'active' : ''" @click="emit('update:cardType', 'plant')">植物卡</button>
      <button class="segment" :class="cardType === 'zombie' ? 'active red' : ''" @click="emit('update:cardType', 'zombie')">僵尸卡</button>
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
    <div class="slot-capability-row">
      <p class="slot-capability-state" :class="capabilities.checked && (!capabilities.replaceAvailable || !capabilities.countAvailable) ? 'warn' : ''">
        {{ capabilities.reason }}
      </p>
      <button type="button" class="slot-capability-refresh" title="重新探测卡槽能力" aria-label="重新探测卡槽能力" :disabled="!connected || capabilities.pending" @click="emit('probe')">
        <RefreshCw :size="14" />
      </button>
    </div>
    <button class="action blue w-full" :disabled="!connected || !activeSlot || !cardName || pending.replace || capabilities.pending || !capabilities.checked || !capabilities.replaceAvailable" @click="emit('replace')">{{ pending.replace ? '等待回包' : capabilities.pending || !capabilities.checked ? '探测中' : '替换当前卡槽' }}</button>
    <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      <button class="action slate" :disabled="!connected || pending.cost" @click="emit('cost', 0)">{{ pending.cost ? '等待回包' : '费用 0' }}</button>
      <button class="action slate" :disabled="!connected || pending.cost" @click="emit('cost', 1)">{{ pending.cost ? '等待回包' : '费用 1' }}</button>
      <button class="action slate" :disabled="!connected || pending.cooldown" @click="emit('cooldown', 0)">{{ pending.cooldown ? '等待回包' : '冷却 0' }}</button>
      <button class="action slate" :disabled="!connected || pending.cooldown" @click="emit('cooldown', 0.1)">{{ pending.cooldown ? '等待回包' : '冷却 0.1s' }}</button>
    </div>
    <div class="batch-row">
      <label>费用<input v-model.number="costValue" type="number" step="1" /></label>
      <button :disabled="!connected || !activeSlot || pending.cost" @click="emit('cost', costValue)">{{ pending.cost ? '等待中' : '当前槽' }}</button>
      <button :disabled="!connected || slots.length === 0 || pending.bulkCost" @click="emit('bulk-cost', costValue)">{{ pending.bulkCost ? '等待中' : '全部槽' }}</button>
    </div>
    <div class="batch-row">
      <label>冷却<input v-model.number="cooldownValue" type="number" min="0" step="0.1" /></label>
      <button :disabled="!connected || !activeSlot || pending.cooldown" @click="emit('cooldown', cooldownValue)">{{ pending.cooldown ? '等待中' : '当前槽' }}</button>
      <button :disabled="!connected || slots.length === 0 || pending.bulkCooldown" @click="emit('bulk-cooldown', cooldownValue)">{{ pending.bulkCooldown ? '等待中' : '全部槽' }}</button>
    </div>
    <div class="grid grid-cols-3 gap-1.5">
      <button class="action amber" :disabled="!connected || pending.count || capabilities.pending || !capabilities.checked || !capabilities.countAvailable || slots.length === 0 || slots.length >= 7" @click="emit('count', 7)">{{ pending.count ? '等待回包' : capabilities.pending || !capabilities.checked ? '探测中' : '扩至 7 格' }}</button>
      <button class="action amber" :disabled="!connected || pending.count || capabilities.pending || !capabilities.checked || !capabilities.countAvailable || slots.length === 0 || slots.length >= 10" @click="emit('count', 10)">{{ pending.count ? '等待回包' : capabilities.pending || !capabilities.checked ? '探测中' : '扩至 10 格' }}</button>
      <button class="action amber" :disabled="!connected || pending.count || capabilities.pending || !capabilities.checked || !capabilities.countAvailable || slots.length === 0 || slots.length >= 16" @click="emit('count', 16)">{{ pending.count ? '等待回包' : capabilities.pending || !capabilities.checked ? '探测中' : '扩至 16 格' }}</button>
    </div>
    <div class="batch-row count-row">
      <label>格数<input v-model.number="countValue" type="number" :min="slots.length + 1" max="16" step="1" /></label>
      <button :disabled="!connected || pending.count || capabilities.pending || !capabilities.checked || !capabilities.countAvailable || slots.length === 0 || countValue <= slots.length || countValue > 16" @click="emit('count', countValue)">{{ pending.count ? '等待回包' : capabilities.pending || !capabilities.checked ? '探测中' : '扩展卡槽' }}</button>
    </div>
  </div>
</template>

<style scoped>
.recent-card {
  @apply shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300;
}

.slot-item {
  @apply rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-left text-xs text-slate-300;
}

.slot-item.selected {
  @apply border-blue-500 text-blue-100;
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
.slot-capability-state { @apply min-w-0 flex-1 rounded-md bg-slate-950 px-2 py-1.5 text-[10px] text-emerald-300; }
.slot-capability-state.warn { @apply text-amber-300; }
.slot-capability-row { @apply flex min-w-0 items-stretch gap-1.5; }
.slot-capability-refresh { @apply flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-800 text-slate-300 disabled:opacity-40; }

.action {
  @apply min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-40;
}

.action.blue { @apply bg-blue-700; }
.action.slate { @apply bg-slate-700; }
.action.amber { @apply bg-amber-700; }

.batch-row { @apply grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1.5; }
.batch-row label { @apply flex min-h-10 min-w-0 items-center gap-2 rounded-md border border-slate-800 bg-slate-900 px-2 text-[10px] text-slate-500; }
.batch-row input { @apply min-w-0 flex-1 bg-transparent text-right text-xs text-white outline-none; }
.batch-row button { @apply min-h-10 rounded-md bg-slate-700 px-3 text-xs font-semibold text-white disabled:opacity-40; }
.count-row { @apply grid-cols-[minmax(0,1fr)_minmax(7rem,1fr)]; }
</style>
