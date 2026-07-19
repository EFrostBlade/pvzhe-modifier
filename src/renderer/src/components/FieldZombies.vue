<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'
import PropertyHint from './PropertyHint.vue'

const {
  isConnected, gameStatus, fieldZombies, selectedFieldZombie, zombies, queryZombiesField,
} = useGameState()

const filterName = persistRef('fz.filterName', '')
const autoRefresh = persistRef('fz.autoRefresh', false)
const selectedIid = ref<number | null>(null)
let timer: ReturnType<typeof setInterval> | null = null

const displayNames = computed(() => new Map(zombies.value.map(item => [item.name, item.display])))
const selected = computed(() => selectedFieldZombie.value)
const filteredZombies = computed(() => {
  const query = filterName.value.trim().toLowerCase()
  if (!query) return fieldZombies.value
  return fieldZombies.value.filter(item =>
    item.name.toLowerCase().includes(query) ||
    (displayNames.value.get(item.name) || '').toLowerCase().includes(query)
  )
})

const numericProps = [
  ['hitpoints', '生命值'], ['hitpointsSave', '保存血量'], ['hitpointsBase', '基础生命'],
  ['hitpointsNearDeath', '濒死生命'], ['height', '高度'], ['zombiePhysique', '僵尸体质'],
  ['hitpointScale', '血量倍数'], ['dealHurtScale', '伤害倍数'], ['walkSpeedScale', '行走速度倍数'],
  ['timeScale', '时间缩放'], ['timeScaleInit', '初始时间缩放'], ['timeScaleSave', '保存时间缩放'],
  ['camp', '阵营'], ['config_attack', '攻击力'], ['config_smashAttack', '碾压攻击'],
  ['config_physique', '配置体质'], ['collisionFlags', '碰撞标志'], ['explosionHurt', '爆炸伤害'],
  ['smashHurt', '碾压伤害'], ['dragHurt', '拖动伤害'], ['spikeHurt', '尖刺伤害'],
  ['biteHurt', '咬伤'],
] as const
const booleanProps = [
  ['isChests', '箱子单位'], ['invincible', '无敌'], ['invincibleHurt', '伤害无敌'],
  ['invincibleSmash', '碾压无敌'], ['isPause', '暂停'], ['sleep', '睡眠'],
  ['wakeUp', '唤醒'], ['hypnoses', '催眠'], ['hologram', '全息'], ['keepArmor', '保留护甲'],
  ['keepAlive', '保持存活'], ['invisible', '隐形'], ['inWater', '在水中'],
  ['iceSpeedDown', '冰冻减速'], ['canProjectileCheck', '检测射弹'], ['canCarry', '能携带'],
  ['isUnlimitedFire', '无限射击'], ['allLineCheck', '全行检测'], ['isRise', '升起状态'],
  ['isShovel', '铲除状态'], ['isSmash', '碾压状态'], ['isExplode', '爆炸状态'],
  ['isChomp', '吞咬状态'],
] as const

function displayName(name: string) {
  return displayNames.value.get(name) || name
}

function queryList() {
  queryZombiesField()
}

function selectZombie(iid: number) {
  selectedIid.value = iid
  queryZombiesField({ iid })
}

function refresh() {
  if (!isConnected.value || !gameStatus.in_battle) return
  queryList()
  if (selectedIid.value !== null) queryZombiesField({ iid: selectedIid.value })
}

function stopAutoRefresh() {
  if (timer) clearInterval(timer)
  timer = null
}

watch(autoRefresh, enabled => {
  stopAutoRefresh()
  if (enabled) timer = setInterval(refresh, 1000)
}, { immediate: true })
onUnmounted(stopAutoRefresh)
</script>

<template>
  <div class="flex h-full flex-col gap-3 overflow-hidden p-4">
    <div class="flex shrink-0 flex-wrap items-center gap-2">
      <input v-model="filterName" placeholder="筛选（中文/英文名）" class="w-52 rounded bg-gray-700 px-2 py-1 text-sm" />
      <button @click="queryList" :disabled="!isConnected" class="rounded bg-blue-600 px-3 py-1 text-sm hover:bg-blue-500 disabled:opacity-40">查询</button>
      <label class="ml-2 flex items-center gap-1 text-xs text-gray-400">
        <input v-model="autoRefresh" type="checkbox" class="accent-blue-500" /> 自动刷新（1 秒）
      </label>
      <span class="ml-auto text-xs text-gray-500">{{ fieldZombies.length }} 个僵尸</span>
    </div>

    <div class="shrink-0 rounded-lg border border-blue-900/60 bg-blue-950/30 px-3 py-2 text-xs text-blue-100">
      0.25 当前仅提供安全只读查询；场上僵尸批量属性修改和动作入口未迁移。
    </div>

    <div class="flex min-h-0 flex-1 gap-3">
      <div class="flex w-72 shrink-0 flex-col overflow-hidden rounded-lg border border-gray-700">
        <div class="shrink-0 bg-gray-700 px-3 py-1.5 text-xs font-semibold text-gray-300">僵尸列表</div>
        <div class="flex-1 overflow-y-auto">
          <button
            v-for="zombie in filteredZombies"
            :key="zombie.iid"
            @click="selectZombie(zombie.iid)"
            class="flex w-full items-center gap-2 border-b border-gray-700/50 px-3 py-1.5 text-left text-sm"
            :class="selectedIid === zombie.iid ? 'bg-blue-600/30 text-white' : 'hover:bg-gray-700/50'"
          >
            <span class="w-12 shrink-0 text-right font-mono text-xs text-gray-500">{{ zombie.iid }}</span>
            <span class="min-w-0 flex-1 truncate">{{ displayName(zombie.name) }}</span>
            <span class="max-w-24 truncate text-xs text-gray-500">{{ zombie.name }}</span>
          </button>
          <p v-if="fieldZombies.length === 0" class="p-4 text-center text-sm text-gray-500">进入战斗后点击查询</p>
        </div>
      </div>

      <div v-if="selected" class="min-w-0 flex-1 space-y-3 overflow-y-auto">
        <section class="rounded-lg bg-gray-700/50 p-3">
          <div class="flex items-center gap-2">
            <span class="font-semibold">{{ selected.display || displayName(selected.name) }}</span>
            <span class="rounded bg-gray-600 px-1.5 py-0.5 text-xs">{{ selected.name }}</span>
            <span class="text-xs text-gray-400">#{{ selected.index }} · 行 {{ selected.line }} · 格 ({{ selected.gridPos.x }}, {{ selected.gridPos.y }})</span>
          </div>
          <p class="mt-1 text-xs text-gray-400">全局位置 ({{ selected.globalPos?.x?.toFixed(1) }}, {{ selected.globalPos?.y?.toFixed(1) }})</p>
          <div v-if="selected.armor?.length" class="mt-2 text-xs text-gray-400">
            护甲：<span v-for="armor in selected.armor" :key="armor.name" class="mr-1 rounded bg-gray-600 px-1.5 py-0.5">{{ armor.name }} ({{ armor.hp }}/{{ armor.maxHp }})</span>
          </div>
        </section>

        <section class="rounded-lg bg-gray-700/50 p-3">
          <h3 class="mb-2 text-xs font-semibold text-gray-400">数值属性</h3>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1">
            <div v-for="[key, label] in numericProps" :key="key" class="flex items-center gap-2 text-sm">
              <PropertyHint :prop-key="key" :label="label" label-class="w-28 shrink-0 text-gray-400" />
              <span class="font-mono text-gray-300">{{ selected[key] }}</span>
            </div>
          </div>
        </section>

        <section class="rounded-lg bg-gray-700/50 p-3">
          <h3 class="mb-2 text-xs font-semibold text-gray-400">状态属性</h3>
          <div class="grid grid-cols-2 gap-x-4 gap-y-1">
            <div v-for="[key, label] in booleanProps" :key="key" class="flex items-center gap-2 text-sm">
              <PropertyHint :prop-key="key" :label="label" label-class="w-28 shrink-0 text-gray-400" />
              <span class="font-mono" :class="selected[key] ? 'text-green-400' : 'text-gray-500'">{{ selected[key] }}</span>
            </div>
          </div>
        </section>
      </div>

      <div v-else class="flex flex-1 items-center justify-center text-sm text-gray-500">从左侧选择僵尸查看详情</div>
    </div>
  </div>
</template>
