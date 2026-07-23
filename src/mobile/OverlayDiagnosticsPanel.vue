<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Clipboard, Play, Plus, RefreshCw, Share2, Trash2, X } from 'lucide-vue-next'
import { useGameState } from '@/composables/useGameState'
import { useWebSocket } from '@/composables/useWebSocket'
import { useIncrementalList } from '@/composables/useIncrementalList'
import IncrementalListFooter from '@/components/IncrementalListFooter.vue'

const probes = [
  { cmd: 'compat_probe', label: 'Mod 兼容性', category: '运行状态' },
  { cmd: 'network_probe', label: 'WebSocket 网络', category: '运行状态' },
  { cmd: 'performance_probe', label: '调度与性能', category: '运行状态' },
  { cmd: 'console_probe', label: '游戏控制台', category: '运行状态' },
  { cmd: 'visual_console_probe', label: '可视控制台', category: '运行状态' },
  { cmd: 'unlock_probe', label: '存档与解锁', category: '存档与卡槽' },
  { cmd: 'daily_challenge_probe', label: '每日挑战', category: '存档与卡槽' },
  { cmd: 'slot_mutation_probe', label: '卡槽修改', category: '存档与卡槽' },
  { cmd: 'no_fail_probe', label: '不会失败', category: '战斗能力' },
  { cmd: 'conveyor_probe', label: '传送带', category: '战斗能力' },
  { cmd: 'seed_rain_probe', label: '种子雨', category: '战斗能力' },
  { cmd: 'pause_spawn_probe', label: '暂停刷怪', category: '战斗能力' },
  { cmd: 'cannon_probe', label: '炮类冷却', category: '战斗能力' },
  { cmd: 'free_seedbank_probe', label: '自由选卡', category: '战斗能力' },
  { cmd: 'vase_probe', label: '花瓶状态', category: '战斗能力' },
  { cmd: 'vase_preview_overlay_probe', label: '花瓶预览', category: '战斗能力' },
  { cmd: 'instant_win_probe', label: '直接胜利', category: '战斗能力' },
  { cmd: 'fire_component_probe', label: 'FireComponent 架构', category: '开火组件' },
  { cmd: 'random_compat_probe', label: '随机弹兼容性', category: '开火组件' },
  { cmd: 'random_projectile_probe', label: '随机弹采样', category: '开火组件' }
] as const

type ProbeCommand = typeof probes[number]['cmd']

const { isConnected, logs, clearLogs, sendJSON, onMessage } = useWebSocket()
const { cardCatalogState, plants, zombies, configProjectiles, queryConfigProjectiles } = useGameState()
const activeProbe = ref<ProbeCommand>('compat_probe')
const responses = ref<Partial<Record<ProbeCommand, Record<string, unknown>>>>({})
const pendingProbe = ref<ProbeCommand | null>(null)
const probeStatus = ref('')
const performanceReset = ref(false)
const projectileSamples = ref(200)
const projectileSource = ref('')
const projectileFlags = ref(1)
const projectilePool = ref<string[]>([])
const projectileSearch = ref('')
let probeTimer: ReturnType<typeof setTimeout> | null = null

const probeCategories = computed(() => Array.from(new Set(probes.map(probe => probe.category))))
const filteredProjectiles = computed(() => {
  const query = projectileSearch.value.trim().toLocaleLowerCase()
  return configProjectiles.value
    .map(item => item.name)
    .filter(name => !projectilePool.value.includes(name) && (!query || name.toLocaleLowerCase().includes(query)))
})
const {
  items: visibleProjectiles,
  total: filteredProjectileCount,
  loadMore: loadMoreProjectiles
} = useIncrementalList(filteredProjectiles)

const cleanup = onMessage(data => {
  if (!isRecord(data) || !probes.some(item => item.cmd === data.cmd)) return
  const cmd = data.cmd as ProbeCommand
  responses.value = { ...responses.value, [cmd]: data }
  if (pendingProbe.value === cmd && (data.status === 'ok' || data.status === 'error')) {
    clearProbeTimer()
    pendingProbe.value = null
    probeStatus.value = data.status === 'ok' ? '探针已返回' : String(data.message || '探针执行失败')
  }
})
const activeResponse = computed(() => responses.value[activeProbe.value] ?? null)
const summaryRows = computed(() => activeResponse.value ? flattenSummary(activeResponse.value.data, '', 0).slice(0, 36) : [])
const visibleLogs = computed(() => logs.value.slice(-200))

watch(isConnected, connected => {
  if (!connected) {
    clearProbeTimer()
    pendingProbe.value = null
    probeStatus.value = '连接已断开'
  } else {
    ensureProjectileCatalog()
  }
})

watch(activeProbe, ensureProjectileCatalog)

onBeforeUnmount(() => {
  cleanup()
  clearProbeTimer()
})

function runProbe(cmd: ProbeCommand) {
  const payload = buildProbePayload(cmd)
  if (!isConnected.value || pendingProbe.value || !sendJSON(payload)) return
  activeProbe.value = cmd
  pendingProbe.value = cmd
  probeStatus.value = '已发送，等待探针回包'
  clearProbeTimer()
  probeTimer = setTimeout(() => {
    probeTimer = null
    pendingProbe.value = null
    probeStatus.value = '探针等待超时，可重试'
  }, 8000)
  if (cmd === 'performance_probe') performanceReset.value = false
}

function buildProbePayload(cmd: ProbeCommand): Record<string, unknown> {
  const payload: Record<string, unknown> = { cmd }
  if (cmd === 'performance_probe' && performanceReset.value) payload.reset = true
  if (cmd === 'random_projectile_probe') {
    payload.samples = clampInteger(projectileSamples.value, 0, 2000, 200)
    payload.fire_method_flags = clampInteger(projectileFlags.value, 0, 2147483647, 1)
    const source = projectileSource.value.trim()
    if (source) payload.source_bullet = source
    if (projectilePool.value.length > 0) payload.random_pool = [...projectilePool.value]
  }
  return payload
}

function ensureProjectileCatalog() {
  if (activeProbe.value === 'random_projectile_probe' && isConnected.value && configProjectiles.value.length === 0) {
    queryConfigProjectiles()
  }
}

function addProjectile(name: string) {
  const value = name.trim()
  if (!value || projectilePool.value.includes(value)) return
  projectilePool.value = [...projectilePool.value, value]
  projectileSearch.value = ''
}

function addTypedProjectile() {
  addProjectile(projectileSearch.value)
}

function removeProjectile(name: string) {
  projectilePool.value = projectilePool.value.filter(item => item !== name)
}

function clampInteger(value: unknown, min: number, max: number, fallback: number) {
  const numeric = Math.round(Number(value))
  return Number.isFinite(numeric) ? Math.max(min, Math.min(max, numeric)) : fallback
}

function clearProbeTimer() {
  if (probeTimer) clearTimeout(probeTimer)
  probeTimer = null
}

function probesInCategory(category: string) {
  return probes.filter(probe => probe.category === category)
}

async function copyLogs() {
  const text = logs.value.join('\n')
  if (window.OverlayWsCheat) window.OverlayWsCheat.copyText(text)
  else await navigator.clipboard?.writeText(text)
}

function shareLogs() {
  window.OverlayWsCheat?.shareText(logs.value.join('\n'))
}

function flattenSummary(value: unknown, prefix: string, depth: number): Array<{ key: string; value: string }> {
  if (depth > 2) return []
  if (Array.isArray(value)) return [{ key: prefix || 'items', value: `${value.length}` }]
  if (!isRecord(value)) return prefix ? [{ key: prefix, value: formatScalar(value) }] : []
  const result: Array<{ key: string; value: string }> = []
  for (const [key, child] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (isRecord(child)) result.push(...flattenSummary(child, path, depth + 1))
    else if (Array.isArray(child)) result.push({ key: path, value: `${child.length}` })
    else result.push({ key: path, value: formatScalar(child) })
  }
  return result
}

function formatScalar(value: unknown) {
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF'
  if (value === null || value === undefined || value === '') return '-'
  return String(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
</script>

<template>
  <div class="diagnostics-page">
    <div class="catalog-summary">
      <div><span>目录</span><b :class="cardCatalogState.ready ? 'ok' : ''">{{ cardCatalogState.ready ? '就绪' : '加载中' }}</b></div>
      <div><span>植物</span><b>{{ plants.length }}</b></div>
      <div><span>僵尸</span><b>{{ zombies.length }}</b></div>
      <div><span>日志</span><b>{{ logs.length }}</b></div>
    </div>

    <nav class="probe-toolbar">
      <select v-model="activeProbe" aria-label="诊断探针" :disabled="Boolean(pendingProbe)">
        <optgroup v-for="category in probeCategories" :key="category" :label="category">
          <option v-for="probe in probesInCategory(category)" :key="probe.cmd" :value="probe.cmd">{{ probe.label }}</option>
        </optgroup>
      </select>
      <button :disabled="!isConnected || Boolean(pendingProbe)" @click="runProbe(activeProbe)"><Play :size="16" />{{ pendingProbe ? '等待回包' : '运行' }}</button>
      <button :disabled="!isConnected || Boolean(pendingProbe)" title="重新运行" @click="runProbe(activeProbe)"><RefreshCw :size="16" /></button>
    </nav>

    <section v-if="activeProbe === 'performance_probe'" class="probe-options compact-options">
      <label>
        <span>读取后清零</span>
        <input v-model="performanceReset" aria-label="读取后清零" type="checkbox" :disabled="Boolean(pendingProbe)" />
      </label>
    </section>

    <section v-else-if="activeProbe === 'random_projectile_probe'" class="probe-options projectile-options">
      <div class="probe-number-grid">
        <label><span>样本数</span><input v-model.number="projectileSamples" aria-label="随机射弹样本数" type="number" min="0" max="2000" inputmode="numeric" :disabled="Boolean(pendingProbe)" /></label>
        <label><span>发射标志</span><input v-model.number="projectileFlags" aria-label="随机射弹发射标志" type="number" min="0" inputmode="numeric" :disabled="Boolean(pendingProbe)" /></label>
      </div>
      <label class="projectile-source"><span>模板射弹</span><input v-model="projectileSource" aria-label="随机射弹模板" placeholder="自动选择" :disabled="Boolean(pendingProbe)" /></label>
      <div class="projectile-pool-heading"><span>随机池</span><b>{{ projectilePool.length || configProjectiles.length }}</b></div>
      <div v-if="projectilePool.length" class="projectile-chips">
        <span v-for="name in projectilePool" :key="name">
          {{ name }}
          <button :title="`移除 ${name}`" :disabled="Boolean(pendingProbe)" @click="removeProjectile(name)"><X :size="13" /></button>
        </span>
      </div>
      <div class="projectile-search-row">
        <input
          v-model="projectileSearch"
          aria-label="随机射弹池搜索"
          placeholder="搜索或输入射弹名"
          :disabled="Boolean(pendingProbe)"
          @keydown.enter.prevent="addTypedProjectile"
        />
        <button title="加入随机池" :disabled="Boolean(pendingProbe) || !projectileSearch.trim()" @click="addTypedProjectile"><Plus :size="16" /></button>
      </div>
      <div v-if="projectileSearch.trim()" class="projectile-results">
        <div v-for="name in visibleProjectiles" :key="name">
          <span>{{ name }}</span>
          <button :class="projectileSource === name ? 'selected' : ''" :disabled="Boolean(pendingProbe)" @click="projectileSource = name">模板</button>
          <button title="加入随机池" :disabled="Boolean(pendingProbe)" @click="addProjectile(name)"><Plus :size="15" /></button>
        </div>
        <p v-if="filteredProjectileCount === 0">无匹配结果</p>
        <IncrementalListFooter :shown="visibleProjectiles.length" :total="filteredProjectileCount" @more="loadMoreProjectiles" />
      </div>
    </section>

    <section class="probe-result">
      <dl v-if="summaryRows.length">
        <div v-for="row in summaryRows" :key="row.key"><dt>{{ row.key }}</dt><dd>{{ row.value }}</dd></div>
      </dl>
      <p v-else>选择并运行探针</p>
      <p v-if="probeStatus" class="probe-status">{{ probeStatus }}</p>
      <details v-if="activeResponse">
        <summary>原始数据</summary>
        <pre>{{ JSON.stringify(activeResponse, null, 2) }}</pre>
      </details>
    </section>

    <section class="log-section">
      <header>
        <h2>最近日志</h2>
        <div>
          <button title="复制" @click="copyLogs"><Clipboard :size="16" /></button>
          <button title="分享" @click="shareLogs"><Share2 :size="16" /></button>
          <button title="清空" @click="clearLogs"><Trash2 :size="16" /></button>
        </div>
      </header>
      <div class="log-lines">
        <p v-for="(line, index) in visibleLogs" :key="index">{{ line }}</p>
        <p v-if="visibleLogs.length === 0" class="empty">暂无日志</p>
      </div>
    </section>
  </div>
</template>

<style scoped>
.diagnostics-page { @apply mx-auto w-full max-w-5xl p-3; }
.catalog-summary { @apply grid grid-cols-4 gap-px overflow-hidden rounded-lg border border-slate-800 bg-slate-800; }
.catalog-summary div { @apply flex min-h-14 flex-col items-center justify-center bg-slate-900 text-[10px] text-slate-500; }
.catalog-summary b { @apply mt-1 text-sm text-amber-300; }
.catalog-summary b.ok { @apply text-emerald-300; }
.probe-toolbar { @apply mt-3 grid grid-cols-[minmax(0,1fr)_auto_2.75rem] gap-1; }
.probe-toolbar select { @apply min-h-10 min-w-0 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200 outline-none; }
.probe-toolbar select:disabled { @apply opacity-50; }
.probe-toolbar button { @apply flex min-h-10 items-center justify-center gap-1 rounded-md bg-blue-700 px-3 text-xs font-semibold text-white disabled:opacity-40; }
.probe-toolbar button:last-child { @apply bg-slate-800 px-0 text-slate-400; }
.probe-options { @apply mt-2 border-y border-slate-800 bg-slate-900 p-2; }
.compact-options > label { @apply flex min-h-10 items-center justify-between text-xs text-slate-300; }
.compact-options input { @apply h-5 w-5 accent-blue-500; }
.probe-number-grid { @apply grid grid-cols-2 gap-2; }
.probe-number-grid label,
.projectile-source { @apply flex min-w-0 items-center gap-2 text-xs text-slate-500; }
.probe-number-grid input,
.projectile-source input,
.projectile-search-row input { @apply min-h-10 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-100 outline-none disabled:opacity-50; }
.projectile-source { @apply mt-2; }
.projectile-pool-heading { @apply mt-2 flex min-h-8 items-center justify-between border-b border-slate-800 text-xs text-slate-500; }
.projectile-pool-heading b { @apply font-mono text-amber-300; }
.projectile-chips { @apply flex max-h-24 flex-wrap gap-1 overflow-y-auto py-2; }
.projectile-chips > span { @apply flex max-w-full items-center gap-1 rounded bg-amber-950 px-2 py-1 font-mono text-[9px] text-amber-200; }
.projectile-chips > span button { @apply flex h-5 w-5 shrink-0 items-center justify-center text-amber-400 disabled:opacity-40; }
.projectile-search-row { @apply mt-2 grid grid-cols-[minmax(0,1fr)_2.5rem] gap-1; }
.projectile-search-row > button { @apply flex min-h-10 items-center justify-center rounded-md bg-amber-700 text-white disabled:opacity-40; }
.projectile-results { @apply mt-1 max-h-52 overflow-y-auto border border-slate-800 bg-slate-950; }
.projectile-results > div { @apply grid min-h-10 grid-cols-[minmax(0,1fr)_3.5rem_2.5rem] items-center gap-1 border-b border-slate-800 px-2; }
.projectile-results > div > span { @apply min-w-0 truncate font-mono text-[10px] text-slate-300; }
.projectile-results > div > button { @apply flex min-h-8 items-center justify-center rounded text-[10px] text-slate-400 disabled:opacity-40; }
.projectile-results > div > button.selected { @apply bg-blue-800 text-white; }
.projectile-results > div > button:last-child { @apply bg-slate-800; }
.projectile-results > p { @apply py-6 text-center text-xs text-slate-500; }
.probe-result { @apply mt-2 border-y border-slate-800 py-2; }
.probe-result dl { @apply grid grid-cols-1 gap-x-5 sm:grid-cols-2; }
.probe-result dl div { @apply flex min-h-8 items-center justify-between gap-3 border-b border-slate-900 text-[10px]; }
.probe-result dt { @apply min-w-0 truncate font-mono text-slate-500; }
.probe-result dd { @apply max-w-[55%] truncate text-right font-mono text-slate-300; }
.probe-result > p { @apply py-8 text-center text-xs text-slate-500; }
.probe-result > p.probe-status { @apply py-2 text-left text-slate-400; }
.probe-result details { @apply mt-2 text-xs text-slate-500; }
.probe-result summary { @apply cursor-pointer py-2; }
.probe-result pre { @apply max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-black p-2 font-mono text-[9px] leading-4 text-slate-400; }
.log-section { @apply mt-3; }
.log-section > header { @apply flex min-h-10 items-center justify-between border-b border-slate-800; }
.log-section h2 { @apply text-xs font-semibold text-slate-300; }
.log-section header div { @apply flex gap-1; }
.log-section header button { @apply flex h-9 w-9 items-center justify-center rounded-md text-slate-400 active:bg-slate-800; }
.log-lines { @apply max-h-72 overflow-y-auto bg-black p-2 font-mono text-[9px] leading-4 text-slate-400; }
.log-lines p { @apply break-all; }
.log-lines .empty { @apply py-8 text-center text-slate-600; }
</style>
