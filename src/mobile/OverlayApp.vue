<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { rememberVasePreviewOverlayPreference, useGameState, type SlotInfo } from '@/composables/useGameState'
import { useWebSocket } from '@/composables/useWebSocket'
import {
  buildQuickActionCommand,
  loadQuickActionIds,
  loadRecentCards,
  QUICK_ACTIONS_STORAGE_KEY,
  RECENT_CARDS_STORAGE_KEY,
  rememberRecentCard,
  resolveQuickActions,
  type BooleanStatusKey,
  type MobileQuickActionDefinition,
  type RecentCard
} from './mobilePreferences'

type OverlayTab = 'quick' | 'battle' | 'resource' | 'slots' | 'place' | 'settings'
type CardType = 'plant' | 'zombie'
type OverlaySize = 'compact' | 'normal' | 'large'

declare global {
  interface Window {
    OverlayWsCheat?: {
      collapse(): void
      close(): void
      getSettings(): string
      updateSettings(size: string, opacity: number): void
    }
  }
}
type ToggleItem = {
  id: string
  label: string
  key: BooleanStatusKey
  cmd: string
  experimental?: boolean
}

const { status, isConnected, connect, sendJSON, setTargetUrl, onMessage } = useWebSocket()
const {
  gameStatus,
  plants,
  zombies,
  getStatus,
  queryPlants,
  queryZombies
} = useGameState()

const selectedTab = ref<OverlayTab>('quick')
const pending = reactive<Record<string, boolean>>({})
const pendingCmd = reactive<Record<string, string>>({})
const feedback = ref('等待连接游戏')
const feedbackTone = ref<'normal' | 'ok' | 'error'>('normal')
const probeOk = ref(false)
const quickActionIds = ref(loadQuickActionIds())
const recentCards = ref(loadRecentCards())
const selectedSlot = ref(0)
const slotCardType = ref<CardType>('plant')
const slotCardName = ref('PlantPeaShooter')
const placeCardType = ref<CardType>('plant')
const placeCardName = ref('PlantPeaShooter')
const plantX = ref(3)
const plantY = ref(2)
const zombieLine = ref(3)
const overlaySize = ref<OverlaySize>('normal')
const overlayOpacity = ref(0.92)
const autoCollapse = ref(localStorage.getItem('pvzhe.overlay.autoCollapse') === 'true')
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>()

const tabs: Array<{ id: OverlayTab; label: string }> = [
  { id: 'quick', label: '常用' },
  { id: 'battle', label: '战斗' },
  { id: 'resource', label: '资源' },
  { id: 'slots', label: '卡槽' },
  { id: 'place', label: '放置' },
  { id: 'settings', label: '设置' }
]

const toggles: ToggleItem[] = [
  { id: 'no_cooldown', label: '无冷却', key: 'no_cooldown', cmd: 'set_no_cooldown' },
  { id: 'no_cost', label: '免费种植', key: 'no_cost', cmd: 'set_no_cost' },
  { id: 'no_fail', label: '不会失败', key: 'no_fail', cmd: 'set_no_fail' },
  { id: 'free_place', label: '自由放置', key: 'free_place', cmd: 'set_free_place' },
  { id: 'pause_spawn', label: '暂停刷怪', key: 'pause_spawn', cmd: 'pause_spawn' },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', key: 'cannon_no_cooldown', cmd: 'set_cannon_no_cooldown' },
  { id: 'free_seedbank', label: '自由选卡', key: 'free_seedbank', cmd: 'set_free_seedbank' },
  { id: 'fog_vision', label: '浓雾透视', key: 'fog_vision', cmd: 'set_fog_vision' },
  { id: 'vase_preview_overlay', label: '固定内容花瓶预览', key: 'vase_preview_overlay', cmd: 'set_vase_preview_overlay', experimental: true },
  { id: 'plant_column', label: '竖排种植', key: 'plant_column', cmd: 'set_plant_column' },
  { id: 'no_thunder_flash', label: '屏蔽雷电', key: 'no_thunder_flash', cmd: 'set_no_thunder_flash' }
]

const quickActions = computed(() => resolveQuickActions(quickActionIds.value))
const slotCards = computed(() => slotCardType.value === 'plant' ? plants.value : zombies.value)
const placeCards = computed(() => placeCardType.value === 'plant' ? plants.value : zombies.value)
const activeSlot = computed(() => gameStatus.slots.find(slot => slot.slot === selectedSlot.value) ?? null)
const connectionLabel = computed(() => {
  if (isConnected.value && probeOk.value) return gameStatus.in_battle ? 'Mod 已生效 · 战斗中' : 'Mod 已生效 · 非战斗'
  if (isConnected.value) return 'WS 已连接 · 探测中'
  if (status.value === 'connecting') return '连接中…'
  return '未连接'
})

const cleanup = onMessage(data => {
  const msg = data as Record<string, unknown>
  if (msg.cmd === 'compat_probe') {
    probeOk.value = msg.status === 'ok'
    feedback.value = probeOk.value ? 'Mod 运行态已确认' : String(msg.message || 'Mod 探测失败')
    feedbackTone.value = probeOk.value ? 'ok' : 'error'
    return
  }

  if (typeof msg.cmd !== 'string' || (msg.status !== 'ok' && msg.status !== 'error')) return
  let matchedPending = false
  for (const id of Object.keys(pendingCmd)) {
    if (!pending[id] || pendingCmd[id] !== msg.cmd) continue
    pending[id] = false
    delete pendingCmd[id]
    clearPendingTimer(id)
    matchedPending = true
  }

  if (msg.cmd === 'get_status' || msg.cmd === 'query_plants' || msg.cmd === 'query_zombies') return
  feedback.value = msg.status === 'ok'
    ? String(msg.message || `${msg.cmd} 已生效`)
    : String(msg.message || `${msg.cmd} 执行失败`)
  feedbackTone.value = msg.status === 'ok' ? 'ok' : 'error'
  if (msg.status === 'ok' && matchedPending && autoCollapse.value) {
    setTimeout(() => window.OverlayWsCheat?.collapse(), 350)
  }
})

watch(isConnected, connected => {
  clearReconnectTimer()
  if (connected) {
    feedback.value = '连接成功，正在确认 Mod'
    feedbackTone.value = 'normal'
    sendJSON({ cmd: 'compat_probe' })
    getStatus()
    queryPlants()
    queryZombies()
  } else {
    probeOk.value = false
    feedback.value = '连接已断开，等待重连'
    feedbackTone.value = 'normal'
  }
})

watch(status, value => {
  if (value === 'failed') scheduleReconnect()
})

watch(selectedTab, () => {
  quickActionIds.value = loadQuickActionIds()
  recentCards.value = loadRecentCards()
})

watch(autoCollapse, value => {
  localStorage.setItem('pvzhe.overlay.autoCollapse', String(value))
})

watch(slotCardType, () => {
  if (!slotCards.value.some(card => card.name === slotCardName.value)) {
    slotCardName.value = slotCards.value[0]?.name || ''
  }
})

watch(placeCardType, () => {
  if (!placeCards.value.some(card => card.name === placeCardName.value)) {
    placeCardName.value = placeCards.value[0]?.name || ''
  }
})

watch([plants, zombies], () => {
  if (!slotCards.value.some(card => card.name === slotCardName.value)) {
    slotCardName.value = slotCards.value[0]?.name || ''
  }
  if (!placeCards.value.some(card => card.name === placeCardName.value)) {
    placeCardName.value = placeCards.value[0]?.name || ''
  }
})

onMounted(() => {
  setTargetUrl('ws://127.0.0.1:19826')
  loadNativeSettings()
  window.addEventListener('storage', onSharedStorageChanged)
  connect()
})

onUnmounted(() => {
  cleanup()
  clearReconnectTimer()
  for (const timer of pendingTimers.values()) clearTimeout(timer)
  pendingTimers.clear()
  window.removeEventListener('storage', onSharedStorageChanged)
})

function run(id: string, payload: Record<string, unknown>) {
  if (!isConnected.value) {
    feedback.value = '游戏未连接，正在重连'
    feedbackTone.value = 'error'
    connect()
    return false
  }
  if (pending[id] || !sendJSON(payload)) return false
  pending[id] = true
  pendingCmd[id] = String(payload.cmd || '')
  clearPendingTimer(id)
  pendingTimers.set(id, setTimeout(() => {
    if (!pending[id]) return
    pending[id] = false
    delete pendingCmd[id]
    pendingTimers.delete(id)
    feedback.value = '指令等待超时，可重试'
    feedbackTone.value = 'error'
  }, 8000))
  feedback.value = '已发送，等待游戏回包'
  feedbackTone.value = 'normal'
  try { navigator.vibrate?.(18) } catch { /* ignore */ }
  return true
}

function toggle(item: ToggleItem) {
  const enabled = !Boolean(gameStatus[item.key])
  if (item.id === 'vase_preview_overlay') rememberVasePreviewOverlayPreference(enabled)
  run(item.id, { cmd: item.cmd, enabled })
}

function runQuick(action: MobileQuickActionDefinition) {
  const payload = buildQuickActionCommand(action, gameStatus)
  if (payload.cmd === 'set_vase_preview_overlay') rememberVasePreviewOverlayPreference(Boolean(payload.enabled))
  run(action.id, payload)
}

function onSharedStorageChanged(event: StorageEvent) {
  if (event.key === QUICK_ACTIONS_STORAGE_KEY) quickActionIds.value = loadQuickActionIds()
  if (event.key === RECENT_CARDS_STORAGE_KEY) recentCards.value = loadRecentCards()
}

function reconnect() {
  if (isConnected.value) {
    sendJSON({ cmd: 'compat_probe' })
    getStatus()
  } else if (status.value !== 'connecting') {
    connect()
  }
}

function scheduleReconnect() {
  clearReconnectTimer()
  reconnectTimer = setTimeout(() => connect(), 5000)
}

function clearReconnectTimer() {
  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer)
    reconnectTimer = null
  }
}

function clearPendingTimer(id: string) {
  const timer = pendingTimers.get(id)
  if (timer) clearTimeout(timer)
  pendingTimers.delete(id)
}

function loadNativeSettings() {
  try {
    const raw = window.OverlayWsCheat?.getSettings()
    if (!raw) return
    const settings = JSON.parse(raw) as { size?: string; opacity?: number }
    if (settings.size === 'compact' || settings.size === 'normal' || settings.size === 'large') {
      overlaySize.value = settings.size
    }
    if (typeof settings.opacity === 'number') {
      overlayOpacity.value = Math.max(0.55, Math.min(1, settings.opacity))
    }
  } catch {
    // Keep defaults when native settings are unavailable.
  }
}

function applyOverlayDisplaySettings() {
  window.OverlayWsCheat?.updateSettings(overlaySize.value, overlayOpacity.value)
}

function setOverlaySize(size: OverlaySize) {
  overlaySize.value = size
  applyOverlayDisplaySettings()
}

function collapseOverlay() {
  window.OverlayWsCheat?.collapse()
}

function closeOverlay() {
  window.OverlayWsCheat?.close()
}

function selectSlot(slot: SlotInfo) {
  selectedSlot.value = slot.slot
  slotCardName.value = slot.name
  slotCardType.value = slot.name.toLowerCase().startsWith('zombie') ? 'zombie' : 'plant'
}

function replaceSlot() {
  if (!slotCardName.value) return
  if (run('set_slot', { cmd: 'set_slot', slot: selectedSlot.value, name: slotCardName.value })) {
    rememberCard(slotCardName.value, slotCardType.value)
  }
}

function setSlotCost(cost: number) {
  run(`slot_cost_${cost}`, { cmd: 'set_packet_cost', slot: selectedSlot.value, cost })
}

function setSlotCooldown(cooldown: number) {
  run(`slot_cooldown_${cooldown}`, { cmd: 'set_packet_cooldown', slot: selectedSlot.value, cooldown })
}

function setSlotCount(count: number) {
  if (gameStatus.slots.length === 0 || count <= gameStatus.slots.length) {
    feedback.value = '仅支持扩展现有卡槽'
    feedbackTone.value = 'error'
    return
  }
  run(`slot_count_${count}`, { cmd: 'set_slot_count', count })
}

function placeSelected() {
  if (!placeCardName.value) return
  if (placeCardType.value === 'plant') {
    if (run('place_plant', {
      cmd: 'place_plant',
      name: placeCardName.value,
      x: plantX.value,
      y: plantY.value
    })) rememberCard(placeCardName.value, 'plant')
  } else {
    if (run('place_zombie', {
      cmd: 'place_zombie',
      name: placeCardName.value,
      line: zombieLine.value
    })) rememberCard(placeCardName.value, 'zombie')
  }
}

function rememberCard(name: string, type: RecentCard['type']) {
  const source = type === 'plant' ? plants.value : zombies.value
  const card = source.find(item => item.name === name)
  recentCards.value = rememberRecentCard({ name, type, display: card?.display || name })
}

function selectRecentCard(card: RecentCard, target: 'slot' | 'place') {
  if (target === 'slot') {
    slotCardType.value = card.type
    slotCardName.value = card.name
  } else {
    placeCardType.value = card.type
    placeCardName.value = card.name
  }
}

function quickActionClass(action: MobileQuickActionDefinition) {
  if (action.statusKey && Boolean(gameStatus[action.statusKey])) return 'enabled'
  if (action.tone === 'danger') return 'danger'
  if (action.tone === 'good') return 'good'
  if (action.tone === 'warn') return 'warn'
  return ''
}

function quickActionState(action: MobileQuickActionDefinition) {
  if (pending[action.id]) return '等待回包'
  if (action.statusKey) return `${action.experimental ? 'Experimental · ' : ''}${Boolean(gameStatus[action.statusKey]) ? 'ON' : 'OFF'}`
  return action.category
}

function step(value: number, delta: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value + delta))
}
</script>

<template>
  <main class="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
    <section class="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-2">
      <button class="flex min-w-0 items-center gap-2 text-left" @click="reconnect">
        <span class="h-2.5 w-2.5 shrink-0 rounded-full" :class="probeOk ? 'bg-emerald-400' : status === 'connecting' || isConnected ? 'bg-amber-400' : 'bg-red-500'" />
        <span class="truncate text-xs font-medium">{{ connectionLabel }}</span>
      </button>
      <div class="flex gap-3 text-xs">
        <span class="text-yellow-200">☀ {{ gameStatus.sun }}</span>
        <span class="text-amber-200">● {{ gameStatus.coins }}</span>
      </div>
    </section>

    <nav class="flex gap-1 overflow-x-auto border-b border-slate-800 bg-slate-900 px-2 py-1.5">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        class="overlay-tab"
        :class="selectedTab === tab.id ? 'active' : ''"
        @click="selectedTab = tab.id"
      >{{ tab.label }}</button>
    </nav>

    <section class="min-h-0 flex-1 overflow-y-auto p-2.5">
      <div v-if="selectedTab === 'quick'" class="grid grid-cols-2 gap-2">
        <button
          v-for="action in quickActions"
          :key="action.id"
          class="overlay-toggle"
          :class="quickActionClass(action)"
          :disabled="pending[action.id]"
          @click="runQuick(action)"
        >
          <span>{{ action.label }}</span>
          <small>{{ quickActionState(action) }}</small>
        </button>
      </div>

      <div v-else-if="selectedTab === 'battle'" class="grid grid-cols-2 gap-2">
        <button
          v-for="item in toggles"
          :key="item.id"
          class="overlay-toggle"
          :class="Boolean(gameStatus[item.key]) ? 'enabled' : ''"
          :disabled="pending[item.id]"
          @click="toggle(item)"
        >
          <span>{{ item.label }}</span>
          <small>{{ item.experimental ? 'Experimental · ' : '' }}{{ pending[item.id] ? '等待回包' : Boolean(gameStatus[item.key]) ? 'ON' : 'OFF' }}</small>
        </button>
        <button class="overlay-action amber" @click="run('clear_craters', { cmd: 'clear_craters' })">清除弹坑</button>
        <button class="overlay-action slate col-span-2" @click="getStatus">刷新状态</button>
      </div>

      <div v-else-if="selectedTab === 'resource'" class="grid grid-cols-2 gap-2">
        <button class="overlay-action blue" @click="run('sun_50', { cmd: 'add_sun', value: 50 })">+50 阳光</button>
        <button class="overlay-action blue" @click="run('sun_500', { cmd: 'add_sun', value: 500 })">+500 阳光</button>
        <button class="overlay-action blue" @click="run('sun_5000', { cmd: 'add_sun', value: 5000 })">+5000 阳光</button>
        <button class="overlay-action blue" @click="run('sun_max', { cmd: 'set_sun', value: 9999 })">阳光拉满</button>
        <button class="overlay-action green" @click="run('coin_5000', { cmd: 'add_coin', value: 5000 })">+5000 金币</button>
        <button class="overlay-action green" @click="run('crystal_10', { cmd: 'add_crystal', value: 10 })">+10 水晶</button>
      </div>

      <div v-else-if="selectedTab === 'slots'" class="space-y-2.5">
        <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="card in recentCards"
            :key="card.name"
            class="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300"
            @click="selectRecentCard(card, 'slot')"
          >{{ card.display || card.name }}</button>
        </div>
        <div v-if="gameStatus.slots.length" class="grid grid-cols-2 gap-1.5">
          <button
            v-for="slot in gameStatus.slots"
            :key="slot.slot"
            class="rounded-md border bg-slate-900 px-2 py-1.5 text-left text-xs"
            :class="selectedSlot === slot.slot ? 'border-blue-500 text-blue-100' : 'border-slate-700 text-slate-300'"
            @click="selectSlot(slot)"
          >
            <span class="text-slate-500">槽 {{ slot.slot }}</span>
            <b class="block truncate">{{ slot.display || slot.name }}</b>
            <small class="text-slate-500">☀{{ slot.cost }} · {{ slot.cooldown }}s</small>
          </button>
        </div>
        <p v-else class="rounded-md bg-slate-900 p-2 text-xs text-slate-500">进入战斗后显示卡槽</p>

        <div class="grid grid-cols-2 gap-1.5">
          <button class="segment" :class="slotCardType === 'plant' ? 'active' : ''" @click="slotCardType = 'plant'">植物卡</button>
          <button class="segment" :class="slotCardType === 'zombie' ? 'active red' : ''" @click="slotCardType = 'zombie'">僵尸卡</button>
        </div>
        <select v-model="slotCardName" class="overlay-select">
          <option v-for="card in slotCards" :key="card.name" :value="card.name">{{ card.display || card.name }}</option>
        </select>
        <button class="overlay-action blue w-full" :disabled="!activeSlot || !slotCardName" @click="replaceSlot">替换当前卡槽</button>
        <div class="grid grid-cols-2 gap-1.5">
          <button class="overlay-action slate" @click="setSlotCost(0)">费用 0</button>
          <button class="overlay-action slate" @click="setSlotCost(1)">费用 1</button>
          <button class="overlay-action slate" @click="setSlotCooldown(0)">冷却 0</button>
          <button class="overlay-action slate" @click="setSlotCooldown(0.1)">冷却 0.1s</button>
        </div>
        <div class="grid grid-cols-3 gap-1.5">
          <button class="overlay-action amber" :disabled="gameStatus.slots.length === 0 || gameStatus.slots.length >= 7" @click="setSlotCount(7)">扩至 7 格</button>
          <button class="overlay-action amber" :disabled="gameStatus.slots.length === 0 || gameStatus.slots.length >= 10" @click="setSlotCount(10)">扩至 10 格</button>
          <button class="overlay-action amber" :disabled="gameStatus.slots.length === 0 || gameStatus.slots.length >= 16" @click="setSlotCount(16)">扩至 16 格</button>
        </div>
      </div>

      <div v-else-if="selectedTab === 'place'" class="space-y-2.5">
        <div v-if="recentCards.length" class="flex gap-1.5 overflow-x-auto pb-1">
          <button
            v-for="card in recentCards"
            :key="card.name"
            class="shrink-0 rounded-full border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] text-slate-300"
            @click="selectRecentCard(card, 'place')"
          >{{ card.type === 'zombie' ? '僵' : '植' }} · {{ card.display || card.name }}</button>
        </div>
        <div class="grid grid-cols-2 gap-1.5">
          <button class="segment" :class="placeCardType === 'plant' ? 'active' : ''" @click="placeCardType = 'plant'">放置植物</button>
          <button class="segment" :class="placeCardType === 'zombie' ? 'active red' : ''" @click="placeCardType = 'zombie'">生成僵尸</button>
        </div>
        <select v-model="placeCardName" class="overlay-select">
          <option v-for="card in placeCards" :key="card.name" :value="card.name">{{ card.display || card.name }}</option>
        </select>

        <template v-if="placeCardType === 'plant'">
          <div class="stepper-row">
            <span>列 X</span>
            <button @click="plantX = step(plantX, -1, 0, 15)">−</button>
            <b>{{ plantX }}</b>
            <button @click="plantX = step(plantX, 1, 0, 15)">＋</button>
          </div>
          <div class="stepper-row">
            <span>行 Y</span>
            <button @click="plantY = step(plantY, -1, 0, 8)">−</button>
            <b>{{ plantY }}</b>
            <button @click="plantY = step(plantY, 1, 0, 8)">＋</button>
          </div>
        </template>
        <div v-else class="stepper-row">
          <span>行 Line</span>
          <button @click="zombieLine = step(zombieLine, -1, 0, 8)">−</button>
          <b>{{ zombieLine }}</b>
          <button @click="zombieLine = step(zombieLine, 1, 0, 8)">＋</button>
        </div>
        <button class="overlay-action w-full" :class="placeCardType === 'plant' ? 'green' : 'red'" :disabled="!placeCardName" @click="placeSelected">
          {{ placeCardType === 'plant' ? '放置植物' : '生成僵尸' }}
        </button>
      </div>

      <div v-else class="space-y-3">
        <section class="rounded-lg border border-slate-800 bg-slate-900 p-3">
          <p class="mb-2 text-xs font-medium text-slate-300">窗口尺寸</p>
          <div class="grid grid-cols-3 gap-1.5">
            <button class="segment" :class="overlaySize === 'compact' ? 'active' : ''" @click="setOverlaySize('compact')">小</button>
            <button class="segment" :class="overlaySize === 'normal' ? 'active' : ''" @click="setOverlaySize('normal')">中</button>
            <button class="segment" :class="overlaySize === 'large' ? 'active' : ''" @click="setOverlaySize('large')">大</button>
          </div>
        </section>

        <section class="rounded-lg border border-slate-800 bg-slate-900 p-3">
          <div class="mb-2 flex items-center justify-between text-xs">
            <span class="font-medium text-slate-300">透明度</span>
            <span class="text-violet-300">{{ Math.round(overlayOpacity * 100) }}%</span>
          </div>
          <input
            v-model.number="overlayOpacity"
            type="range"
            min="0.55"
            max="1"
            step="0.05"
            class="w-full accent-violet-500"
            @change="applyOverlayDisplaySettings"
          />
        </section>

        <label class="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs text-slate-300">
          <span>
            <b class="block">执行成功后自动收起</b>
            <small class="mt-0.5 block text-slate-500">适合战斗中点按一次后立即返回游戏</small>
          </span>
          <input v-model="autoCollapse" type="checkbox" class="h-5 w-5 accent-violet-500" />
        </label>

        <div class="grid grid-cols-2 gap-2">
          <button class="overlay-action blue" @click="collapseOverlay">收起悬浮窗</button>
          <button class="overlay-action red" @click="closeOverlay">关闭悬浮窗</button>
        </div>
      </div>
    </section>

    <footer
      class="truncate border-t border-slate-800 px-3 py-2 text-[11px]"
      :class="feedbackTone === 'ok' ? 'bg-emerald-950 text-emerald-200' : feedbackTone === 'error' ? 'bg-red-950 text-red-200' : 'bg-slate-900 text-slate-400'"
    >{{ feedback }}</footer>
  </main>
</template>

<style scoped>
.overlay-tab {
  @apply shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-400;
}

.overlay-tab.active {
  @apply bg-blue-600 text-white;
}

.overlay-toggle {
  @apply flex min-h-14 flex-col items-start justify-center rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-left text-sm text-slate-100 disabled:opacity-60;
}

.overlay-toggle small {
  @apply mt-0.5 text-[10px] text-slate-500;
}

.overlay-toggle.enabled {
  @apply border-emerald-600 bg-emerald-950 text-emerald-100;
}

.overlay-toggle.enabled small {
  @apply text-emerald-400;
}

.overlay-toggle.good {
  @apply border-emerald-800 bg-emerald-950/60;
}

.overlay-toggle.warn {
  @apply border-amber-800 bg-amber-950/60;
}

.overlay-toggle.danger {
  @apply border-red-700 bg-red-950 text-red-100;
}

.overlay-action {
  @apply min-h-11 rounded-lg px-3 py-2 text-sm font-semibold text-white disabled:opacity-40;
}

.overlay-action.blue { @apply bg-blue-700; }
.overlay-action.green { @apply bg-emerald-700; }
.overlay-action.red { @apply bg-red-800; }
.overlay-action.slate { @apply bg-slate-700; }
.overlay-action.amber { @apply bg-amber-700; }

.segment {
  @apply rounded-md border border-slate-700 bg-slate-900 px-2 py-2 text-xs text-slate-400;
}

.segment.active {
  @apply border-emerald-600 bg-emerald-950 text-emerald-100;
}

.segment.active.red {
  @apply border-red-700 bg-red-950 text-red-100;
}

.overlay-select {
  @apply min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 text-xs text-slate-100 outline-none;
}

.stepper-row {
  @apply grid grid-cols-[1fr_2.5rem_2.5rem_2.5rem] items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2 text-xs;
}

.stepper-row button {
  @apply h-9 rounded-md bg-slate-700 text-lg text-white;
}

.stepper-row b {
  @apply text-center text-base text-blue-200;
}
</style>
