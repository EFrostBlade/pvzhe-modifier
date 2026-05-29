<script setup lang="ts">
/**
 * 场上射弹实时查看/修改
 * 功能：筛选查询、属性表格、在线修改、动作执行、自动刷新
 */
import { ref, watch, onUnmounted, computed } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'
import { propertyTitle } from '../utils/propertyTooltips'

const {
  isConnected, gameStatus, fieldProjectiles, selectedFieldProjectile,
  queryProjectiles, modifyProjectiles, projectileAction
} = useGameState()

// ── 筛选（客户端过滤摘要列表） ─────────────────────────────────────────────────
const filterConfigName = persistRef('fproj.filterName', '')

const filteredProjectiles = computed(() => {
  const q = filterConfigName.value.trim().toLowerCase()
  if (!q) return fieldProjectiles.value
  return fieldProjectiles.value.filter(p => p.config_name.toLowerCase().includes(q))
})

function doQuery() { queryProjectiles() }

// ── 自动刷新 ──────────────────────────────────────────────────────────────────
const autoRefresh = persistRef('fproj.autoRefresh', false)
let timer: ReturnType<typeof setInterval> | null = null

function startAutoRefresh() {
  stopAutoRefresh()
  timer = setInterval(() => {
    if (isConnected.value && gameStatus.in_battle) {
      queryProjectiles()
      if (selectedIid.value !== null) queryProjectiles({ iid: selectedIid.value })
    }
  }, 500)
}
function stopAutoRefresh() {
  if (timer) { clearInterval(timer); timer = null }
}

watch(autoRefresh, v => v ? startAutoRefresh() : stopAutoRefresh(), { immediate: true })
onUnmounted(stopAutoRefresh)

// ── 选中实体（用 iid 跟踪） ──────────────────────────────────────────────────
const selectedIid = ref<number | null>(null)
const selected = computed(() => selectedFieldProjectile.value)

function selectProjectile(iid: number) {
  selectedIid.value = iid
  queryProjectiles({ iid })
}

// 切换选中时同步数值输入
watch(selected, () => {
  if (selected.value) editVal.value = String((selected.value as any)[editKey.value] ?? '')
})

// ── 属性修改 ──────────────────────────────────────────────────────────────────
// 数值属性（用于详情展示）
const numericProps = [
  { key: 'damage', label: '伤害' },
  { key: 'speed', label: '速度' },
  { key: 'penetrateNum', label: '穿透数' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'damageFlags', label: '伤害标志' },
  { key: 'fireMethodFlags', label: '射击方法标志' },
  { key: 'projectileHeight', label: '射弹高度' },
  { key: 'fireLength', label: '射程' },
  { key: 'height', label: '高度' },
]

const booleanProps = [
  { key: 'trackOpen', label: '追踪' },
  { key: 'catapultOpen', label: '弹射' },
  { key: 'checkAll', label: '检测全部' },
  { key: 'useFall', label: '下落' },
  { key: 'useGravity', label: '重力' },
  { key: 'checkHeight', label: '检测高度' },
  { key: 'blocked', label: '阻挡' },
] as const

const readOnlyProps = [
  { key: 'over', label: '结束' },
  { key: 'camp', label: '阵营' },
  { key: 'hitOver', label: '命中结束' },
  { key: 'isShooter', label: '发射者' },
  { key: 'extId', label: '扩展ID' },
  { key: 'fireCharacter', label: '开火角色' },
  { key: 'target', label: '目标' },
] as const

function formatValue(value: unknown) {
  if (value === undefined) return ''
  if (value === null) return 'null'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

// 可编辑属性列表（数值 + 布尔，用于修改下拉）
const editableProps = [
  { key: 'damage', label: '伤害' },
  { key: 'speed', label: '速度' },
  { key: 'penetrateNum', label: '穿透数' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'damageFlags', label: '伤害标志' },
  { key: 'fireMethodFlags', label: '射击方法标志' },
  { key: 'projectileHeight', label: '射弹高度' },
  { key: 'fireLength', label: '射程' },
  { key: 'height', label: '高度' },
  { key: 'trackOpen', label: '追踪' },
  { key: 'catapultOpen', label: '弹射' },
  { key: 'checkAll', label: '检测全部' },
  { key: 'useFall', label: '下落' },
  { key: 'useGravity', label: '重力' },
  { key: 'checkHeight', label: '检测高度' },
  { key: 'blocked', label: '阻挡' },
]

const editKey = ref(editableProps[0].key)
const editVal = ref('')

// 切换属性键时同步当前实体值
watch(editKey, () => {
  if (selected.value) editVal.value = String((selected.value as any)[editKey.value] ?? '')
})
// 自动刷新导致实体数据变化时同步
watch(() => (selected.value as any)?.[editKey.value], (v) => {
  editVal.value = String(v ?? '')
})

const modifyScope = ref<'selected' | 'filter' | 'all'>('selected')
const modifyError = ref('')

const modifyBlockedReason = computed(() => {
  if (modifyScope.value === 'selected' && selectedIid.value === null) return '请先从左侧选择射弹'
  if (modifyScope.value === 'filter' && !filterConfigName.value.trim()) return '按筛选修改前需要先输入 config_name 筛选'
  return ''
})

function getModifyFilter() {
  if (modifyScope.value === 'selected' && selectedIid.value !== null) return { iid: selectedIid.value }
  if (modifyScope.value === 'filter') return { config_name: filterConfigName.value.trim() }
  return undefined
}

function applyModify() {
  if (!editKey.value) return
  if (modifyBlockedReason.value) {
    modifyError.value = modifyBlockedReason.value
    return
  }
  modifyError.value = ''
  let parsed: unknown = editVal.value
  if (editVal.value === 'true') parsed = true
  else if (editVal.value === 'false') parsed = false
  else if (!isNaN(Number(editVal.value)) && editVal.value !== '') parsed = Number(editVal.value)
  modifyProjectiles({ [editKey.value]: parsed }, getModifyFilter())
  setTimeout(doQuery, 200)
}

function batchModify(props: Record<string, unknown>) {
  if (modifyBlockedReason.value) {
    modifyError.value = modifyBlockedReason.value
    return
  }
  modifyError.value = ''
  modifyProjectiles(props, getModifyFilter())
  setTimeout(doQuery, 200)
}

// ── 动作 ──────────────────────────────────────────────────────────────────────
// bool 属性键集合
const boolPropKeys = new Set<string>(booleanProps.map(p => p.key))
const isBoolKey = computed(() => boolPropKeys.has(editKey.value))

// 动作范围
const actionScope = ref<'selected' | 'all'>('selected')
function getActionFilter() {
  if (actionScope.value === 'selected' && selectedIid.value !== null) return { iid: selectedIid.value }
  return undefined
}

function doAction(action: string) {
  projectileAction(action, getActionFilter())
  setTimeout(doQuery, 300)
}



</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-4 gap-3">

    <!-- 顶部工具栏 -->
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <input v-model="filterConfigName" placeholder="按名称筛选 (config_name)" class="px-2 py-1 bg-gray-700 rounded text-sm w-52" />
      <button @click="doQuery" class="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 rounded">查询</button>
      <label class="flex items-center gap-1 text-xs text-gray-400 ml-2">
        <input type="checkbox" v-model="autoRefresh" class="accent-blue-500" /> 自动刷新(500ms)
      </label>
      <span class="text-xs text-gray-500 ml-auto">共 {{ fieldProjectiles.length }} 个射弹</span>
    </div>

    <!-- 主体区域 -->
    <div class="flex-1 min-h-0 flex gap-3">

      <!-- 左侧：实体列表 -->
      <div class="w-72 shrink-0 flex flex-col bg-gray-750 rounded-lg overflow-hidden border border-gray-700">
        <div class="px-3 py-1.5 bg-gray-700 text-xs font-semibold text-gray-300">射弹列表</div>
        <div class="flex-1 overflow-y-auto">
          <div
            v-for="p in filteredProjectiles" :key="p.iid"
            @click="selectProjectile(p.iid)"
            class="px-3 py-1.5 text-sm cursor-pointer border-b border-gray-700/50 flex items-center gap-2 transition-colors"
            :class="selectedIid === p.iid ? 'bg-blue-600/30 text-white' : 'hover:bg-gray-700/50'"
          >
            <span class="text-gray-500 text-xs w-12 text-right font-mono">{{ p.iid }}</span>
            <span class="flex-1 truncate">{{ p.config_name }}</span>
          </div>
          <div v-if="fieldProjectiles.length === 0" class="p-4 text-sm text-gray-500 text-center">
            点击"查询"或开启自动刷新
          </div>
        </div>
      </div>

      <!-- 右侧：详情 -->
      <div class="flex-1 min-w-0 flex flex-col gap-3 overflow-y-auto">
        <template v-if="selected">
          <!-- 基本信息 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="flex items-center gap-2 mb-2">
              <span class="font-semibold">{{ selected.config_name }}</span>
              <span class="text-xs text-gray-400">#{{ selected.index }}</span>
              <span class="text-xs px-1.5 py-0.5 rounded bg-gray-600">camp: {{ selected.camp }}</span>
              <span v-if="selected.over" class="text-xs text-red-400">已结束</span>
            </div>
            <div class="text-xs text-gray-400">
              位置 ({{ selected.globalPos?.x?.toFixed(1) }}, {{ selected.globalPos?.y?.toFixed(1) }})
              · 速度 ({{ selected.velocity?.x?.toFixed(1) }}, {{ selected.velocity?.y?.toFixed(1) }})
            </div>
          </div>

          <!-- 数值属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">数值属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="np in numericProps" :key="np.key" class="flex items-center gap-2 text-sm">
                <span class="text-gray-400 w-28 shrink-0" :title="propertyTitle(np.key, np.label)">{{ np.label }}</span>
                <span class="text-gray-300 font-mono">{{ (selected as any)[np.key] }}</span>
              </div>
            </div>
          </div>

          <!-- 状态属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">状态属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="bp in booleanProps" :key="bp.key" class="flex items-center gap-2 text-sm">
                <span class="text-gray-400 w-28 shrink-0" :title="propertyTitle(bp.key, bp.label)">{{ bp.label }}</span>
                <span class="font-mono" :class="(selected as any)[bp.key] ? 'text-green-400' : 'text-gray-500'">
                  {{ (selected as any)[bp.key] }}
                </span>
              </div>
            </div>
          </div>

          <!-- 只读属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">只读属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="rp in readOnlyProps" :key="rp.key" class="flex items-center gap-2 text-sm min-w-0">
                <span class="text-gray-400 w-28 shrink-0" :title="propertyTitle(rp.key, rp.label)">{{ rp.label }}</span>
                <span class="text-gray-300 font-mono truncate">{{ formatValue((selected as any)[rp.key]) }}</span>
              </div>
            </div>
          </div>

          <!-- 修改属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs text-gray-400 font-semibold">修改属性</span>
              <div class="flex items-center gap-1 text-xs">
                <span class="text-gray-500">范围：</span>
                <button @click="modifyScope = 'selected'" class="px-2 py-0.5 rounded" :class="modifyScope === 'selected' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">仅选中</button>
                <button @click="modifyScope = 'filter'" class="px-2 py-0.5 rounded" :class="modifyScope === 'filter' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">按筛选</button>
                <button @click="modifyScope = 'all'" class="px-2 py-0.5 rounded" :class="modifyScope === 'all' ? 'bg-orange-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">全部射弹</button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <select v-model="editKey" class="px-2 py-1 bg-gray-600 rounded text-sm flex-1" :title="propertyTitle(editKey)">
                <option v-for="p in editableProps" :key="p.key" :value="p.key" :title="propertyTitle(p.key, p.label)">{{ p.label }} ({{ p.key }})</option>
              </select>
              <select v-if="isBoolKey" v-model="editVal" class="px-2 py-1 bg-gray-600 rounded text-sm w-32">
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
              <input v-else v-model="editVal" placeholder="值" class="px-2 py-1 bg-gray-600 rounded text-sm w-32" />
              <button @click="applyModify" :disabled="!!modifyBlockedReason" class="px-3 py-1 text-sm bg-green-600 hover:bg-green-500 rounded shrink-0 disabled:opacity-40">应用</button>
            </div>
            <div v-if="modifyError || modifyBlockedReason" class="mt-1 text-xs text-red-400">
              {{ modifyError || modifyBlockedReason }}
            </div>
            <div v-if="modifyScope !== 'selected'" class="mt-1 text-xs text-orange-400">
              {{ modifyScope === 'all' ? '⚠ 将修改场上全部射弹' : '⚠ 将修改符合筛选条件的所有射弹' }}
            </div>
          </div>

          <!-- 动作区 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs text-gray-400 font-semibold">动作</span>
              <div class="flex items-center gap-1 text-xs">
                <span class="text-gray-500">范围：</span>
                <button @click="actionScope = 'selected'" class="px-2 py-0.5 rounded" :class="actionScope === 'selected' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">仅选中</button>
                <button @click="actionScope = 'all'" class="px-2 py-0.5 rounded" :class="actionScope === 'all' ? 'bg-orange-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">全部射弹</button>
              </div>
            </div>
            <div class="flex gap-2">
              <button @click="doAction('destroy')" class="px-3 py-1 text-sm bg-red-700 hover:bg-red-600 rounded">销毁</button>
              <button @click="doAction('recycle')" class="px-3 py-1 text-sm bg-yellow-700 hover:bg-yellow-600 rounded">回收</button>
            </div>
          </div>
        </template>

        <div v-else class="flex-1 flex items-center justify-center text-gray-500 text-sm">
          从左侧列表选择一个射弹查看详情
        </div>
      </div>

    </div>
  </div>
</template>
