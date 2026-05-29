<script setup lang="ts">
/**
 * 场上植物 FireComponent 编辑器
 * 使用共享子组件: FCRateEditor / FCBulletEditor / FCPropsEditor /
 *                 FCFireProjectileEditor / FCCheckPropsEditor
 */
import { ref, computed, watch, onUnmounted } from 'vue'
import { useGameState, type FieldFCEntity, type FireComponentData } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'
import FCRateEditor           from './FCRateEditor.vue'
import FCBulletEditor         from './FCBulletEditor.vue'
import FCPropsEditor          from './FCPropsEditor.vue'
import FCFireProjectileEditor from './FCFireProjectileEditor.vue'
import FCCheckPropsEditor     from './FCCheckPropsEditor.vue'

const {
  isConnected, gameStatus, fieldFCPlants, configProjectiles,
  queryFireComponents, setFireRate,
  setBulletType, setFireProps, setFireProjectileProps, setCheckProps,
} = useGameState()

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

function doQuery() { queryFireComponents(buildQueryFilter()) }

// ── 自动刷新 ──────────────────────────────────────────────────────────────────
const autoRefresh = persistRef('ffc.autoRefresh', false)
let timer: ReturnType<typeof setInterval> | null = null
function startAuto() { stopAuto(); timer = setInterval(() => { if (isConnected.value && gameStatus.in_battle) doQuery() }, 1000) }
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

watch(selectedIdx, () => { selectedFCId.value = 0 })

// ── 已知子弹 (从所有场上 FC 数据中提取) ──────────────────────────────────────
const knownBullets = computed(() => {
  const names = new Set<string>()
  configProjectiles.value.forEach(p => names.add(p.name))
  for (const p of fieldFCPlants.value) {
    for (const fc of p.fire_components) {
      for (const c of fc.checks) {
        if (c.projectile?.type === 'single' && c.projectile.bullet) names.add(c.projectile.bullet)
        if (c.projectile?.type === 'weight') c.projectile.bullets?.forEach(b => names.add(b.name))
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
  setFireRate({ ...p, fire_component_id: selectedFCId.value }, entityFilter())
}
function onRateReset() { setFireRate({ reset: true, fire_component_id: selectedFCId.value }, entityFilter()) }
function onBulletApply(p: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }) {
  setBulletType({ ...p, fire_component_id: selectedFCId.value }, entityFilter())
}
function onPropsApply(props: Record<string, unknown>) {
  setFireProps({ props, fire_component_id: selectedFCId.value }, entityFilter())
}
function onFPApply(p: { fp_id: number; props: Record<string, unknown> }) {
  setFireProjectileProps({ fp_id: p.fp_id, props: p.props, fire_component_id: selectedFCId.value }, entityFilter())
}
function onCheckApply(p: { check_id: number; props: Record<string, unknown> }) {
  setCheckProps({ check_id: p.check_id, props: p.props, fire_component_id: selectedFCId.value }, entityFilter())
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-3 gap-2">
    <!-- 顶部查询栏 -->
    <div class="flex items-center gap-2 shrink-0">
      <input v-model="filterName"    placeholder="植物名称筛选" class="px-2 py-1.5 bg-gray-700 rounded-lg text-sm w-36 outline-none focus:ring-1 focus:ring-orange-500" />
      <input v-model.number="filterGridX" type="number" placeholder="X列" class="w-14 px-2 py-1.5 bg-gray-700 rounded-lg text-sm text-center outline-none" />
      <input v-model.number="filterGridY" type="number" placeholder="Y行" class="w-14 px-2 py-1.5 bg-gray-700 rounded-lg text-sm text-center outline-none" />
      <button @click="doQuery" :disabled="!isConnected" class="px-3 py-1.5 text-sm bg-orange-600 hover:bg-orange-500 rounded-lg disabled:opacity-40">查询</button>
      <label class="flex items-center gap-1 text-xs text-gray-400">
        <input type="checkbox" v-model="autoRefresh" class="accent-orange-500" /> 自动刷新
      </label>
      <span class="text-xs text-gray-500 ml-auto">{{ fieldFCPlants.length }} 株植物</span>
    </div>

    <!-- 主体 -->
    <div class="flex-1 min-h-0 flex gap-3 overflow-hidden">

      <!-- 左：植物列表 -->
      <div class="w-52 shrink-0 flex flex-col border border-gray-700 rounded-lg overflow-hidden">
        <div class="px-3 py-1.5 bg-gray-700 text-xs font-semibold text-gray-400 shrink-0">场上植物</div>
        <div class="flex-1 overflow-y-auto">
          <button
            v-for="p in fieldFCPlants"
            :key="p.index"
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

      <div v-else class="flex-1 min-w-0 overflow-y-auto">
        <div class="flex flex-col gap-3 pb-2">

        <!-- FC 选择 + 标题 -->
        <div class="flex items-center gap-3">
          <div>
            <span class="text-sm font-medium">{{ selectedPlant.display || selectedPlant.name }}</span>
            <span class="text-xs text-gray-500 ml-2">#{{ selectedPlant.index }} · {{ selectedPlant.gridPos.x }},{{ selectedPlant.gridPos.y }}</span>
          </div>
          <div class="flex gap-1 ml-auto">
            <button
              v-for="fc in selectedPlant.fire_components"
              :key="fc.fire_component_id"
              @click="selectedFCId = fc.fire_component_id"
              class="px-3 py-1 text-xs rounded transition-colors"
              :class="selectedFCId === fc.fire_component_id ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
            >FC #{{ fc.fire_component_id }}</button>
          </div>
        </div>

        <div v-if="!selectedFC" class="text-gray-500 text-sm text-center py-4">该植物无开火组件数据，请先查询</div>

        <template v-else>
          <!-- 状态速览条 -->
          <div class="bg-gray-700/40 rounded-lg px-4 py-2 flex gap-6 text-xs font-mono shrink-0">
            <span class="text-gray-400">间隔 <span class="text-white">{{ selectedFC.fireInterval.toFixed(3) }}s</span></span>
            <span class="text-gray-400">基准 <span class="text-gray-300">{{ selectedFC.fireIntervalBase.toFixed(3) }}s</span></span>
            <span class="text-gray-400">连射 <span class="text-white">×{{ selectedFC.fireNum }}</span></span>
            <span class="text-gray-400">射程 <span class="text-white">{{ selectedFC.fireLength === -1 ? '全场' : selectedFC.fireLength }}</span></span>
            <span class="text-gray-400">需敌 <span :class="selectedFC.checkUse ? 'text-gray-300' : 'text-yellow-400'">{{ selectedFC.checkUse ? '是' : '无限' }}</span></span>
          </div>

          <FCRateEditor
            :fire-interval="selectedFC.fireInterval"
            :fire-interval-base="selectedFC.fireIntervalBase"
            :disabled="!isConnected"
            @apply="onRateApply"
            @reset="onRateReset"
          />
          <FCBulletEditor
            :checks="selectedFC.checks"
            :known-bullets="knownBullets"
            :disabled="!isConnected"
            @apply="onBulletApply"
          />
          <FCPropsEditor
            :fc-data="selectedFC"
            :disabled="!isConnected"
            @apply="onPropsApply"
          />
          <FCFireProjectileEditor
            :fire-projectile-list="selectedFC.fire_projectile_list"
            :disabled="!isConnected"
            @apply="onFPApply"
          />
          <FCCheckPropsEditor
            :checks="selectedFC.checks"
            :disabled="!isConnected"
            @apply="onCheckApply"
          />
        </template>
        </div>
      </div>

    </div>
  </div>
</template>


