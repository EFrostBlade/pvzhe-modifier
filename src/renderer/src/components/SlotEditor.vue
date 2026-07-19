<script setup lang="ts">
/**
 * 卡槽修改页
 * 功能：显示当前卡槽、替换卡牌、修改费用/冷却
 */
import { ref, computed, watch } from 'vue'
import { useGameState, type SlotInfo, type CardInfo } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const {
  plants, zombies, gameStatus, isConnected,
  setSlot, setPacketCost, setPacketCooldown, setSlotCount, getStatus
} = useGameState()

// ── 卡槽格数 ────────────────────────────────────────────────────────────────
const newSlotCount = ref(gameStatus.slots.length || 7)
const currentSlotCount = computed(() => gameStatus.slots.length)
const minimumExpandedCount = computed(() => Math.min(16, currentSlotCount.value + 1))
const canApplySlotCount = computed(() =>
  isConnected.value &&
  currentSlotCount.value > 0 &&
  Number.isInteger(newSlotCount.value) &&
  newSlotCount.value > currentSlotCount.value &&
  newSlotCount.value <= 16
)

watch(currentSlotCount, count => {
  if (count > 0 && newSlotCount.value <= count) newSlotCount.value = Math.min(16, count + 1)
}, { immediate: true })

function applySlotCount() {
  if (!canApplySlotCount.value) return
  setSlotCount(newSlotCount.value)
  setTimeout(() => getStatus(), 300)
}

// ── 当前编辑的卡槽索引 ──────────────────────────────────────────────────────
const editingSlot = ref<number | null>(null)

// ── 编辑表单值 ──────────────────────────────────────────────────────────────
const editName = ref('')
const editCost = ref(0)
const editCooldown = ref(0)
const slotSearch = ref('')
const slotCardType = ref<'plant' | 'zombie'>('plant')

const filteredPlants = computed(() => {
  const q = slotSearch.value.trim().toLowerCase()
  const list = slotCardType.value === 'plant' ? plants.value : zombies.value
  if (!q) return list
  return list.filter(
    (p: CardInfo) => p.display.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
  )
})

// ── 选中一个卡槽进行编辑 ────────────────────────────────────────────────────
function startEdit(slot: SlotInfo) {
  editingSlot.value = slot.slot
  editName.value = slot.name
  editCost.value = slot.cost
  editCooldown.value = slot.cooldown
  slotSearch.value = ''
}

function cancelEdit() {
  editingSlot.value = null
}

// ── 提交修改 ────────────────────────────────────────────────────────────────
function applyReplace() {
  if (editingSlot.value === null) return
  const orig = gameStatus.slots.find(s => s.slot === editingSlot.value)
  if (!orig) return

  // 如果卡牌更改了，发送 set_slot
  if (editName.value !== orig.name) {
    setSlot(editingSlot.value, editName.value)
  }
  // 如果费用更改了
  if (editCost.value !== orig.cost) {
    setPacketCost(editingSlot.value, editCost.value)
  }
  // 如果冷却更改了
  if (editCooldown.value !== orig.cooldown) {
    setPacketCooldown(editingSlot.value, editCooldown.value)
  }
  editingSlot.value = null
  // 立即刷新卡槽状态
  setTimeout(() => getStatus(), 200)
}

function selectCard(name: string) {
  editName.value = name
}
const editDisplay = computed(() => {
  const p = plants.value.find(p => p.name === editName.value)
  return p ? p.display : editName.value
})

// ── 批量操作（持久化输入值） ────────────────────────────────────────────────
const batchCost     = persistRef('slot.batchCost', 0)
const batchCooldown = persistRef('slot.batchCooldown', 0)

function batchSetCost() {
  gameStatus.slots.forEach(s => setPacketCost(s.slot, batchCost.value))
  setTimeout(() => getStatus(), 200)
}
function batchSetCooldown() {
  gameStatus.slots.forEach(s => setPacketCooldown(s.slot, batchCooldown.value))
  setTimeout(() => getStatus(), 200)
}
</script>

<template>
  <div class="flex-1 overflow-y-auto rounded-xl bg-gray-800 p-5 space-y-5">

    <p v-if="!isConnected" class="text-gray-500 text-sm text-center py-4">
      请先连接游戏
    </p>

    <!-- ── 刷新按钮 ────────────────────────────────────────────────────────── -->
    <div class="flex items-center gap-3">
      <button @click="getStatus()" :disabled="!isConnected"
        class="flex-1 rounded-lg py-2 text-sm font-medium bg-gray-700 hover:bg-gray-600 text-gray-300
               disabled:opacity-40 disabled:cursor-not-allowed">
        刷新卡槽状态
      </button>
    </div>

    <!-- ── 卡槽格数 ────────────────────────────────────────────────────────── -->
    <div class="flex items-center gap-3 rounded-lg bg-gray-900 border border-gray-700 px-4 py-3">
      <span class="text-sm text-gray-400">扩展卡槽</span>
      <input v-model.number="newSlotCount" type="number" :min="minimumExpandedCount" max="16"
        class="w-20 rounded bg-gray-800 border border-gray-600 px-2 py-1 text-sm text-gray-200 outline-none focus:border-blue-500" />
      <span class="text-xs text-gray-500">当前 {{ currentSlotCount }} 格，仅支持扩槽，最大 16</span>
      <button @click="applySlotCount()" :disabled="!canApplySlotCount"
        class="ml-auto rounded-lg px-4 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-600 text-white
               disabled:opacity-40 disabled:cursor-not-allowed">应用</button>
    </div>

    <!-- ── 空状态 ──────────────────────────────────────────────────────────── -->
    <div v-if="gameStatus.slots.length === 0" class="text-sm text-gray-500 text-center py-4">
      暂无卡槽数据，请在战斗中点击刷新
    </div>

    <!-- ── 卡槽列表 ────────────────────────────────────────────────────────── -->
    <div v-for="slot in gameStatus.slots" :key="slot.slot"
      class="rounded-lg bg-gray-900 border border-gray-700 px-4 py-3 space-y-2">

      <!-- 展示行 -->
      <div class="flex items-center justify-between">
        <div>
          <span class="text-xs text-gray-500 mr-2">槽{{ slot.slot }}</span>
          <span class="text-sm font-medium text-gray-200">{{ slot.display || slot.name }}</span>
        </div>
        <div class="flex items-center gap-3 text-xs text-gray-400">
          <span>☀{{ slot.cost }}</span>
          <span>⏱{{ slot.cooldown }}s</span>
          <span :class="slot.ready ? 'text-green-400' : 'text-gray-600'">
            {{ slot.ready ? '就绪' : '冷却中' }}
          </span>
          <button @click="startEdit(slot)"
            class="text-blue-400 hover:text-blue-300 ml-2">编辑</button>
        </div>
      </div>

      <!-- 编辑面板（当选中此槽位时展开） -->
      <div v-if="editingSlot === slot.slot" class="space-y-3 pt-2 border-t border-gray-700">
        <!-- 替换卡牌 -->
        <div class="space-y-1.5">
          <p class="text-xs text-gray-400">
            替换卡牌：<span class="text-blue-300">{{ editDisplay }}</span>
          </p>
          <!-- 植物/僵尸切换 -->
          <div class="flex rounded overflow-hidden border border-gray-600 self-start">
            <button @click="slotCardType = 'plant'; slotSearch = ''"
              class="px-3 py-1 text-xs transition-colors"
              :class="slotCardType === 'plant' ? 'bg-green-700 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'">
              植物
            </button>
            <button @click="slotCardType = 'zombie'; slotSearch = ''"
              class="px-3 py-1 text-xs transition-colors"
              :class="slotCardType === 'zombie' ? 'bg-red-700 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700'">
              僵尸
            </button>
          </div>
          <input v-model="slotSearch" :placeholder="slotCardType === 'plant' ? '搜索植物...' : '搜索僵尸...'"
            class="w-full rounded bg-gray-800 border border-gray-600 px-2 py-1 text-xs text-gray-200
                   outline-none focus:border-blue-500" />
          <div class="max-h-32 overflow-y-auto rounded bg-gray-800 border border-gray-700">
            <button v-for="p in filteredPlants" :key="p.name"
              @click="selectCard(p.name)"
              :class="['w-full text-left px-2 py-1 text-xs border-b border-gray-700/50 transition-colors',
                       p.name === editName ? 'bg-blue-900/40 text-blue-300' : 'text-gray-300 hover:bg-gray-700']">
              {{ p.display }}
              <span class="text-gray-500 ml-1">{{ p.name }}</span>
            </button>
          </div>
        </div>

        <!-- 费用与冷却 -->
        <div class="flex items-center gap-3 flex-wrap">
          <label class="text-xs text-gray-400">
            费用
            <input v-model.number="editCost" type="number" min="0"
              class="w-20 ml-1 rounded bg-gray-800 border border-gray-600 px-2 py-1 text-xs text-gray-200 outline-none focus:border-blue-500" />
          </label>
          <label class="text-xs text-gray-400">
            冷却(s)
            <input v-model.number="editCooldown" type="number" min="0" step="0.5"
              class="w-20 ml-1 rounded bg-gray-800 border border-gray-600 px-2 py-1 text-xs text-gray-200 outline-none focus:border-blue-500" />
          </label>
        </div>

        <!-- 操作按钮 -->
        <div class="flex gap-2">
          <button @click="applyReplace()"
            class="rounded-lg px-4 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-600 text-white">
            应用修改
          </button>
          <button @click="cancelEdit()"
            class="rounded-lg px-4 py-1.5 text-xs font-medium bg-gray-700 hover:bg-gray-600 text-gray-300">
            取消
          </button>
        </div>
      </div>
    </div>

    <!-- ── 批量操作 ────────────────────────────────────────────────────────── -->
    <section v-if="gameStatus.slots.length > 0" class="space-y-3 pt-3 border-t border-gray-700">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">批量操作</h3>
      <div class="flex items-center gap-3 flex-wrap">
        <label class="text-xs text-gray-400">
          全部费用
          <input v-model.number="batchCost" type="number" min="0"
            class="w-20 ml-1 rounded bg-gray-900 border border-gray-700 px-2 py-1 text-xs text-gray-200 outline-none focus:border-blue-500" />
        </label>
        <button @click="batchSetCost()" :disabled="!isConnected"
          class="rounded-lg px-3 py-1 text-xs font-medium bg-blue-800 hover:bg-blue-700 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">应用</button>
        <span class="text-gray-600">|</span>
        <label class="text-xs text-gray-400">
          全部冷却
          <input v-model.number="batchCooldown" type="number" min="0" step="0.5"
            class="w-20 ml-1 rounded bg-gray-900 border border-gray-700 px-2 py-1 text-xs text-gray-200 outline-none focus:border-blue-500" />
        </label>
        <button @click="batchSetCooldown()" :disabled="!isConnected"
          class="rounded-lg px-3 py-1 text-xs font-medium bg-blue-800 hover:bg-blue-700 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">应用</button>
      </div>
    </section>

  </div>
</template>
