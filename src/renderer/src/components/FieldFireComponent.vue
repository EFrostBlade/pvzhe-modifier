<script setup lang="ts">
/**
 * 0.25 当前实例只开放源码验证的 fireInterval/projectileName 属性代理。
 */
import { ref, computed, watch, onUnmounted } from 'vue'
import { useGameState, type FieldFCEntity, type FireComponentData } from '../composables/useGameState'
import { useWebSocket } from '../composables/useWebSocket'
import { persistRef } from '../composables/usePersist'
import FCRateEditor           from './FCRateEditor.vue'
import FCBulletEditor         from './FCBulletEditor.vue'

const {
  isConnected, gameStatus, fieldFCPlants, configProjectiles,
  queryFireComponents, setFireRate, setBulletType,
} = useGameState()
const { onMessage } = useWebSocket()

type FireCommand = 'query_fire_components' | 'set_fire_rate' | 'set_bullet_type'
const pendingAction = ref<{ cmd: FireCommand; kind: 'query' | 'mutation' } | null>(null)
const actionStatus = ref('')
const busy = computed(() => pendingAction.value !== null)
let actionTimer: ReturnType<typeof setTimeout> | null = null
let refreshTimer: ReturnType<typeof setTimeout> | null = null

// ── 筛选 ──────────────────────────────────────────────────────────────────────
const filterName  = ref('')
const filterGridX = ref<number | ''>('')
const filterGridY = ref<number | ''>('')

function buildQueryFilter() {
  const f: Record<string, unknown> = {}
  if (filterName.value) f.name = filterName.value
  if (filterGridX.value !== '' && filterGridY.value !== '')
    f.gridPos = { x: Number(filterGridX.value), y: Number(filterGridY.value) }
  return Object.keys(f).length ? f : undefined
}

function doQuery() {
  runCommand('query_fire_components', 'query', () => queryFireComponents(buildQueryFilter()))
}

// ── 自动刷新 ──────────────────────────────────────────────────────────────────
const autoRefresh = persistRef('ffc.autoRefresh', false)
let timer: ReturnType<typeof setInterval> | null = null
function startAuto() { stopAuto(); timer = setInterval(() => { if (isConnected.value && gameStatus.in_battle && !busy.value) doQuery() }, 1000) }
function stopAuto()  { if (timer) { clearInterval(timer); timer = null } }
watch(autoRefresh, v => v ? startAuto() : stopAuto(), { immediate: true })
onUnmounted(stopAuto)

// ── 选中植物 / FC ─────────────────────────────────────────────────────────────
const selectedIdx  = ref<number | null>(null)
const selectedFCId = ref(0)

const selectedPlant = computed<FieldFCEntity | null>(() =>
  fieldFCPlants.value.find(p => p.index === selectedIdx.value) ?? null
)

const selectedFC = computed<FireComponentData | null>(() =>
  selectedPlant.value?.fire_components?.find(fc => fc.fire_component_id === selectedFCId.value) ?? null
)
const canEditRate = computed(() => Boolean(selectedPlant.value?.facades?.fire_interval))
const canEditProjectile = computed(() => Boolean(selectedPlant.value?.facades?.projectile_name))
const canUseRandomProjectile = computed(() => selectedPlant.value?.facades?.projectile_kind === 'direct_single')

watch(selectedIdx, () => { selectedFCId.value = 0 })

// ── 已知子弹 (从所有场上 FC 数据中提取) ──────────────────────────────────────
const knownBullets = computed(() => {
  const names = new Set<string>()
  configProjectiles.value.forEach(p => names.add(p.name))
  for (const p of fieldFCPlants.value) {
    for (const fc of p.fire_components) {
      for (const c of fc.checks) {
        if (c.projectile?.type === 'single' && c.projectile.bullet) names.add(c.projectile.bullet)
        if (c.projectile?.type === 'weight') c.projectile.bullets?.forEach(b => {
          const name = b.name || b.bullet
          if (name) names.add(name)
        })
      }
    }
  }
  return [...names]
})

// ── 命令帮助函数 ───────────────────────────────────────────────────────────────
function entityFilter() {
  return selectedIdx.value !== null ? { index: selectedIdx.value } : undefined
}

// ── 事件处理器 ────────────────────────────────────────────────────────────────
function onRateApply(p: { interval?: number; scale?: number }) {
  runCommand('set_fire_rate', 'mutation', () => setFireRate({ ...p, fire_component_id: selectedFCId.value }, entityFilter()))
}
function onRateReset() {
  runCommand('set_fire_rate', 'mutation', () => setFireRate({ reset: true, fire_component_id: selectedFCId.value }, entityFilter()))
}
function onBulletApply(p: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }) {
  runCommand('set_bullet_type', 'mutation', () => setBulletType({ ...p, fire_component_id: selectedFCId.value }, entityFilter()))
}

function runCommand(cmd: FireCommand, kind: 'query' | 'mutation', send: () => boolean) {
  if (!isConnected.value || pendingAction.value || !send()) return
  pendingAction.value = { cmd, kind }
  actionStatus.value = kind === 'query' ? '正在查询场上开火组件' : '修改已发送，等待游戏回包'
  clearActionTimer()
  actionTimer = setTimeout(() => {
    actionTimer = null
    pendingAction.value = null
    actionStatus.value = kind === 'query' ? '场上查询等待超时，可重试' : '修改等待超时，可重试'
  }, 8000)
}

const cleanupMessage = onMessage(data => {
  if (!isRecord(data) || !pendingAction.value || data.cmd !== pendingAction.value.cmd) return
  if (data.status !== 'ok' && data.status !== 'error') return
  const completed = pendingAction.value
  clearActionTimer()
  pendingAction.value = null
  if (data.status === 'error') {
    actionStatus.value = String(data.message || (completed.kind === 'query' ? '场上查询失败' : '修改失败'))
    return
  }
  actionStatus.value = completed.kind === 'query' ? '场上开火组件已更新' : '修改成功，正在刷新'
  if (completed.kind === 'mutation') {
    clearRefreshTimer()
    refreshTimer = setTimeout(() => {
      refreshTimer = null
      doQuery()
    }, 120)
  }
})

watch(isConnected, connected => {
  if (connected) return
  clearActionTimer()
  clearRefreshTimer()
  pendingAction.value = null
  actionStatus.value = '连接已断开'
})

function clearActionTimer() {
  if (actionTimer) clearTimeout(actionTimer)
  actionTimer = null
}

function clearRefreshTimer() {
  if (refreshTimer) clearTimeout(refreshTimer)
  refreshTimer = null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

onUnmounted(() => {
  cleanupMessage()
  clearActionTimer()
  clearRefreshTimer()
})
</script>

<template>
  <div class="field-fire-component flex flex-col h-full overflow-hidden p-3 gap-2">
    <!-- 顶部查询栏 -->
    <div class="field-fire-toolbar flex items-center gap-2 shrink-0">
      <input v-model="filterName" :disabled="busy" placeholder="植物名称筛选" class="px-2 py-1.5 bg-gray-700 rounded-lg text-sm w-36 outline-none focus:ring-1 focus:ring-orange-500 disabled:opacity-50" />
      <input v-model.number="filterGridX" :disabled="busy" type="number" placeholder="X列" class="w-14 px-2 py-1.5 bg-gray-700 rounded-lg text-sm text-center outline-none disabled:opacity-50" />
      <input v-model.number="filterGridY" :disabled="busy" type="number" placeholder="Y行" class="w-14 px-2 py-1.5 bg-gray-700 rounded-lg text-sm text-center outline-none disabled:opacity-50" />
      <button @click="doQuery" :disabled="!isConnected || busy" class="px-3 py-1.5 text-sm bg-orange-600 hover:bg-orange-500 rounded-lg disabled:opacity-40">{{ pendingAction?.kind === 'query' ? '等待回包' : '查询' }}</button>
      <label class="flex items-center gap-1 text-xs text-gray-400">
        <input type="checkbox" v-model="autoRefresh" :disabled="busy" class="accent-orange-500" /> 自动刷新
      </label>
      <span class="text-xs text-gray-500 ml-auto">{{ fieldFCPlants.length }} 株植物</span>
    </div>
    <p v-if="actionStatus" class="m-0 text-xs text-gray-500">{{ actionStatus }}</p>

    <div class="shrink-0 rounded-lg border border-blue-900/60 bg-blue-950/30 px-3 py-2 text-xs text-blue-100">
      0.25 当前实例只支持源码白名单中的射速和弹种属性代理；通用 FC、发射规则和检测规则请使用基础 Definition 覆盖，新实例生效。
    </div>

    <!-- 主体 -->
    <div class="field-fire-layout flex-1 min-h-0 flex gap-3 overflow-hidden">

      <!-- 左：植物列表 -->
      <div class="field-fire-list w-52 shrink-0 flex flex-col border border-gray-700 rounded-lg overflow-hidden">
        <div class="px-3 py-1.5 bg-gray-700 text-xs font-semibold text-gray-400 shrink-0">场上植物</div>
        <div class="flex-1 overflow-y-auto">
          <button
            v-for="p in fieldFCPlants"
            :key="p.index"
            :disabled="busy"
            @click="selectedIdx = p.index"
            class="w-full text-left px-3 py-2 border-b border-gray-700/50 transition-colors text-sm"
            :class="selectedIdx === p.index ? 'bg-orange-700/30 text-white' : 'text-gray-300 hover:bg-gray-700/40'"
          >
            <div class="flex items-center justify-between">
              <span class="font-medium truncate max-w-[110px]">{{ p.display || p.name }}</span>
              <span class="text-[10px] text-gray-500 font-mono">#{{ p.index }}</span>
            </div>
            <div class="text-[10px] text-gray-500">{{ p.gridPos.x }},{{ p.gridPos.y }} · FC×{{ p.fire_components?.length ?? 0 }}</div>
          </button>
          <div v-if="!fieldFCPlants.length" class="p-3 text-xs text-gray-500 text-center">查询后在此显示</div>
        </div>
      </div>

      <!-- 右：编辑区 -->
      <div v-if="!selectedPlant" class="flex-1 flex items-center justify-center text-gray-500 text-sm">
        从左侧选择植物
      </div>

      <div v-else class="field-fire-editor flex-1 min-w-0 overflow-y-auto">
        <div class="flex flex-col gap-3 pb-2">

        <!-- FC 选择 + 标题 -->
        <div class="field-fire-title flex items-center gap-3">
          <div>
            <span class="text-sm font-medium">{{ selectedPlant.display || selectedPlant.name }}</span>
            <span class="text-xs text-gray-500 ml-2">#{{ selectedPlant.index }} · {{ selectedPlant.gridPos.x }},{{ selectedPlant.gridPos.y }}</span>
          </div>
          <div class="flex gap-1 ml-auto">
            <button
              v-for="fc in selectedPlant.fire_components"
              :key="fc.fire_component_id"
              :disabled="busy"
              @click="selectedFCId = fc.fire_component_id"
              class="px-3 py-1 text-xs rounded transition-colors"
              :class="selectedFCId === fc.fire_component_id ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
            >FC #{{ fc.fire_component_id }}</button>
          </div>
        </div>

        <div v-if="!selectedFC" class="text-gray-500 text-sm text-center py-4">该植物无开火组件数据，请先查询</div>

        <template v-else>
          <!-- 状态速览条 -->
          <div class="field-fire-status bg-gray-700/40 rounded-lg px-4 py-2 flex gap-6 text-xs font-mono shrink-0">
            <span class="text-gray-400">间隔 <span class="text-white">{{ selectedFC.fireInterval.toFixed(3) }}s</span></span>
            <span class="text-gray-400">基准 <span class="text-gray-300">{{ selectedFC.fireIntervalBase.toFixed(3) }}s</span></span>
            <span class="text-gray-400">连射 <span class="text-white">×{{ selectedFC.fireNum }}</span></span>
            <span class="text-gray-400">射程 <span class="text-white">{{ selectedFC.fireLength === -1 ? '全场' : selectedFC.fireLength }}</span></span>
            <span class="text-gray-400">需敌 <span :class="selectedFC.checkUse ? 'text-gray-300' : 'text-yellow-400'">{{ selectedFC.checkUse ? '是' : '无限' }}</span></span>
          </div>

          <FCRateEditor
            :fire-interval="selectedFC.fireInterval"
            :fire-interval-base="selectedFC.fireIntervalBase"
            :disabled="!isConnected || !canEditRate || busy"
            @apply="onRateApply"
            @reset="onRateReset"
          />
          <FCBulletEditor
            :checks="selectedFC.checks"
            :known-bullets="knownBullets"
            :allow-random="canUseRandomProjectile"
            :disabled="!isConnected || !canEditProjectile || busy"
            @apply="onBulletApply"
          />
          <p v-if="!canEditRate || !canEditProjectile" class="rounded-lg border border-amber-900/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
            当前角色代理：射速 {{ canEditRate ? '可用' : '不可用' }}，弹种 {{ canEditProjectile ? '可用' : '不可用' }}；随机弹只对 direct_single 代理开放。
          </p>
        </template>
        </div>
      </div>

    </div>
  </div>
</template>

<style scoped>
@media (max-width: 700px) {
  .field-fire-component {
    height: auto;
    min-height: 100%;
    overflow: visible;
  }

  .field-fire-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 3.5rem 3.5rem;
  }

  .field-fire-toolbar > input:first-child {
    width: auto;
    min-width: 0;
  }

  .field-fire-toolbar > button,
  .field-fire-toolbar > label,
  .field-fire-toolbar > span {
    margin-left: 0;
  }

  .field-fire-toolbar > label {
    grid-column: span 2;
  }

  .field-fire-layout {
    flex-direction: column;
    overflow: visible;
  }

  .field-fire-list {
    width: 100%;
    max-height: 12rem;
  }

  .field-fire-editor {
    overflow: visible;
  }

  .field-fire-title,
  .field-fire-status {
    flex-wrap: wrap;
  }

  .field-fire-title > div:last-child {
    margin-left: 0;
  }
}
</style>


