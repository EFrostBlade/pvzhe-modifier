<script setup lang="ts">
/**
 * 植物修改页
 * 功能：从连接事件获取植物列表，多选格子后点击放置按钮批量放置
 * 选中植物名、行数、已选格子持久化
 */
import { ref, computed } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const { plants, isConnected, placePlant, queryPlants } = useGameState()

// ── 搜索（不持久化）─────────────────────────────────────────────────────────
const search = ref('')

// ── 持久化：选中植物、行数、已选格子 ────────────────────────────────────────
const selectedPlant  = persistRef('plant.selected', '')
const rows           = persistRef('plant.rows', 5)
const selectedCells  = persistRef<string[]>('plant.cells', [])

const filteredPlants = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return plants.value
  return plants.value.filter(
    p => p.display.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
  )
})

function selectPlant(name: string) {
  selectedPlant.value = name
}
const selectedDisplay = computed(() => {
  const p = plants.value.find(p => p.name === selectedPlant.value)
  return p ? p.display : ''
})

// ── 行列设置 ────────────────────────────────────────────────────────────────
const COLS = 9

// ── 多选格子 ────────────────────────────────────────────────────────────────
const selectedCellSet = computed(() => new Set(selectedCells.value))

function toggleCell(x: number, y: number) {
  const key = `${x},${y}`
  const idx = selectedCells.value.indexOf(key)
  if (idx >= 0) {
    selectedCells.value.splice(idx, 1)
  } else {
    selectedCells.value.push(key)
  }
}

function isCellSelected(x: number, y: number) {
  return selectedCellSet.value.has(`${x},${y}`)
}

function clearCells() {
  selectedCells.value = []
}

function selectAll() {
  const all: string[] = []
  for (let y = 1; y <= rows.value; y++) {
    for (let x = 1; x <= COLS; x++) {
      all.push(`${x},${y}`)
    }
  }
  selectedCells.value = all
}

// ── 批量放置 ────────────────────────────────────────────────────────────────
function doPlace() {
  if (!selectedPlant.value || selectedCells.value.length === 0 || !isConnected.value) return
  for (const key of selectedCells.value) {
    const [x, y] = key.split(',').map(Number)
    placePlant(selectedPlant.value, x, y)
  }
}
</script>

<template>
  <div class="flex-1 overflow-y-auto rounded-xl bg-gray-800 p-5 space-y-5">

    <p v-if="!isConnected" class="text-gray-500 text-sm text-center py-4">
      请先连接游戏
    </p>

    <!-- ── 搜索 + 刷新 ────────────────────────────────────────────────────── -->
    <div class="flex items-center gap-2">
      <input v-model="search" placeholder="搜索植物名称..."
        class="flex-1 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm text-gray-100
               outline-none focus:border-green-500" />
      <button @click="queryPlants()" :disabled="!isConnected"
        class="rounded-lg px-3 py-1.5 text-xs font-medium bg-gray-700 hover:bg-gray-600 text-gray-300
               disabled:opacity-40 disabled:cursor-not-allowed">
        刷新列表
      </button>
    </div>

    <!-- ── 植物列表 ────────────────────────────────────────────────────────── -->
    <div class="max-h-48 overflow-y-auto rounded-lg bg-gray-900 border border-gray-700">
      <div v-if="filteredPlants.length === 0" class="text-sm text-gray-500 text-center py-4">
        {{ plants.length === 0 ? '连接游戏后自动获取列表' : '无匹配结果' }}
      </div>
      <button v-for="p in filteredPlants" :key="p.name"
        @click="selectPlant(p.name)"
        :class="['w-full text-left px-3 py-1.5 text-sm border-b border-gray-800 transition-colors',
                 p.name === selectedPlant
                   ? 'bg-green-900/40 text-green-300'
                   : 'text-gray-300 hover:bg-gray-800']">
        <span class="font-medium">{{ p.display }}</span>
        <span class="text-gray-500 text-xs ml-2">{{ p.name }}</span>
        <span v-if="p.cost >= 0" class="text-yellow-500 text-xs float-right">☀{{ p.cost }}</span>
      </button>
    </div>

    <!-- ── 网格选择 + 放置 ────────────────────────────────────────────────── -->
    <section class="space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">
          选择格子
          <span v-if="selectedDisplay" class="text-green-400 ml-2 normal-case">{{ selectedDisplay }}</span>
        </h3>
        <div class="flex items-center gap-2">
          <select v-model.number="rows" @change="clearCells()"
            class="rounded bg-gray-900 border border-gray-700 px-2 py-1 text-xs text-gray-300 outline-none">
            <option :value="5">5 行</option>
            <option :value="6">6 行（泳池）</option>
          </select>
          <button @click="selectAll()" class="rounded px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300">全选</button>
          <button @click="clearCells()" class="rounded px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 text-gray-300">清空</button>
        </div>
      </div>

      <!-- 列标题 -->
      <div class="flex gap-0.5">
        <div class="w-6 shrink-0" />
        <div v-for="x in COLS" :key="x" class="w-8 text-center text-[10px] text-gray-600">{{ x }}</div>
      </div>

      <!-- 网格：行×列，点击切换选中 -->
      <div v-for="y in rows" :key="y" class="flex items-center gap-0.5">
        <div class="w-6 text-[10px] text-gray-600 text-right shrink-0">{{ y }}</div>
        <button
          v-for="x in COLS" :key="x"
          @click="toggleCell(x, y)"
          :disabled="!isConnected || !selectedPlant"
          :class="[
            'w-8 h-8 rounded text-[10px] font-mono transition-colors',
            isCellSelected(x, y)
              ? 'bg-green-600 text-white ring-1 ring-green-400'
              : 'bg-gray-900 text-gray-500 hover:bg-gray-700 hover:text-gray-300',
            'disabled:opacity-30 disabled:cursor-not-allowed'
          ]"
        >{{ x }},{{ y }}</button>
      </div>

      <!-- 放置按钮 -->
      <div class="flex items-center gap-3 pt-1">
        <span class="text-xs text-gray-500">已选 {{ selectedCells.length }} 格</span>
        <button @click="doPlace()" :disabled="!isConnected || !selectedPlant || selectedCells.length === 0"
          class="rounded-lg px-5 py-2 text-sm font-medium bg-green-700 hover:bg-green-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed ml-auto">
          放置到选中格子
        </button>
      </div>
    </section>

  </div>
</template>
