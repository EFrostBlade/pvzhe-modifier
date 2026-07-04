<script setup lang="ts">
/**
 * 场上僵尸实时查看/修改
 * 功能：筛选查询、属性表格、在线修改、动作执行、自动刷新
 */
import { ref, watch, onUnmounted, computed } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'
import PropertyHint from './PropertyHint.vue'

const {
  isConnected, gameStatus, fieldZombies, selectedFieldZombie, zombies,
  queryZombiesField, modifyZombies, zombieAction
} = useGameState()

const fieldMutationDisabled = true
const fieldMutationDisabledText = '0.23.5 C# 暂不适配场上僵尸实时修改，仅保留查询。'

// ── 中文名映射 (name → display) ──────────────────────────────────────────────
const zombieDisplayMap = computed(() => {
  const m = new Map<string, string>()
  for (const z of zombies.value) m.set(z.name, z.display)
  return m
})

function zombieDisplay(name: string) {
  return zombieDisplayMap.value.get(name) || name
}

// ── 筛选（客户端过滤摘要列表，同时匹配中文名/英文名） ───────────────────────
const filterName = persistRef('fz.filterName', '')

const filteredZombies = computed(() => {
  const q = filterName.value.trim().toLowerCase()
  if (!q) return fieldZombies.value
  return fieldZombies.value.filter(z =>
    z.name.toLowerCase().includes(q) ||
    (zombieDisplayMap.value.get(z.name) || '').toLowerCase().includes(q)
  )
})

function doQuery() { queryZombiesField() }

// ── 自动刷新 ──────────────────────────────────────────────────────────────────
const autoRefresh = persistRef('fz.autoRefresh', false)
let timer: ReturnType<typeof setInterval> | null = null

function startAutoRefresh() {
  stopAutoRefresh()
  timer = setInterval(() => {
    if (isConnected.value && gameStatus.in_battle) {
      queryZombiesField()
      if (selectedIid.value !== null) queryZombiesField({ iid: selectedIid.value })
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
const selected = computed(() => selectedFieldZombie.value)

function selectZombie(iid: number) {
  selectedIid.value = iid
  queryZombiesField({ iid })
}

// 切换选中时同步数值输入
watch(selected, () => {
  if (selected.value) editVal.value = String((selected.value as any)[editKey.value] ?? '')
})
const editableProps = [
  { key: 'hitpoints', label: '生命值' },
  { key: 'hitpointsSave', label: '保存血量' },
  { key: 'hitpointsBase', label: '基础生命' },
  { key: 'hitpointsNearDeath', label: '濒死生命' },
  { key: 'height', label: '高度' },
  { key: 'impactAudio', label: '受击音效' },
  { key: 'zombiePhysique', label: '僵尸体质' },
  { key: 'hitpointScale', label: '血量倍数' },
  { key: 'dealHurtScale', label: '伤害倍数' },
  { key: 'walkSpeedScale', label: '行走速度倍数' },
  { key: 'timeScale', label: '时间缩放' },
  { key: 'timeScaleInit', label: '初始时间缩放' },
  { key: 'timeScaleSave', label: '保存时间缩放' },
  { key: 'camp', label: '阵营' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'maskFlags', label: '遮罩标志' },
  { key: 'unUseBuffFlags', label: '未使用Buff标志' },
  { key: 'physiqueTypeFlags', label: '体质标志' },
  { key: 'elementFlags', label: '元素标志' },
  { key: 'isChests', label: '箱子单位' },
  { key: 'invincible', label: '无敌' },
  { key: 'invincibleHurt', label: '伤害无敌' },
  { key: 'invincibleSmash', label: '碾压无敌' },
  { key: 'isPause', label: '暂停' },
  { key: 'sleep', label: '睡眠' },
  { key: 'wakeUp', label: '唤醒' },
  { key: 'hypnoses', label: '催眠' },
  { key: 'hologram', label: '全息' },
  { key: 'keepArmor', label: '保留护甲' },
  { key: 'keepAlive', label: '保持存活' },
  { key: 'canCollection', label: '能收集' },
  { key: 'canBeCollection', label: '能被收集' },
  { key: 'explosionHurt', label: '爆炸伤害' },
  { key: 'smashHurt', label: '碾压伤害' },
  { key: 'dragHurt', label: '拖动伤害' },
  { key: 'spikeHurt', label: '尖刺伤害' },
  { key: 'biteHurt', label: '咬伤' },
  { key: 'invisible', label: '隐形' },
  { key: 'inWater', label: '在水中' },
  { key: 'iceSpeedDown', label: '冰冻减速' },
  { key: 'canProjectileCheck', label: '检测射弹' },
  { key: 'canCarry', label: '能携带' },
  { key: 'isUnlimitedFire', label: '无限射击' },
  { key: 'allLineCheck', label: '全行检测' },
  { key: 'canMowerMove', label: '可被小车移动' },
  { key: 'isRise', label: '升起状态' },
  { key: 'isShovel', label: '铲除状态' },
  { key: 'isSmash', label: '碾压状态' },
  { key: 'isExplode', label: '爆炸状态' },
  { key: 'isChomp', label: '吞咬状态' },
]

const editKey = ref(editableProps[0].key)
const editVal = ref('')
watch(editKey, () => {
  if (selected.value) editVal.value = String((selected.value as any)[editKey.value] ?? '')
})
// 自动刷新导致实体数据变化时同步
watch(() => (selected.value as any)?.[editKey.value], (v) => {
  editVal.value = String(v ?? '')
})

// 修改范围
const modifyScope = ref<'selected' | 'filter' | 'all'>('selected')
const modifyError = ref('')

const modifyBlockedReason = computed(() => {
  if (modifyScope.value === 'selected' && selectedIid.value === null) return '请先从左侧选择僵尸'
  if (modifyScope.value === 'filter' && !filterName.value.trim()) return '按筛选修改前需要先输入筛选名称'
  return ''
})

function getModifyFilter() {
  if (modifyScope.value === 'selected' && selectedIid.value !== null) return { iid: selectedIid.value }
  if (modifyScope.value === 'filter') return { name: filterName.value.trim() }
  return undefined
}

function applyModify() {
  if (!editKey.value) return
  if (fieldMutationDisabled) {
    modifyError.value = fieldMutationDisabledText
    return
  }
  if (modifyBlockedReason.value) {
    modifyError.value = modifyBlockedReason.value
    return
  }
  modifyError.value = ''
  let parsed: unknown = editVal.value
  if (editVal.value === 'true') parsed = true
  else if (editVal.value === 'false') parsed = false
  else if (!isNaN(Number(editVal.value)) && editVal.value !== '') parsed = Number(editVal.value)
  modifyZombies({ [editKey.value]: parsed }, getModifyFilter())
  setTimeout(doQuery, 200)
}

function batchModify(props: Record<string, unknown>) {
  if (fieldMutationDisabled) {
    modifyError.value = fieldMutationDisabledText
    return
  }
  if (modifyBlockedReason.value) {
    modifyError.value = modifyBlockedReason.value
    return
  }
  modifyError.value = ''
  modifyZombies(props, getModifyFilter())
  setTimeout(doQuery, 200)
}

// ── 动作 ──────────────────────────────────────────────────────────────────────
const actionVal = ref(0)
const armorName = ref('')

function doAction(action: string, args?: Record<string, unknown>) {
  if (fieldMutationDisabled) {
    modifyError.value = fieldMutationDisabledText
    return
  }
  zombieAction(action, args, getActionFilter())
  setTimeout(doQuery, 300)
}

// bool 属性键集合
const booleanProps = [
  { key: 'isChests', label: '箱子单位' },
  { key: 'invincible', label: '无敌' },
  { key: 'invincibleHurt', label: '伤害无敌' },
  { key: 'invincibleSmash', label: '碾压无敌' },
  { key: 'isPause', label: '暂停' },
  { key: 'sleep', label: '睡眠' },
  { key: 'wakeUp', label: '唤醒' },
  { key: 'hypnoses', label: '催眠' },
  { key: 'hologram', label: '全息' },
  { key: 'keepArmor', label: '保留护甲' },
  { key: 'keepAlive', label: '保持存活' },
  { key: 'canCollection', label: '能收集' },
  { key: 'canBeCollection', label: '能被收集' },
  { key: 'invisible', label: '隐形' },
  { key: 'inWater', label: '在水中' },
  { key: 'iceSpeedDown', label: '冰冻减速' },
  { key: 'canProjectileCheck', label: '检测射弹' },
  { key: 'canCarry', label: '能携带' },
  { key: 'isUnlimitedFire', label: '无限射击' },
  { key: 'allLineCheck', label: '全行检测' },
  { key: 'canMowerMove', label: '可被小车移动' },
  { key: 'isRise', label: '升起状态' },
  { key: 'isShovel', label: '铲除状态' },
  { key: 'isSmash', label: '碾压状态' },
  { key: 'isExplode', label: '爆炸状态' },
  { key: 'isChomp', label: '吞咬状态' },
] as const
const boolPropKeys = new Set<string>(booleanProps.map(p => p.key))
const isBoolKey = computed(() => boolPropKeys.has(editKey.value))

const textProps = [
  { key: 'impactAudio', label: '受击音效' },
] as const

// 动作范围
const actionScope = ref<'selected' | 'all'>('selected')
function getActionFilter() {
  if (actionScope.value === 'selected' && selectedIid.value !== null) return { iid: selectedIid.value }
  return undefined
}

// 数值属性（仅用于展示）
const numericProps = [
  { key: 'hitpoints', label: '生命值' },
  { key: 'hitpointsSave', label: '保存血量' },
  { key: 'hitpointsBase', label: '基础生命' },
  { key: 'hitpointsNearDeath', label: '濒死生命' },
  { key: 'height', label: '高度' },
  { key: 'zombiePhysique', label: '僵尸体质' },
  { key: 'hitpointScale', label: '血量倍数' },
  { key: 'dealHurtScale', label: '伤害倍数' },
  { key: 'walkSpeedScale', label: '行走速度倍数' },
  { key: 'timeScale', label: '时间缩放' },
  { key: 'timeScaleInit', label: '初始时间缩放' },
  { key: 'timeScaleSave', label: '保存时间缩放' },
  { key: 'camp', label: '阵营' },
  { key: 'config_attack', label: '攻击力' },
  { key: 'config_smashAttack', label: '碾压攻击' },
  { key: 'config_physique', label: '体质' },
  { key: 'collisionFlags', label: '碰撞标志' },
  { key: 'explosionHurt', label: '爆炸伤害' },
  { key: 'smashHurt', label: '碾压伤害' },
  { key: 'dragHurt', label: '拖动伤害' },
  { key: 'spikeHurt', label: '尖刺伤害' },
  { key: 'biteHurt', label: '咬伤' },
] as const

</script>

<template>
  <div class="flex flex-col h-full overflow-hidden p-4 gap-3">

    <!-- 顶部工具栏 -->
    <div class="flex flex-wrap items-center gap-2 shrink-0">
      <input v-model="filterName" placeholder="筛选 (中文/英文名)" class="px-2 py-1 bg-gray-700 rounded text-sm w-44" />
      <button @click="doQuery" class="px-3 py-1 text-sm bg-blue-600 hover:bg-blue-500 rounded">查询</button>
      <label class="flex items-center gap-1 text-xs text-gray-400 ml-2">
        <input type="checkbox" v-model="autoRefresh" class="accent-blue-500" /> 自动刷新(500ms)
      </label>
      <span class="text-xs text-gray-500 ml-auto">共 {{ fieldZombies.length }} 个僵尸</span>
    </div>
    <div class="rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2 text-xs text-amber-100 shrink-0">
      场上僵尸实时修改当前标记为无效：0.23.5 C# 首轮迁移不适配批量属性写入和动作调用，本页仅用于查询观察。
    </div>

    <!-- 主体区域 -->
    <div class="flex-1 min-h-0 flex gap-3">

      <!-- 左侧：实体列表 -->
      <div class="w-72 shrink-0 flex flex-col bg-gray-750 rounded-lg overflow-hidden border border-gray-700">
        <div class="px-3 py-1.5 bg-gray-700 text-xs font-semibold text-gray-300">僵尸列表</div>
        <div class="flex-1 overflow-y-auto">
          <div
            v-for="z in filteredZombies" :key="z.iid"
            @click="selectZombie(z.iid)"
            class="px-3 py-1.5 text-sm cursor-pointer border-b border-gray-700/50 flex items-center gap-2 transition-colors"
            :class="selectedIid === z.iid ? 'bg-blue-600/30 text-white' : 'hover:bg-gray-700/50'"
          >
            <span class="text-gray-500 text-xs w-10 text-right font-mono shrink-0">{{ z.iid }}</span>
            <span class="flex-1 truncate">{{ zombieDisplay(z.name) }}</span>
            <span class="text-gray-500 text-xs truncate max-w-[5rem]">{{ z.name }}</span>
          </div>
          <div v-if="fieldZombies.length === 0" class="p-4 text-sm text-gray-500 text-center">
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
              <span class="font-semibold">{{ selected.display || selected.name }}</span>
              <span class="text-xs text-gray-400">#{{ selected.index }}</span>
              <span class="text-xs px-1.5 py-0.5 rounded bg-gray-600">{{ selected.name }}</span>
              <span class="text-xs text-gray-400">行{{ selected.line }} 格({{ selected.gridPos.x }},{{ selected.gridPos.y }})</span>
            </div>
            <div class="text-xs text-gray-400">
              全局位置 ({{ selected.globalPos?.x?.toFixed(1) }}, {{ selected.globalPos?.y?.toFixed(1) }})
            </div>
            <!-- 护甲 -->
            <div v-if="selected.armor && selected.armor.length > 0" class="mt-2">
              <span class="text-xs text-gray-400">护甲：</span>
              <span v-for="a in selected.armor" :key="a.name" class="inline-block text-xs bg-gray-600 rounded px-1.5 py-0.5 mr-1">
                {{ a.name }} ({{ a.hp }}/{{ a.maxHp }})
              </span>
            </div>
          </div>

          <!-- 数值属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">数值属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="np in numericProps" :key="np.key" class="flex items-center gap-2 text-sm">
                <PropertyHint :prop-key="np.key" :label="np.label" label-class="text-gray-400 w-28 shrink-0" />
                <span class="text-gray-300 font-mono">{{ (selected as any)[np.key] }}</span>
              </div>
            </div>
          </div>

          <!-- 文本属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">文本属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="tp in textProps" :key="tp.key" class="flex items-center gap-2 text-sm min-w-0">
                <PropertyHint :prop-key="tp.key" :label="tp.label" label-class="text-gray-400 w-28 shrink-0" />
                <span class="text-gray-300 font-mono truncate">{{ (selected as any)[tp.key] || '-' }}</span>
              </div>
            </div>
          </div>

          <!-- 状态属性 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="text-xs text-gray-400 mb-2 font-semibold">状态属性</div>
            <div class="grid grid-cols-2 gap-x-4 gap-y-1">
              <div v-for="bp in booleanProps" :key="bp.key" class="flex items-center gap-2 text-sm">
                <PropertyHint :prop-key="bp.key" :label="bp.label" label-class="text-gray-400 w-28 shrink-0" />
                <span class="font-mono" :class="(selected as any)[bp.key] ? 'text-green-400' : 'text-gray-500'">
                  {{ (selected as any)[bp.key] }}
                </span>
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
                <button @click="modifyScope = 'all'" class="px-2 py-0.5 rounded" :class="modifyScope === 'all' ? 'bg-orange-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">全部僵尸</button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <PropertyHint :prop-key="editKey" label="当前属性" label-class="text-xs text-gray-400 shrink-0" side="right" />
              <select v-model="editKey" class="px-2 py-1 bg-gray-600 rounded text-sm flex-1">
                <option v-for="p in editableProps" :key="p.key" :value="p.key">{{ p.label }} ({{ p.key }})</option>
              </select>
              <select v-if="isBoolKey" v-model="editVal" class="px-2 py-1 bg-gray-600 rounded text-sm w-32">
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
              <input v-else v-model="editVal" placeholder="值" class="px-2 py-1 bg-gray-600 rounded text-sm w-32" />
              <button @click="applyModify" :disabled="fieldMutationDisabled || !!modifyBlockedReason" class="px-3 py-1 text-sm bg-green-600 hover:bg-green-500 rounded shrink-0 disabled:opacity-40 disabled:cursor-not-allowed">应用</button>
            </div>
            <div v-if="modifyError || modifyBlockedReason" class="mt-1 text-xs text-red-400">
              {{ modifyError || modifyBlockedReason }}
            </div>
            <div v-if="modifyScope !== 'selected'" class="mt-1 text-xs text-orange-400">
              {{ modifyScope === 'all' ? '⚠ 将修改场上全部僵尸' : '⚠ 将修改符合筛选条件的所有僵尸' }}
            </div>
          </div>

          <!-- 动作区 -->
          <div class="bg-gray-700/50 rounded-lg p-3">
            <div class="flex items-center justify-between mb-2">
              <span class="text-xs text-gray-400 font-semibold">动作</span>
              <div class="flex items-center gap-1 text-xs">
                <span class="text-gray-500">范围：</span>
                <button @click="actionScope = 'selected'" class="px-2 py-0.5 rounded" :class="actionScope === 'selected' ? 'bg-blue-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">仅选中</button>
                <button @click="actionScope = 'all'" class="px-2 py-0.5 rounded" :class="actionScope === 'all' ? 'bg-orange-600 text-white' : 'bg-gray-600 text-gray-300 hover:bg-gray-500'">全部僵尸</button>
              </div>
            </div>
            <div class="flex flex-wrap gap-2 mb-2">
              <!-- <button @click="doAction('kill')" class="px-3 py-1 text-sm bg-red-700 hover:bg-red-600 rounded">击杀</button> -->
              <button @click="doAction('destroy')" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-red-800 hover:bg-red-700 rounded disabled:opacity-40 disabled:cursor-not-allowed">销毁</button>
              <button @click="doAction('armor_clear')" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-gray-600 hover:bg-gray-500 rounded disabled:opacity-40 disabled:cursor-not-allowed">清除护甲</button>
            </div>
            <div class="flex items-center gap-2 mb-2">
              <input v-model.number="actionVal" type="number" placeholder="数值" class="px-2 py-1 bg-gray-600 rounded text-sm w-24" />
              <button @click="doAction('hurt', { value: actionVal })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-orange-700 hover:bg-orange-600 rounded disabled:opacity-40 disabled:cursor-not-allowed">普通伤害</button>
              <button @click="doAction('explode_hurt', { value: actionVal })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-orange-800 hover:bg-orange-700 rounded disabled:opacity-40 disabled:cursor-not-allowed">爆炸伤害</button>
              <button @click="doAction('smash_hurt', { value: actionVal })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-orange-900 hover:bg-orange-800 rounded disabled:opacity-40 disabled:cursor-not-allowed">碾压伤害</button>
              <button @click="doAction('health', { value: actionVal })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-teal-700 hover:bg-teal-600 rounded disabled:opacity-40 disabled:cursor-not-allowed">恢复</button>
            </div>
            <div class="flex items-center gap-2">
              <input v-model="armorName" placeholder="护甲名称" class="px-2 py-1 bg-gray-600 rounded text-sm w-40" />
              <button @click="doAction('armor_add', { armor: armorName })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-blue-700 hover:bg-blue-600 rounded disabled:opacity-40 disabled:cursor-not-allowed">添加护甲</button>
              <button @click="doAction('armor_delete', { armor: armorName })" :disabled="fieldMutationDisabled" class="px-3 py-1 text-sm bg-gray-600 hover:bg-gray-500 rounded disabled:opacity-40 disabled:cursor-not-allowed">删除护甲</button>
            </div>
          </div>
        </template>

        <div v-else class="flex-1 flex items-center justify-center text-gray-500 text-sm">
          从左侧列表点击僵尸加载详情
        </div>
      </div>

    </div>
  </div>
</template>
