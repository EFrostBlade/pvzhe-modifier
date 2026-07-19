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
import { useSavedGameConfig, type SavedGameConfigCommand } from '../composables/useSavedGameConfig'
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
const { saveGameConfigCommand, removeSavedGameConfigCommands } = useSavedGameConfig()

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

function targetLabel(): string {
  if (!targetName.value.trim()) return '全局'
  return targetItem.value?.display || targetName.value.trim()
}

function savedBaseId(cmd: string, params: Record<string, unknown>): string {
  return [
    cmd,
    String(params.name ?? '*'),
    String(params.fire_component_id ?? -1),
    String(params.check_id ?? ''),
    String(params.fp_id ?? ''),
  ].join(':')
}

function saveBaseCommand(cmd: string, params: Record<string, unknown>, label: string): void {
  saveGameConfigCommand({
    id: savedBaseId(cmd, params),
    label,
    command: { cmd, params },
  })
}

// ── 事件处理器 ────────────────────────────────────────────────────────────────
function onRateApply(p: { interval?: number; scale?: number }) {
  const params = baseParams(p)
  setBaseFireRate(params)
  saveBaseCommand('set_base_fire_rate', params, `${targetLabel()} 基础射速覆盖`)
}
function onRateReset() {
  // base reset = clear fire_rate type for the target
  clearBaseOverrides(targetName.value.trim()
    ? { name: targetName.value.trim(), type: 'fire_rate' }
    : { type: 'fire_rate' })
  removeSavedBaseOverrides(targetName.value.trim(), 'fire_rate')
}
function onBulletApply(p: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }) {
  const params = baseParams(p)
  setBaseBulletType(params)
  saveBaseCommand('set_base_bullet_type', params, `${targetLabel()} 基础子弹覆盖`)
}
function onPropsApply(props: Record<string, unknown>) {
  const params = baseParams({ props })
  setBaseFireProps(params)
  saveBaseCommand('set_base_fire_props', params, `${targetLabel()} FC 属性覆盖`)
}
function onFPApply(p: { fp_id: number; props: Record<string, unknown> }) {
  const params = baseParams({ fp_id: p.fp_id, props: p.props })
  setBaseFireProjectileProps(params)
  saveBaseCommand('set_base_fire_projectile_props', params, `${targetLabel()} 发射规则覆盖`)
}
function onCheckApply(p: { check_id: number; props: Record<string, unknown> }) {
  const params = baseParams({ check_id: p.check_id, props: p.props })
  setBaseCheckProps(params)
  saveBaseCommand('set_base_check_props', params, `${targetLabel()} 检测规则覆盖`)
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
  removeSavedBaseOverrides(targetName.value.trim(), clearType.value)
}

const BASE_COMMANDS_BY_TYPE: Record<string, string[]> = {
  fire_rate: ['set_base_fire_rate'],
  bullet: ['set_base_bullet_type'],
  fire_props: ['set_base_fire_props'],
  fp_props: ['set_base_fire_projectile_props'],
  check_props: ['set_base_check_props'],
}

function removeSavedBaseOverrides(name: string, type: string): void {
  const allowedCommands = type
    ? BASE_COMMANDS_BY_TYPE[type] ?? []
    : Object.values(BASE_COMMANDS_BY_TYPE).flat()
  removeSavedGameConfigCommands((entry: SavedGameConfigCommand) => {
    const cmd = String(entry.command.cmd ?? '')
    if (!allowedCommands.includes(cmd)) return false
    const params = entry.command.params as Record<string, unknown> | undefined
    if (!name) return true
    return String(params?.name ?? '*') === name
  })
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

        <div class="rounded-lg border border-blue-900/60 bg-blue-950/30 px-3 py-2 text-xs text-blue-100">
          0.25 基础覆盖修改 FireComponent Definition。射速和弹种会同时应用到已验证的当前属性代理；其他 FC、发射和检测属性主要影响之后创建的新植物。
        </div>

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
