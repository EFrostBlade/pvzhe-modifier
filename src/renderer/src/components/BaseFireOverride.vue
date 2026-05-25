<script setup lang="ts">
/**
 * 基础覆盖管理器
 * 使用共享子组件: FCRateEditor / FCBulletEditor / FCPropsEditor /
 *                 FCFireProjectileEditor / FCCheckPropsEditor
 * API: set_base_fire_rate / set_base_bullet_type / set_base_fire_props /
 *      set_base_fire_projectile_props / set_base_check_props /
 *      clear_base_overrides / query_base_overrides
 */
import { ref, computed, watch } from 'vue'
import { useGameState, type FireComponentData } from '../composables/useGameState'
import PlantNameSelect from './PlantNameSelect.vue'
import FCRateEditor           from './FCRateEditor.vue'
import FCBulletEditor         from './FCBulletEditor.vue'
import FCPropsEditor          from './FCPropsEditor.vue'
import FCFireProjectileEditor from './FCFireProjectileEditor.vue'
import FCCheckPropsEditor     from './FCCheckPropsEditor.vue'
import SectionCard            from './SectionCard.vue'

const {
  isConnected, baseOverrides, configFireComponents, configProjectiles,
  setBaseFireRate, setBaseBulletType, setBaseFireProps,
  setBaseFireProjectileProps, setBaseCheckProps,
  clearBaseOverrides, queryBaseOverrides, queryConfigFireComponents,
} = useGameState()

// ── 目标设置 ──────────────────────────────────────────────────────────────────
const targetName  = ref('')
const targetFCId  = ref<number | null>(null)  // null = 全部FC

watch(targetName, name => {
  targetFCId.value = null
  if (!name) return
  const item = configFireComponents.value.find(c => c.packetName === name)
  if (!item?.fire_components?.length) {
    queryConfigFireComponents({ name })
  }
})

const targetItem = computed(() =>
  targetName.value
    ? configFireComponents.value.find(c => c.packetName === targetName.value) ?? null
    : null
)

const targetFC = computed<FireComponentData | null>(() => {
  if (targetFCId.value === null) return null
  return targetItem.value?.fire_components?.find(fc => fc.fire_component_id === targetFCId.value) ?? null
})

const knownBullets = computed(() => configProjectiles.value.map(p => p.name))

function baseParams(extra: Record<string, unknown>): Record<string, unknown> {
  const p: Record<string, unknown> = { ...extra }
  if (targetName.value.trim()) p.name = targetName.value.trim()
  if (targetFCId.value !== null) p.fire_component_id = targetFCId.value
  return p
}

// ── 事件处理器 ────────────────────────────────────────────────────────────────
function onRateApply(p: { interval?: number; scale?: number }) {
  setBaseFireRate(baseParams(p))
}
function onRateReset() {
  // base reset = clear fire_rate type for the target
  clearBaseOverrides(targetName.value.trim()
    ? { name: targetName.value.trim(), type: 'fire_rate' }
    : { type: 'fire_rate' })
}
function onBulletApply(p: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }) {
  setBaseBulletType(baseParams(p))
}
function onPropsApply(props: Record<string, unknown>) {
  setBaseFireProps(baseParams({ props }))
}
function onFPApply(p: { fp_id: number; props: Record<string, unknown> }) {
  setBaseFireProjectileProps(baseParams({ fp_id: p.fp_id, props: p.props }))
}
function onCheckApply(p: { check_id: number; props: Record<string, unknown> }) {
  setBaseCheckProps(baseParams({ check_id: p.check_id, props: p.props }))
}

// ── 清除覆盖 ──────────────────────────────────────────────────────────────────
const clearType = ref('')

const CLEAR_TYPES = [
  { value: '',            label: '全部' },
  { value: 'fire_rate',   label: '射速' },
  { value: 'bullet',      label: '子弹类型' },
  { value: 'fire_props',  label: 'FC属性' },
  { value: 'fp_props',    label: '发射规则' },
  { value: 'check_props', label: '检测规则' },
]

function doClearOverrides() {
  const p: Record<string, unknown> = {}
  if (targetName.value.trim()) p.name = targetName.value.trim()
  if (clearType.value) p.type = clearType.value
  clearBaseOverrides(p)
}
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-3 gap-3">

    <div class="flex gap-3 flex-1 min-h-0 overflow-hidden">

      <!-- 左侧：当前覆盖活动列表 + 查询/清除 -->
      <div class="w-56 shrink-0 flex flex-col gap-2">
        <!-- 查询覆盖 -->
        <button @click="queryBaseOverrides()" :disabled="!isConnected" class="px-3 py-1.5 text-sm bg-gray-600 hover:bg-gray-500 rounded-lg text-left disabled:opacity-40">
          刷新当前覆盖
        </button>

        <!-- 覆盖列表 -->
        <div class="flex-1 border border-gray-700 rounded-lg overflow-hidden flex flex-col">
          <div class="px-3 py-1.5 bg-gray-700 text-xs font-semibold text-gray-400 shrink-0">当前覆盖</div>
          <div class="flex-1 overflow-y-auto p-2">
            <pre v-if="baseOverrides" class="text-[11px] font-mono text-gray-300 whitespace-pre-wrap break-all">{{ JSON.stringify(baseOverrides, null, 2) }}</pre>
            <div v-else class="text-xs text-gray-500 text-center py-4">点击"刷新"获取</div>
          </div>
        </div>

        <!-- 清除覆盖 -->
        <SectionCard badge="清除" title="清除覆盖" color="red" :default-open="false">
          <div class="flex flex-col gap-2">
            <div class="flex items-center gap-2 text-xs text-gray-400">
              类型：
              <select v-model="clearType" class="flex-1 bg-gray-600 rounded px-2 py-1 text-xs outline-none">
                <option v-for="t in CLEAR_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
            </div>
            <p class="text-[11px] text-gray-500">植物名为空时清除全局覆盖</p>
            <button @click="doClearOverrides" :disabled="!isConnected" class="px-3 py-1.5 text-sm bg-red-700 hover:bg-red-600 rounded-lg disabled:opacity-40">
              执行清除
            </button>
          </div>
        </SectionCard>
      </div>

      <!-- 右侧：编辑器区域 -->
      <div class="flex-1 min-w-0 overflow-y-auto">
        <div class="flex flex-col gap-3 pb-2">

        <!-- 目标设置 -->
        <div class="p-3 bg-gray-700/40 rounded-lg flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <span class="text-xs text-gray-400 shrink-0">目标植物名</span>
            <div class="flex-1">
              <PlantNameSelect
                v-model="targetName"
                :items="configFireComponents"
                placeholder="留空 = 全局生效"
              />
            </div>
          </div>

          <!-- FC 选择器 -->
          <div v-if="targetName" class="flex items-center gap-2 flex-wrap">
            <span class="text-xs text-gray-400 shrink-0">FC：</span>
            <template v-if="targetItem?.fire_components?.length">
              <button
                @click="targetFCId = null"
                class="px-3 py-1 text-xs rounded transition-colors"
                :class="targetFCId === null ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
              >全部</button>
              <button
                v-for="fc in targetItem.fire_components"
                :key="fc.fire_component_id"
                @click="targetFCId = fc.fire_component_id"
                class="px-3 py-1 text-xs rounded transition-colors"
                :class="targetFCId === fc.fire_component_id ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
              >FC #{{ fc.fire_component_id }}</button>
            </template>
            <span v-else class="text-xs text-orange-400 animate-pulse">加载FC数据中...</span>
          </div>

          <!-- 当前FC状态速览 -->
          <div v-if="targetFC" class="bg-gray-600/40 rounded-lg px-4 py-1.5 flex flex-wrap gap-4 text-xs font-mono">
            <span class="text-gray-400">间隔 <span class="text-white">{{ targetFC.fireInterval.toFixed(3) }}s</span></span>
            <span class="text-gray-400">基准 <span class="text-gray-300">{{ targetFC.fireIntervalBase.toFixed(3) }}s</span></span>
            <span class="text-gray-400">连射 <span class="text-white">×{{ targetFC.fireNum }}</span></span>
            <span class="text-gray-400">射程 <span class="text-white">{{ targetFC.fireLength === -1 ? '全场' : targetFC.fireLength }}</span></span>
            <span class="text-gray-400">需敌 <span :class="targetFC.checkUse ? 'text-gray-300' : 'text-yellow-400'">{{ targetFC.checkUse ? '是' : '无限' }}</span></span>
          </div>
        </div>

        <FCRateEditor
          :fire-interval="targetFC?.fireInterval"
          :fire-interval-base="targetFC?.fireIntervalBase"
          :disabled="!isConnected"
          @apply="onRateApply"
          @reset="onRateReset"
        />
        <FCBulletEditor
          :checks="targetFC?.checks"
          :known-bullets="knownBullets"
          :disabled="!isConnected"
          @apply="onBulletApply"
        />
        <FCPropsEditor
          :fc-data="targetFC ?? undefined"
          :disabled="!isConnected"
          @apply="onPropsApply"
        />
        <FCFireProjectileEditor
          :fire-projectile-list="targetFC?.fire_projectile_list"
          :disabled="!isConnected"
          @apply="onFPApply"
        />
        <FCCheckPropsEditor
          :checks="targetFC?.checks"
          :disabled="!isConnected"
          @apply="onCheckApply"
        />
        </div>
      </div>
    </div>
  </div>
</template>
