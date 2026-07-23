<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RefreshCw } from 'lucide-vue-next'
import { useWebSocket } from '@/composables/useWebSocket'

const { isConnected, sendJSON, onMessage } = useWebSocket()
const now = new Date()
const year = ref(now.getFullYear())
const month = ref(now.getMonth() + 1)
const completionMode = ref<'month' | 'range'>('month')
const rangeFromYear = ref(now.getFullYear())
const rangeFromMonth = ref(1)
const rangeToYear = ref(now.getFullYear())
const rangeToMonth = ref(now.getMonth() + 1)
const unlockData = ref<Record<string, unknown> | null>(null)
const dailyData = ref<Record<string, unknown> | null>(null)
const missingMonths = ref<string[]>([])
const holdingId = ref('')
const pending = reactive<Record<string, boolean>>({})
const actionMessage = ref('')
const actionTone = ref<'normal' | 'ok' | 'error'>('normal')
const actionTimers = new Map<string, ReturnType<typeof setTimeout>>()
let holdTimer: ReturnType<typeof setTimeout> | null = null

const commandActionIds: Record<string, string> = {
  unlock_all_cards: 'cards',
  unlock_all_costumes: 'costumes',
  unlock_all_levels: 'levels',
  complete_all_daily_challenges: 'daily',
  daily_challenge_load_month: 'month'
}

const cleanup = onMessage(data => {
  if (!isRecord(data)) return
  if (data.cmd === 'unlock_probe' && data.status === 'ok' && isRecord(data.data)) unlockData.value = data.data
  if (data.cmd === 'daily_challenge_probe' && data.status === 'ok' && isRecord(data.data)) dailyData.value = data.data
  const actionId = commandActionIds[String(data.cmd)]
  if (actionId && (data.status === 'ok' || data.status === 'error')) {
    if (data.cmd === 'complete_all_daily_challenges') updateMissingMonths(data)
    settleAction(actionId, data.status, actionResultMessage(data))
  }
  if (['unlock_all_cards', 'unlock_all_costumes', 'unlock_all_levels', 'complete_all_daily_challenges'].includes(String(data.cmd)) && data.status === 'ok') {
    setTimeout(refresh, 250)
  }
  if (data.cmd === 'daily_challenge_load_month' && data.status === 'ok') {
    setTimeout(() => sendJSON({ cmd: 'daily_challenge_probe' }), 1200)
  }
})

const unlockStats = computed(() => [
  stat('卡片', unlockData.value?.cards, 'locked'),
  stat('装扮', unlockData.value?.costumes, 'locked'),
  stat('关卡', unlockData.value?.levels, 'unfinished'),
  stat('教程', unlockData.value?.tutorials, 'unfinished')
])
const loadedMonths = computed(() => {
  const source = isRecord(dailyData.value?.loaded_data) ? dailyData.value.loaded_data : {}
  return Array.isArray(source.months) ? source.months.map(String) : []
})
const dailyScope = computed(() => isRecord(dailyData.value?.current_loaded_scope) ? dailyData.value.current_loaded_scope : {})
const rangeValid = computed(() => monthOrdinal(safeRangeFromYear(), safeRangeFromMonth()) <= monthOrdinal(safeRangeToYear(), safeRangeToMonth()))

onMounted(refresh)
onBeforeUnmount(() => {
  cleanup()
  cancelHold()
  clearAllPending()
})

watch(isConnected, connected => {
  if (!connected) {
    cancelHold()
    clearAllPending()
    actionMessage.value = '连接已断开'
    actionTone.value = 'error'
  }
})

function refresh() {
  if (!isConnected.value) return
  sendJSON({ cmd: 'unlock_probe' })
  sendJSON({ cmd: 'daily_challenge_probe' })
}

function loadMonth() {
  sendAction('month', { cmd: 'daily_challenge_load_month', year: safeYear(), month: safeMonth() })
}

function dailyCompletionPayload() {
  if (completionMode.value === 'range') {
    return {
      cmd: 'complete_all_daily_challenges',
      from_year: safeRangeFromYear(),
      from_month: safeRangeFromMonth(),
      to_year: safeRangeToYear(),
      to_month: safeRangeToMonth()
    }
  }
  return { cmd: 'complete_all_daily_challenges', year: safeYear(), month: safeMonth() }
}

function dailyCompletionLabel() {
  if (completionMode.value === 'range') {
    return `完成 ${monthKey(safeRangeFromYear(), safeRangeFromMonth())} 至 ${monthKey(safeRangeToYear(), safeRangeToMonth())}`
  }
  return `完成 ${monthKey(safeYear(), safeMonth())}`
}

function selectMissingMonth(value: string) {
  if (pending.month) return
  const match = /^(\d{4})-(\d{2})$/.exec(value)
  if (!match) return
  year.value = Number(match[1])
  month.value = Number(match[2])
  loadMonth()
}

function beginHold(id: string, payload: Record<string, unknown>) {
  if (!isConnected.value || pending[id]) return
  cancelHold()
  holdingId.value = id
  holdTimer = setTimeout(() => {
    holdTimer = null
    holdingId.value = ''
    sendAction(id, payload)
  }, 600)
}

function cancelHold() {
  if (holdTimer) clearTimeout(holdTimer)
  holdTimer = null
  holdingId.value = ''
}

function sendAction(id: string, payload: Record<string, unknown>) {
  if (!isConnected.value || pending[id] || !sendJSON(payload)) return
  pending[id] = true
  actionMessage.value = '已发送，等待游戏回包'
  actionTone.value = 'normal'
  clearActionTimer(id)
  actionTimers.set(id, setTimeout(() => {
    actionTimers.delete(id)
    if (!pending[id]) return
    pending[id] = false
    actionMessage.value = '等待游戏回包超时，可重试'
    actionTone.value = 'error'
  }, 8000))
}

function settleAction(id: string, status: 'ok' | 'error', message: string) {
  if (!pending[id]) return
  pending[id] = false
  clearActionTimer(id)
  actionMessage.value = message || (status === 'ok' ? '操作已完成' : '操作失败')
  actionTone.value = status === 'ok' ? 'ok' : 'error'
}

function clearActionTimer(id: string) {
  const timer = actionTimers.get(id)
  if (timer) clearTimeout(timer)
  actionTimers.delete(id)
}

function clearAllPending() {
  for (const timer of actionTimers.values()) clearTimeout(timer)
  actionTimers.clear()
  for (const id of Object.keys(pending)) pending[id] = false
}

function safeYear() {
  return Math.max(2020, Math.min(2100, Math.round(Number(year.value) || now.getFullYear())))
}

function safeMonth() {
  return Math.max(1, Math.min(12, Math.round(Number(month.value) || 1)))
}

function safeRangeFromYear() {
  return Math.max(2020, Math.min(2100, Math.round(Number(rangeFromYear.value) || now.getFullYear())))
}

function safeRangeFromMonth() {
  return Math.max(1, Math.min(12, Math.round(Number(rangeFromMonth.value) || 1)))
}

function safeRangeToYear() {
  return Math.max(2020, Math.min(2100, Math.round(Number(rangeToYear.value) || now.getFullYear())))
}

function safeRangeToMonth() {
  return Math.max(1, Math.min(12, Math.round(Number(rangeToMonth.value) || 1)))
}

function monthOrdinal(targetYear: number, targetMonth: number) {
  return targetYear * 12 + targetMonth
}

function monthKey(targetYear: number, targetMonth: number) {
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}`
}

function updateMissingMonths(response: Record<string, unknown>) {
  if (response.status === 'ok') {
    missingMonths.value = []
    return
  }
  const data = isRecord(response.data) ? response.data : {}
  missingMonths.value = Array.isArray(data.missing_months) ? data.missing_months.map(String) : []
}

function actionResultMessage(response: Record<string, unknown>) {
  const data = isRecord(response.data) ? response.data : {}
  const missing = Array.isArray(data.missing_months) ? data.missing_months.map(String) : []
  if (missing.length > 0) return `缺少已加载月份：${missing.join('、')}`
  return String(response.message || '')
}

function stat(label: string, raw: unknown, remainingKey: string) {
  const data = isRecord(raw) ? raw : {}
  return { label, total: Number(data.total) || 0, remaining: Number(data[remainingKey]) || 0 }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <div class="unlock-page">
    <header>
      <h2>存档状态</h2>
      <button title="刷新" :disabled="!isConnected" @click="refresh"><RefreshCw :size="17" /></button>
    </header>
    <div class="unlock-stats">
      <div v-for="item in unlockStats" :key="item.label">
        <span>{{ item.label }}</span>
        <b :class="item.remaining === 0 && item.total > 0 ? 'done' : ''">{{ item.total - item.remaining }}/{{ item.total }}</b>
      </div>
    </div>
    <section class="unlock-actions">
      <button
        v-for="action in [
          { id: 'cards', label: '解锁卡片', cmd: 'unlock_all_cards' },
          { id: 'costumes', label: '解锁装扮', cmd: 'unlock_all_costumes' },
          { id: 'levels', label: '解锁关卡', cmd: 'unlock_all_levels' }
        ]"
        :key="action.id"
        :disabled="!isConnected || pending[action.id]"
        @pointerdown.prevent="beginHold(action.id, { cmd: action.cmd })"
        @pointerup.prevent="cancelHold"
        @pointercancel="cancelHold"
        @pointerleave="cancelHold"
      >{{ pending[action.id] ? '等待回包' : holdingId === action.id ? '继续按住' : action.label }}</button>
    </section>

    <section class="daily-section">
      <header><h2>每日挑战</h2><span>{{ loadedMonths.length }} 个月份</span></header>
      <div class="month-form">
        <label>年<input v-model.number="year" type="number" min="2020" max="2100" /></label>
        <label>月<input v-model.number="month" type="number" min="1" max="12" /></label>
        <button :disabled="!isConnected || pending.month" @click="loadMonth">{{ pending.month ? '等待回包' : '加载月份' }}</button>
      </div>
      <div v-if="loadedMonths.length" class="month-list">
        <span v-for="item in loadedMonths" :key="item">{{ item }}</span>
      </div>
      <div class="daily-stats">
        <span>天数 <b>{{ Number(dailyScope.days) || 0 }}</b></span>
        <span>关卡 <b>{{ Number(dailyScope.levels) || 0 }}</b></span>
        <span>未完成 <b>{{ Number(dailyScope.unfinished_levels) || 0 }}</b></span>
      </div>
      <div class="completion-mode">
        <button :class="completionMode === 'month' ? 'active' : ''" :disabled="Boolean(pending.daily)" @click="completionMode = 'month'">单月</button>
        <button :class="completionMode === 'range' ? 'active' : ''" :disabled="Boolean(pending.daily)" @click="completionMode = 'range'">范围</button>
      </div>
      <div v-if="completionMode === 'range'" class="range-form">
        <label>起始年<input v-model.number="rangeFromYear" aria-label="每日挑战起始年" type="number" min="2020" max="2100" :disabled="Boolean(pending.daily)" /></label>
        <label>起始月<input v-model.number="rangeFromMonth" aria-label="每日挑战起始月" type="number" min="1" max="12" :disabled="Boolean(pending.daily)" /></label>
        <label>结束年<input v-model.number="rangeToYear" aria-label="每日挑战结束年" type="number" min="2020" max="2100" :disabled="Boolean(pending.daily)" /></label>
        <label>结束月<input v-model.number="rangeToMonth" aria-label="每日挑战结束月" type="number" min="1" max="12" :disabled="Boolean(pending.daily)" /></label>
      </div>
      <div v-if="missingMonths.length" class="missing-months">
        <button v-for="item in missingMonths" :key="item" :disabled="!isConnected || Boolean(pending.month)" @click="selectMissingMonth(item)">{{ item }}</button>
      </div>
      <button
        class="complete-month"
        :disabled="!isConnected || pending.daily || (completionMode === 'range' && !rangeValid)"
        @pointerdown.prevent="beginHold('daily', dailyCompletionPayload())"
        @pointerup.prevent="cancelHold"
        @pointercancel="cancelHold"
        @pointerleave="cancelHold"
      >{{ pending.daily ? '等待回包' : holdingId === 'daily' ? '继续按住' : dailyCompletionLabel() }}</button>
      <p v-if="actionMessage" class="action-feedback" :class="actionTone">{{ actionMessage }}</p>
    </section>
  </div>
</template>

<style scoped>
.unlock-page { @apply mx-auto w-full max-w-4xl p-3; }
.unlock-page > header,
.daily-section > header { @apply flex min-h-10 items-center justify-between border-b border-slate-800; }
.unlock-page h2 { @apply text-sm font-semibold text-slate-200; }
.unlock-page > header button { @apply flex h-9 w-9 items-center justify-center rounded-md text-slate-400 active:bg-slate-800 disabled:opacity-40; }
.unlock-stats { @apply grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800 sm:grid-cols-4; }
.unlock-stats > div { @apply flex min-h-16 flex-col items-center justify-center bg-slate-900 text-xs text-slate-500; }
.unlock-stats b { @apply mt-1 text-base text-amber-300; }
.unlock-stats b.done { @apply text-emerald-300; }
.unlock-actions { @apply grid grid-cols-3 gap-2 border-b border-slate-800 py-3; }
.unlock-actions button { @apply min-h-11 rounded-md bg-blue-700 px-2 text-xs font-semibold text-white disabled:opacity-40; }
.daily-section { @apply py-3; }
.daily-section > header span { @apply text-xs text-slate-500; }
.month-form { @apply grid grid-cols-[minmax(5rem,1fr)_minmax(4rem,0.7fr)_auto] gap-2 py-3; }
.month-form label { @apply flex min-w-0 items-center gap-2 text-xs text-slate-500; }
.month-form input { @apply min-h-10 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-900 px-2 text-white outline-none; }
.month-form button { @apply min-h-10 rounded-md bg-slate-700 px-3 text-xs text-white disabled:opacity-40; }
.month-list { @apply flex gap-1 overflow-x-auto pb-2; }
.month-list span { @apply shrink-0 rounded bg-slate-800 px-2 py-1 font-mono text-[10px] text-slate-300; }
.daily-stats { @apply grid grid-cols-3 gap-px overflow-hidden rounded-md bg-slate-800; }
.daily-stats span { @apply flex min-h-12 flex-col items-center justify-center bg-slate-900 text-[10px] text-slate-500; }
.daily-stats b { @apply mt-0.5 text-sm text-slate-200; }
.completion-mode { @apply mt-3 grid grid-cols-2 gap-1 rounded-md bg-slate-900 p-1; }
.completion-mode button { @apply min-h-10 rounded text-xs text-slate-500 disabled:opacity-40; }
.completion-mode button.active { @apply bg-amber-700 text-white; }
.range-form { @apply mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4; }
.range-form label { @apply flex min-w-0 flex-col gap-1 text-[10px] text-slate-500; }
.range-form input { @apply min-h-10 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-white outline-none disabled:opacity-50; }
.missing-months { @apply mt-2 flex max-h-24 flex-wrap gap-1 overflow-y-auto border-y border-slate-800 py-2; }
.missing-months button { @apply min-h-8 rounded bg-amber-950 px-2 font-mono text-[10px] text-amber-200 disabled:opacity-40; }
.complete-month { @apply mt-3 min-h-11 w-full rounded-md bg-amber-700 text-xs font-semibold text-white disabled:opacity-40; }
.action-feedback { @apply mt-2 rounded-md bg-slate-900 px-3 py-2 text-xs text-slate-400; }
.action-feedback.ok { @apply bg-emerald-950 text-emerald-200; }
.action-feedback.error { @apply bg-red-950 text-red-200; }
</style>
