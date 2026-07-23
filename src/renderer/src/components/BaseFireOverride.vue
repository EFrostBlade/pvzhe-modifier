<script setup lang="ts">
/**
 * 基础覆盖管理器
 * 使用共享子组件: FCRateEditor / FCBulletEditor / FCPropsEditor /
 *                 FCFireProjectileEditor / FCCheckPropsEditor
 * API: set_base_fire_rate / set_base_bullet_type / set_base_fire_props /
 *      set_base_fire_projectile_props / set_base_check_props / set_base_profile /
 *      clear_base_overrides / query_base_overrides
 */
import { ref, computed, onBeforeUnmount, watch } from 'vue'
import { useGameState, type FireComponentData } from '../composables/useGameState'
import { useSavedGameConfig, type SavedGameConfigCommand } from '../composables/useSavedGameConfig'
import { useWebSocket } from '../composables/useWebSocket'
import {
  buildBaseFireProfileParams,
  type BulletProfileBlock,
  type FireRateProfileBlock,
  type IndexedPropsProfileBlock
} from '../config/fireProfile'
import PlantNameSelect from './PlantNameSelect.vue'
import FCRateEditor           from './FCRateEditor.vue'
import FCBulletEditor         from './FCBulletEditor.vue'
import FCPropsEditor          from './FCPropsEditor.vue'
import FCFireProjectileEditor from './FCFireProjectileEditor.vue'
import FCCheckPropsEditor     from './FCCheckPropsEditor.vue'
import SectionCard            from './SectionCard.vue'

const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
}>()

const {
  isConnected, baseOverrides, configFireComponents, configProjectiles,
  setBaseFireRate, setBaseBulletType, setBaseFireProps,
  setBaseFireProjectileProps, setBaseCheckProps, setBaseProfile,
  clearBaseOverrides, queryBaseOverrides, queryConfigFireComponents,
} = useGameState()
const { onMessage } = useWebSocket()
const { saveGameConfigCommand, removeSavedGameConfigCommands } = useSavedGameConfig()

// ── 目标设置 ──────────────────────────────────────────────────────────────────
const targetName  = ref('')
const targetFCId  = ref<number | null>(null)  // null = 全部FC
const editMode = ref<'single' | 'profile'>('single')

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

type BaseCommand =
  | 'query_base_overrides'
  | 'set_base_fire_rate'
  | 'set_base_bullet_type'
  | 'set_base_fire_props'
  | 'set_base_fire_projectile_props'
  | 'set_base_check_props'
  | 'clear_base_overrides'

interface PendingBaseAction {
  cmd: BaseCommand
  kind: 'query' | 'mutation'
  successLabel: string
  save?: { cmd: string; params: Record<string, unknown>; label: string }
  remove?: { name: string; type: string }
}

const pendingBaseAction = ref<PendingBaseAction | null>(null)
const baseActionStatus = ref('')
const profilePending = ref(false)
const baseBusy = computed(() => pendingBaseAction.value !== null || profilePending.value)
let baseActionTimer: ReturnType<typeof setTimeout> | null = null
let refreshOverridesTimer: ReturnType<typeof setTimeout> | null = null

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
  const label = `${targetLabel()} 基础射速覆盖`
  runBaseAction({
    cmd: 'set_base_fire_rate', kind: 'mutation', successLabel: '基础射速覆盖已应用',
    save: { cmd: 'set_base_fire_rate', params, label }
  }, () => setBaseFireRate(params))
}
function onRateReset() {
  const params = targetName.value.trim()
    ? { name: targetName.value.trim(), type: 'fire_rate' }
    : { type: 'fire_rate' }
  runBaseAction({
    cmd: 'clear_base_overrides', kind: 'mutation', successLabel: '基础射速覆盖已清除',
    remove: { name: targetName.value.trim(), type: 'fire_rate' }
  }, () => clearBaseOverrides(params))
}
function onBulletApply(p: { bullet?: string; random?: boolean; random_pool?: string[]; check_id: number }) {
  const params = baseParams(p)
  const label = `${targetLabel()} 基础子弹覆盖`
  runBaseAction({
    cmd: 'set_base_bullet_type', kind: 'mutation', successLabel: '基础子弹覆盖已应用',
    save: { cmd: 'set_base_bullet_type', params, label }
  }, () => setBaseBulletType(params))
}
function onPropsApply(props: Record<string, unknown>) {
  const params = baseParams({ props })
  const label = `${targetLabel()} FC 属性覆盖`
  runBaseAction({
    cmd: 'set_base_fire_props', kind: 'mutation', successLabel: 'FC 属性覆盖已应用',
    save: { cmd: 'set_base_fire_props', params, label }
  }, () => setBaseFireProps(params))
}
function onFPApply(p: { fp_id: number; props: Record<string, unknown> }) {
  const params = baseParams({ fp_id: p.fp_id, props: p.props })
  const label = `${targetLabel()} 发射规则覆盖`
  runBaseAction({
    cmd: 'set_base_fire_projectile_props', kind: 'mutation', successLabel: '发射规则覆盖已应用',
    save: { cmd: 'set_base_fire_projectile_props', params, label }
  }, () => setBaseFireProjectileProps(params))
}
function onCheckApply(p: { check_id: number; props: Record<string, unknown> }) {
  const params = baseParams({ check_id: p.check_id, props: p.props })
  const label = `${targetLabel()} 检测规则覆盖`
  runBaseAction({
    cmd: 'set_base_check_props', kind: 'mutation', successLabel: '检测规则覆盖已应用',
    save: { cmd: 'set_base_check_props', params, label }
  }, () => setBaseCheckProps(params))
}

// ── 清除覆盖 ──────────────────────────────────────────────────────────────────
const clearType = ref('')
const holdingClear = ref(false)
let clearHoldTimer: ReturnType<typeof setTimeout> | null = null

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
  runBaseAction({
    cmd: 'clear_base_overrides', kind: 'mutation', successLabel: '基础覆盖已清除',
    remove: { name: targetName.value.trim(), type: clearType.value }
  }, () => clearBaseOverrides(p))
}

function refreshBaseOverrides() {
  runBaseAction({
    cmd: 'query_base_overrides', kind: 'query', successLabel: '当前覆盖已更新'
  }, () => queryBaseOverrides())
}

function runBaseAction(action: PendingBaseAction, send: () => boolean) {
  if (!isConnected.value || baseBusy.value || !send()) return false
  pendingBaseAction.value = action
  baseActionStatus.value = action.kind === 'query' ? '正在查询当前覆盖' : '修改已发送，等待游戏回包'
  clearBaseActionTimer()
  baseActionTimer = setTimeout(() => {
    baseActionTimer = null
    pendingBaseAction.value = null
    baseActionStatus.value = action.kind === 'query' ? '查询等待超时，可重试' : '修改等待超时，本地保存未变更'
  }, 8000)
  return true
}

const cleanupBaseMessage = onMessage(data => {
  if (!isRecord(data) || !pendingBaseAction.value || data.cmd !== pendingBaseAction.value.cmd) return
  if (data.status !== 'ok' && data.status !== 'error') return
  const completed = pendingBaseAction.value
  clearBaseActionTimer()
  pendingBaseAction.value = null

  if (data.status === 'error') {
    baseActionStatus.value = String(data.message || (completed.kind === 'query' ? '覆盖查询失败' : '覆盖修改失败，本地保存未变更'))
    return
  }

  if (completed.save) saveBaseCommand(completed.save.cmd, completed.save.params, completed.save.label)
  if (completed.remove) removeSavedBaseOverrides(completed.remove.name, completed.remove.type)
  baseActionStatus.value = completed.successLabel
  if (completed.kind === 'mutation') scheduleBaseOverridesRefresh()
})

function scheduleBaseOverridesRefresh() {
  clearRefreshOverridesTimer()
  refreshOverridesTimer = setTimeout(() => {
    refreshOverridesTimer = null
    refreshBaseOverrides()
  }, 120)
}

function clearBaseActionTimer() {
  if (baseActionTimer) clearTimeout(baseActionTimer)
  baseActionTimer = null
}

function clearRefreshOverridesTimer() {
  if (refreshOverridesTimer) clearTimeout(refreshOverridesTimer)
  refreshOverridesTimer = null
}

// ── 原子 Profile ─────────────────────────────────────────────────────────────
const profileContinuous = ref(true)
const profileRate = ref<FireRateProfileBlock | null>(null)
const profileBullet = ref<BulletProfileBlock | null>(null)
const profileFireProps = ref<Record<string, unknown> | null>(null)
const profileFireProjectile = ref<IndexedPropsProfileBlock | null>(null)
const profileCheck = ref<IndexedPropsProfileBlock | null>(null)
const profileHolding = ref(false)
const profileError = ref('')
let profileHoldTimer: ReturnType<typeof setTimeout> | null = null
let profilePendingTimer: ReturnType<typeof setTimeout> | null = null
let pendingProfile: { params: Record<string, unknown>; label: string } | null = null

const profileBlocks = computed(() => [
  profileRate.value ? { id: 'fire_rate', label: '射速' } : null,
  profileBullet.value ? { id: 'bullet', label: '弹种' } : null,
  profileFireProps.value ? { id: 'fire_props', label: 'Fire 属性' } : null,
  profileFireProjectile.value ? { id: 'fire_projectile_props', label: '发射规则' } : null,
  profileCheck.value ? { id: 'check_props', label: '检测规则' } : null,
].filter((item): item is { id: string; label: string } => item !== null))
const profileTargetLocked = computed(() => baseBusy.value || profileBlocks.value.length > 0)

watch(() => profileBlocks.value.length > 0, dirty => emit('dirty-change', dirty), { immediate: true })

const cleanupProfileMessage = onMessage(data => {
  if (!isRecord(data) || data.cmd !== 'set_base_profile' || !pendingProfile) return
  if (data.status !== 'ok' && data.status !== 'error') return
  clearProfilePendingTimer()
  profilePending.value = false
  const completed = pendingProfile
  pendingProfile = null

  if (data.status === 'error') {
    profileError.value = String(data.message || 'Profile 应用失败，暂存内容已保留')
    return
  }

  saveBaseCommand('set_base_profile', completed.params, completed.label)
  clearProfileDraft()
  scheduleBaseOverridesRefresh()
})

function stageProfileRate(value: FireRateProfileBlock) {
  profileRate.value = { ...value }
  profileError.value = ''
}

function stageProfileBullet(value: BulletProfileBlock) {
  profileBullet.value = { ...value }
  profileError.value = ''
}

function stageProfileFireProps(value: Record<string, unknown>) {
  profileFireProps.value = { ...value }
  profileError.value = ''
}

function stageProfileFireProjectile(value: { fp_id: number; props: Record<string, unknown> }) {
  profileFireProjectile.value = { id: value.fp_id, props: { ...value.props } }
  profileError.value = ''
}

function stageProfileCheck(value: { check_id: number; props: Record<string, unknown> }) {
  profileCheck.value = { id: value.check_id, props: { ...value.props } }
  profileError.value = ''
}

function removeProfileBlock(id: string) {
  if (id === 'fire_rate') profileRate.value = null
  else if (id === 'bullet') profileBullet.value = null
  else if (id === 'fire_props') profileFireProps.value = null
  else if (id === 'fire_projectile_props') profileFireProjectile.value = null
  else if (id === 'check_props') profileCheck.value = null
}

function clearProfileDraft() {
  profileRate.value = null
  profileBullet.value = null
  profileFireProps.value = null
  profileFireProjectile.value = null
  profileCheck.value = null
  profileError.value = ''
}

function beginProfileApply() {
  if (baseBusy.value || profileBlocks.value.length === 0) return
  cancelProfileHold()
  profileHolding.value = true
  profileHoldTimer = setTimeout(() => {
    profileHoldTimer = null
    profileHolding.value = false
    applyProfile()
  }, 600)
}

function cancelProfileHold() {
  if (profileHoldTimer) clearTimeout(profileHoldTimer)
  profileHoldTimer = null
  profileHolding.value = false
}

function applyProfile() {
  if (baseBusy.value) {
    profileError.value = '另一个基础覆盖操作仍在等待回包'
    return
  }
  const built = buildBaseFireProfileParams(
    { name: targetName.value, fireComponentId: targetFCId.value },
    {
      continuous: profileContinuous.value,
      fireRate: profileRate.value,
      bullet: profileBullet.value,
      fireProps: profileFireProps.value,
      fireProjectile: profileFireProjectile.value,
      check: profileCheck.value
    }
  )
  if (built.changed.length === 0) {
    profileError.value = 'Profile 中没有待应用的配置块'
    return
  }
  if (!setBaseProfile(built.params)) {
    profileError.value = '发送失败，暂存内容已保留'
    return
  }

  profileError.value = ''
  profilePending.value = true
  pendingProfile = {
    params: built.params,
    label: `${targetLabel()} Fire Profile（${built.changed.length} 组）`
  }
  clearProfilePendingTimer()
  profilePendingTimer = setTimeout(() => {
    profilePendingTimer = null
    if (!pendingProfile) return
    pendingProfile = null
    profilePending.value = false
    profileError.value = '等待 Profile 回包超时，暂存内容已保留'
  }, 8000)
}

function clearProfilePendingTimer() {
  if (profilePendingTimer) clearTimeout(profilePendingTimer)
  profilePendingTimer = null
}

watch(isConnected, connected => {
  if (connected) return
  clearBaseActionTimer()
  clearRefreshOverridesTimer()
  clearProfilePendingTimer()
  pendingBaseAction.value = null
  pendingProfile = null
  profilePending.value = false
  baseActionStatus.value = '连接已断开'
  if (profileBlocks.value.length > 0) profileError.value = '连接已断开，Profile 暂存内容已保留'
  cancelClearOverrides()
  cancelProfileHold()
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function beginClearOverrides() {
  if (baseBusy.value) return
  cancelClearOverrides()
  holdingClear.value = true
  clearHoldTimer = setTimeout(() => {
    clearHoldTimer = null
    holdingClear.value = false
    doClearOverrides()
  }, 600)
}

function cancelClearOverrides() {
  if (clearHoldTimer) clearTimeout(clearHoldTimer)
  clearHoldTimer = null
  holdingClear.value = false
}

onBeforeUnmount(() => {
  cancelClearOverrides()
  cancelProfileHold()
  clearBaseActionTimer()
  clearRefreshOverridesTimer()
  clearProfilePendingTimer()
  cleanupBaseMessage()
  cleanupProfileMessage()
  emit('dirty-change', false)
})

const BASE_COMMANDS_BY_TYPE: Record<string, string[]> = {
  fire_rate: ['set_base_fire_rate', 'set_base_profile'],
  bullet: ['set_base_bullet_type', 'set_base_profile'],
  fire_props: ['set_base_fire_props', 'set_base_profile'],
  fp_props: ['set_base_fire_projectile_props', 'set_base_profile'],
  check_props: ['set_base_check_props', 'set_base_profile'],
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
  <div class="base-fire-component flex flex-col h-full overflow-hidden p-3 gap-3">

    <div class="base-fire-layout flex gap-3 flex-1 min-h-0 overflow-hidden">

      <!-- 左侧：当前覆盖活动列表 + 查询/清除 -->
      <div class="base-fire-sidebar w-56 shrink-0 flex flex-col gap-2">
        <!-- 查询覆盖 -->
        <button @click="refreshBaseOverrides" :disabled="!isConnected || baseBusy" class="px-3 py-1.5 text-sm bg-gray-600 hover:bg-gray-500 rounded-lg text-left disabled:opacity-40">
          {{ pendingBaseAction?.kind === 'query' ? '等待回包' : '刷新当前覆盖' }}
        </button>
        <p v-if="baseActionStatus" class="m-0 text-[11px] text-gray-500">{{ baseActionStatus }}</p>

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
              <select v-model="clearType" :disabled="baseBusy" class="flex-1 bg-gray-600 rounded px-2 py-1 text-xs outline-none disabled:opacity-50">
                <option v-for="t in CLEAR_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
              </select>
            </div>
            <p class="text-[11px] text-gray-500">植物名为空时清除全局覆盖</p>
            <button
              :disabled="!isConnected || baseBusy"
              class="px-3 py-1.5 text-sm bg-red-700 hover:bg-red-600 rounded-lg disabled:opacity-40"
              @pointerdown.prevent="beginClearOverrides"
              @pointerup.prevent="cancelClearOverrides"
              @pointercancel="cancelClearOverrides"
              @pointerleave="cancelClearOverrides"
            >
              {{ holdingClear ? '继续按住' : '按住清除' }}
            </button>
          </div>
        </SectionCard>
      </div>

      <!-- 右侧：编辑器区域 -->
      <div class="base-fire-editor flex-1 min-w-0 overflow-y-auto">
        <div class="flex flex-col gap-3 pb-2">

        <div class="rounded-lg border border-blue-900/60 bg-blue-950/30 px-3 py-2 text-xs text-blue-100">
          0.25 基础覆盖修改 FireComponent Definition。射速和弹种会同时应用到已验证的当前属性代理；其他 FC、发射和检测属性主要影响之后创建的新植物。
        </div>

        <div class="base-edit-mode">
          <button :disabled="baseBusy" :class="editMode === 'single' ? 'active' : ''" @click="editMode = 'single'">单项覆盖</button>
          <button :disabled="baseBusy" :class="editMode === 'profile' ? 'active' : ''" @click="editMode = 'profile'">原子 Profile</button>
        </div>

        <!-- 目标设置 -->
        <div class="p-3 bg-gray-700/40 rounded-lg flex flex-col gap-2">
          <div class="flex items-center gap-3">
            <span class="text-xs text-gray-400 shrink-0">目标植物名</span>
            <div class="flex-1">
              <PlantNameSelect
                v-model="targetName"
                :items="configFireComponents"
                :disabled="profileTargetLocked"
                placeholder="留空 = 全局生效"
              />
            </div>
          </div>

          <!-- FC 选择器 -->
          <div v-if="targetName" class="flex items-center gap-2 flex-wrap">
            <span class="text-xs text-gray-400 shrink-0">FC：</span>
            <template v-if="targetItem?.fire_components?.length">
              <button
                :disabled="profileTargetLocked"
                @click="targetFCId = null"
                class="px-3 py-1 text-xs rounded transition-colors"
                :class="targetFCId === null ? 'bg-orange-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
              >全部</button>
              <button
                v-for="fc in targetItem.fire_components"
                :key="fc.fire_component_id"
                :disabled="profileTargetLocked"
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

        <template v-if="editMode === 'single'">
          <FCRateEditor
            :fire-interval="targetFC?.fireInterval"
            :fire-interval-base="targetFC?.fireIntervalBase"
            :disabled="!isConnected || baseBusy"
            @apply="onRateApply"
            @reset="onRateReset"
          />
          <FCBulletEditor
            :checks="targetFC?.checks"
            :known-bullets="knownBullets"
            :disabled="!isConnected || baseBusy"
            @apply="onBulletApply"
          />
          <FCPropsEditor
            :fc-data="targetFC ?? undefined"
            :disabled="!isConnected || baseBusy"
            @apply="onPropsApply"
          />
          <FCFireProjectileEditor
            :fire-projectile-list="targetFC?.fire_projectile_list"
            :disabled="!isConnected || baseBusy"
            @apply="onFPApply"
          />
          <FCCheckPropsEditor
            :checks="targetFC?.checks"
            :disabled="!isConnected || baseBusy"
            @apply="onCheckApply"
          />
        </template>

        <template v-else>
          <section class="profile-submit-band">
            <div class="profile-options">
              <label>
                <input v-model="profileContinuous" type="checkbox" :disabled="baseBusy" />
                持续覆盖后续植物
              </label>
              <span>{{ profileContinuous ? 'Definition + 当前代理' : '仅当前实例一次' }}</span>
            </div>
            <div class="profile-blocks">
              <button v-for="block in profileBlocks" :key="block.id" :disabled="baseBusy" @click="removeProfileBlock(block.id)">
                {{ block.label }} ×
              </button>
              <span v-if="profileBlocks.length === 0">尚未加入配置块</span>
            </div>
            <div class="profile-actions">
              <button class="clear" :disabled="baseBusy || profileBlocks.length === 0" @click="clearProfileDraft">清空暂存</button>
              <button
                class="apply"
                :disabled="!isConnected || baseBusy || profileBlocks.length === 0"
                @pointerdown.prevent="beginProfileApply"
                @pointerup.prevent="cancelProfileHold"
                @pointercancel="cancelProfileHold"
                @pointerleave="cancelProfileHold"
              >{{ profilePending ? '等待游戏回包' : profileHolding ? '继续按住' : `按住应用 ${profileBlocks.length} 组` }}</button>
            </div>
            <p v-if="profileError">{{ profileError }}</p>
          </section>

          <FCRateEditor
            :fire-interval="targetFC?.fireInterval"
            :fire-interval-base="targetFC?.fireIntervalBase"
            :disabled="!isConnected || baseBusy"
            apply-label="加入 Profile"
            reset-label="移除射速"
            @apply="stageProfileRate"
            @reset="profileRate = null"
          />
          <FCBulletEditor
            :checks="targetFC?.checks"
            :known-bullets="knownBullets"
            :disabled="!isConnected || baseBusy"
            apply-label="加入 Profile"
            @apply="stageProfileBullet"
          />
          <FCPropsEditor
            :fc-data="targetFC ?? undefined"
            :disabled="!isConnected || baseBusy"
            apply-label="加入 Profile"
            @apply="stageProfileFireProps"
          />
          <FCFireProjectileEditor
            :fire-projectile-list="targetFC?.fire_projectile_list"
            :disabled="!isConnected || baseBusy"
            apply-label="加入 Profile"
            @apply="stageProfileFireProjectile"
          />
          <FCCheckPropsEditor
            :checks="targetFC?.checks"
            :disabled="!isConnected || baseBusy"
            apply-label="加入 Profile"
            @apply="stageProfileCheck"
          />
        </template>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.base-edit-mode {
  @apply grid grid-cols-2 gap-1 rounded-md bg-gray-800 p-1;
}

.base-edit-mode button {
  @apply min-h-10 rounded text-xs text-gray-400;
}

.base-edit-mode button.active {
  @apply bg-orange-700 text-white;
}

.profile-submit-band {
  @apply sticky top-0 z-20 border-y border-gray-700 bg-gray-900 px-3 py-2;
}

.profile-options {
  @apply flex min-h-9 flex-wrap items-center justify-between gap-2 text-xs;
}

.profile-options label {
  @apply flex items-center gap-2 text-gray-300;
}

.profile-options input {
  @apply h-5 w-5 accent-orange-500;
}

.profile-options span {
  @apply text-gray-500;
}

.profile-blocks {
  @apply flex min-h-9 flex-wrap items-center gap-1 border-y border-gray-800 py-1;
}

.profile-blocks button {
  @apply rounded bg-orange-950 px-2 py-1 text-[10px] text-orange-200 disabled:opacity-40;
}

.profile-blocks > span {
  @apply text-xs text-gray-500;
}

.profile-actions {
  @apply mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-2;
}

.profile-actions button {
  @apply min-h-10 rounded-md px-3 text-xs font-semibold text-white disabled:opacity-40;
}

.profile-actions .clear {
  @apply bg-gray-700;
}

.profile-actions .apply {
  @apply bg-red-800;
}

.profile-submit-band > p {
  @apply mt-2 text-xs text-red-300;
}

@media (max-width: 700px) {
  .base-fire-component {
    height: auto;
    min-height: 100%;
    overflow: visible;
  }

  .base-fire-layout {
    flex-direction: column;
    overflow: visible;
  }

  .base-fire-sidebar {
    width: 100%;
  }

  .base-fire-sidebar > div:nth-child(2) {
    max-height: 12rem;
    min-height: 7rem;
  }

  .base-fire-editor {
    overflow: visible;
  }
}
</style>
