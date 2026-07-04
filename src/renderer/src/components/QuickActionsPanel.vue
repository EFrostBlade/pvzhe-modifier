<script setup lang="ts">
import { computed, ref, watchEffect } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const {
  gameStatus, isConnected,
  addSun, addCoin, addCrystal,
  setNoFail, setNoCost, setNoCooldown, setFreePlace,
  setConveyorFull, setSeedRainFast,
  setCannonNoCooldown, setNoThunderFlash,
  pauseSpawn,
  setFogVision, setPlantColumn, setFreeSeedbank,
  instantWin, getStatus,
} = useGameState()

type BaseAction = {
  id: string
  label: string
  category: string
  disabled?: boolean
  note?: string
}

type ToggleAction = BaseAction & {
  type: 'toggle'
  enabled: () => boolean
  run: (enabled: boolean) => void
}

type ButtonAction = BaseAction & {
  type: 'button'
  tone?: 'normal' | 'danger'
  run: () => void
}

type QuickAction = ToggleAction | ButtonAction

const editMode = ref(false)
const pinnedActionIds = persistRef<string[]>('quickActions.pinned', [
  'no_cooldown',
  'no_cost',
  'free_place',
  'cannon_no_cooldown',
  'pause_spawn',
])

const disabledFieldEditNote = '0.23.5 C# 暂不适配场上对象实时批量修改'
const disabledParkedNote = '0.23.5 C# 当前无效，暂时搁置'

const actions: QuickAction[] = [
  { id: 'no_fail', label: '不会失败', category: '战斗', type: 'toggle', enabled: () => gameStatus.no_fail, run: setNoFail },
  { id: 'no_cost', label: '免费种植', category: '战斗', type: 'toggle', enabled: () => gameStatus.no_cost, run: setNoCost },
  { id: 'no_cooldown', label: '无冷却', category: '战斗', type: 'toggle', enabled: () => gameStatus.no_cooldown, run: setNoCooldown },
  { id: 'free_place', label: '自由放置', category: '战斗', type: 'toggle', enabled: () => gameStatus.free_place, run: setFreePlace },
  { id: 'conveyor_full', label: '传送带填满', category: '战斗', type: 'toggle', enabled: () => gameStatus.conveyor_full, run: setConveyorFull },
  { id: 'seed_rain_fast', label: '种子雨极速', category: '战斗', type: 'toggle', enabled: () => gameStatus.seed_rain_fast, run: setSeedRainFast },
  { id: 'keep_disposable_plants', label: '一次性植物保留', category: '战斗', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: disabledFieldEditNote },
  { id: 'cannon_no_cooldown', label: '炮类无冷却', category: '战斗', type: 'toggle', enabled: () => gameStatus.cannon_no_cooldown, run: setCannonNoCooldown },
  { id: 'no_craters', label: '无弹坑', category: '战斗', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: disabledParkedNote },
  { id: 'plant_invincible', label: '植物无敌', category: '战斗', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: disabledFieldEditNote },
  { id: 'zombie_invincible', label: '僵尸无敌', category: '战斗', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: disabledFieldEditNote },
  { id: 'pause_spawn', label: '暂停刷怪', category: '战斗', type: 'toggle', enabled: () => gameStatus.pause_spawn, run: pauseSpawn },
  { id: 'time_stopped', label: '时停', category: '战斗', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: disabledParkedNote },
  { id: 'fog_vision', label: '浓雾透视', category: '特殊', type: 'toggle', enabled: () => gameStatus.fog_vision, run: setFogVision },
  { id: 'vase_vision', label: '罐子透视', category: '特殊', type: 'toggle', enabled: () => false, run: () => undefined, disabled: true, note: '0.23.5 C# 实机会显示空白卡片并导致卡顿' },
  { id: 'plant_column', label: '竖排种植', category: '特殊', type: 'toggle', enabled: () => gameStatus.plant_column, run: setPlantColumn },
  { id: 'free_seedbank', label: '自由选卡', category: '特殊', type: 'toggle', enabled: () => gameStatus.free_seedbank, run: setFreeSeedbank },
  { id: 'no_thunder_flash', label: '屏蔽雷电', category: '特殊', type: 'toggle', enabled: () => gameStatus.no_thunder_flash, run: setNoThunderFlash },
  { id: 'clear_craters', label: '清除弹坑', category: '按钮', type: 'button', run: () => undefined, disabled: true, note: disabledParkedNote },
  { id: 'instant_win', label: '直接胜利', category: '按钮', type: 'button', tone: 'danger', run: instantWin },
  { id: 'add_sun_1000', label: '阳光 +1000', category: '按钮', type: 'button', run: () => addSun(1000) },
  { id: 'add_coin_5000', label: '金币 +5000', category: '按钮', type: 'button', run: () => addCoin(5000) },
  { id: 'add_crystal_10', label: '水晶 +10', category: '按钮', type: 'button', run: () => addCrystal(10) },
  { id: 'get_status', label: '刷新状态', category: '按钮', type: 'button', run: getStatus },
]

const actionMap = new Map(actions.map(action => [action.id, action]))
const availableActionIds = new Set(actions.filter(action => !action.disabled).map(action => action.id))
const categories = computed(() => Array.from(new Set(actions.map(action => action.category))))

function sanitizePinnedActionIds(ids: string[]) {
  const seen = new Set<string>()
  return ids.filter(id => {
    if (!availableActionIds.has(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

watchEffect(() => {
  const sanitized = sanitizePinnedActionIds(pinnedActionIds.value)
  if (sanitized.length !== pinnedActionIds.value.length ||
      sanitized.some((id, index) => id !== pinnedActionIds.value[index])) {
    pinnedActionIds.value = sanitized
  }
})

const pinnedActions = computed(() => pinnedActionIds.value
  .map(id => actionMap.get(id))
  .filter((action): action is QuickAction => Boolean(action && !action.disabled)))

function actionsInCategory(category: string) {
  return actions.filter(action => action.category === category)
}

function isPinned(id: string) {
  return pinnedActionIds.value.includes(id)
}

function togglePinned(id: string) {
  const action = actionMap.get(id)
  if (action?.disabled) return
  if (isPinned(id)) {
    pinnedActionIds.value = pinnedActionIds.value.filter(item => item !== id)
    return
  }
  pinnedActionIds.value = [...pinnedActionIds.value, id]
}

function removePinned(id: string) {
  pinnedActionIds.value = pinnedActionIds.value.filter(item => item !== id)
}

function runAction(action: QuickAction) {
  if (!isConnected.value || action.disabled) return
  if (action.type === 'toggle') action.run(!action.enabled())
  else action.run()
  if (action.id !== 'get_status') setTimeout(() => getStatus(), 200)
}
</script>

<template>
  <section class="rounded-xl bg-gray-800 p-4 shadow-lg">
    <div class="mb-3 flex items-center justify-between gap-2">
      <h2 class="text-sm font-bold text-gray-100">常用功能</h2>
      <button
        @click="editMode = !editMode"
        class="rounded-md bg-gray-700 px-2.5 py-1 text-xs font-medium text-gray-200 hover:bg-gray-600"
      >{{ editMode ? '完成' : '修改' }}</button>
    </div>

    <div class="space-y-2">
      <button
        v-for="action in pinnedActions"
        :key="action.id"
        @click="editMode ? removePinned(action.id) : runAction(action)"
        :disabled="!editMode && (!isConnected || action.disabled)"
        :title="action.note"
        class="flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40"
        :class="[
          action.disabled
            ? 'border-amber-900/60 bg-gray-950 text-gray-400'
            : action.type === 'button' && action.tone === 'danger'
            ? 'border-red-900/60 bg-red-950/40 text-red-100 hover:bg-red-900/50'
            : 'border-gray-700 bg-gray-900 text-gray-100 hover:bg-gray-800',
        ]"
      >
        <span class="truncate">
          {{ action.label }}
          <span v-if="action.disabled" class="ml-1 text-[11px] text-amber-300">无效</span>
        </span>
        <span
          v-if="editMode"
          class="rounded bg-red-950 px-2 py-0.5 text-xs text-red-200"
        >移除</span>
        <span
          v-else-if="action.type === 'toggle' && !action.disabled"
          class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
          :class="action.enabled() ? 'bg-emerald-500' : 'bg-gray-600'"
        >
          <span
            class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
            :class="action.enabled() ? 'translate-x-[18px]' : 'translate-x-0.5'"
          />
        </span>
        <span v-else-if="action.disabled" class="rounded bg-amber-950 px-2 py-0.5 text-xs text-amber-200">无效</span>
        <span v-else class="rounded bg-gray-700 px-2 py-0.5 text-xs text-gray-200">执行</span>
      </button>

      <p v-if="pinnedActions.length === 0" class="rounded-lg border border-dashed border-gray-700 px-3 py-3 text-center text-xs text-gray-500">
        暂无固定项；无效功能会自动从常用中移除
      </p>
    </div>

    <div v-if="editMode" class="mt-4 max-h-80 space-y-4 overflow-y-auto pr-1">
      <div v-for="category in categories" :key="category" class="space-y-2">
        <h3 class="text-xs font-semibold uppercase tracking-wide text-gray-500">{{ category }}</h3>
        <button
          v-for="action in actionsInCategory(category)"
          :key="action.id"
          @click="togglePinned(action.id)"
          :disabled="action.disabled"
          :title="action.note"
          class="flex w-full items-center justify-between rounded-lg bg-gray-900 px-3 py-1.5 text-left text-xs text-gray-300 hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span class="truncate">
            {{ action.label }}
            <span v-if="action.disabled" class="ml-1 text-amber-300">无效</span>
          </span>
          <span
            class="ml-2 rounded px-2 py-0.5 font-medium"
            :class="action.disabled ? 'bg-amber-950 text-amber-200' : isPinned(action.id) ? 'bg-emerald-900 text-emerald-200' : 'bg-gray-700 text-gray-400'"
          >{{ action.disabled ? '无效' : isPinned(action.id) ? '已固定' : '固定' }}</span>
        </button>
      </div>
    </div>
  </section>
</template>
