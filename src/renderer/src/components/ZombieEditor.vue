<script setup lang="ts">
/**
 * 僵尸修改页
 * 功能：从连接事件获取僵尸列表，在行×列网格中多选位置后批量放置
 * 列 x_offset: col1 = -850, col9 = -200，线性插值
 * 选中僵尸名、行数、已选格子持久化
 */
import { ref, computed } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const { zombies, isConnected, placeZombie, queryZombies } = useGameState()

// ── 搜索（不持久化） ─────────────────────────────────────────────────────────
const search = ref('')

// ── 持久化：选中僵尸、行数、已选格子 ────────────────────────────────────────
const selectedZombie = persistRef('zombie.selected', '')
const rows           = persistRef('zombie.rows', 5)
const selectedCells  = persistRef<string[]>('zombie.cells', [])

const filteredZombies = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return zombies.value
  return zombies.value.filter(
    z => z.display.toLowerCase().includes(q) || z.name.toLowerCase().includes(q)
  )
})

function selectZombie(name: string) {
  selectedZombie.value = name
}
const selectedDisplay = computed(() => {
  const z = zombies.value.find(z => z.name === selectedZombie.value)
  return z ? z.display : ''
})

// ── 参数 ────────────────────────────────────────────────────────────────────
const COLS = 9       // 固定 9 列对应 x_offset 从 -850 到 -200

/** col 1 → -850, col 9 → -200，线性插值 */
function offsetForCol(col: number): number {
  return Math.round(-850 + (col - 1) * (650 / 8))
}

// ── 多选格子 ────────────────────────────────────────────────────────────────
const selectedCellSet = computed(() => new Set(selectedCells.value))

function toggleCell(line: number, col: number) {
  const key = `${line},${col}`
  const idx = selectedCells.value.indexOf(key)
  if (idx >= 0) {
    selectedCells.value.splice(idx, 1)
  } else {
    selectedCells.value.push(key)
  }
}

function isCellSelected(line: number, col: number) {
  return selectedCellSet.value.has(`${line},${col}`)
}

function clearCells() {
  selectedCells.value = []
}

function selectAll() {
  const all: string[] = []
  for (let line = 1; line <= rows.value; line++) {
    for (let col = 1; col <= COLS; col++) {
      all.push(`${line},${col}`)
    }
  }
  selectedCells.value = all
}

// ── 批量放置 ────────────────────────────────────────────────────────────────
function doPlace() {
  if (!selectedZombie.value || selectedCells.value.length === 0 || !isConnected.value) return
  for (const key of selectedCells.value) {
    const [line, col] = key.split(',').map(Number)
    placeZombie(selectedZombie.value, line, offsetForCol(col))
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
      <input v-model="search" placeholder="搜索僵尸名称..."
        class="flex-1 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm text-gray-100
               outline-none focus:border-red-500" />
      <button @click="queryZombies()" :disabled="!isConnected"
        class="rounded-lg px-3 py-1.5 text-xs font-medium bg-gray-700 hover:bg-gray-600 text-gray-300
               disabled:opacity-40 disabled:cursor-not-allowed">
        刷新列表
      </button>
    </div>

    <!-- ── 僵尸列表 ────────────────────────────────────────────────────────── -->
    <div class="max-h-48 overflow-y-auto rounded-lg bg-gray-900 border border-gray-700">
      <div v-if="filteredZombies.length === 0" class="text-sm text-gray-500 text-center py-4">
        {{ zombies.length === 0 ? '连接游戏后自动获取列表' : '无匹配结果' }}
      </div>
      <button v-for="z in filteredZombies" :key="z.name"
        @click="selectZombie(z.name)"
        :class="['w-full text-left px-3 py-1.5 text-sm border-b border-gray-800 transition-colors',
                 z.name === selectedZombie
                   ? 'bg-red-900/40 text-red-300'
                   : 'text-gray-300 hover:bg-gray-800']">
        <span class="font-medium">{{ z.display }}</span>
        <span class="text-gray-500 text-xs ml-2">{{ z.name }}</span>
      </button>
    </div>

    <!-- ── 网格选择 + 放置 ────────────────────────────────────────────────── -->
    <section class="space-y-3">
      <div class="flex items-center justify-between flex-wrap gap-2">
        <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">
          选择位置
          <span v-if="selectedDisplay" class="text-red-400 ml-2 normal-case">{{ selectedDisplay }}</span>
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

      <!-- 列偏移标注 -->
      <div class="flex gap-0.5">
        <div class="w-6 shrink-0" />
        <div v-for="col in COLS" :key="col" class="w-8 text-center text-[9px] text-gray-600 leading-tight">
          <div>{{ col }}</div>
          <div class="text-[8px]">{{ offsetForCol(col) }}</div>
        </div>
      </div>

      <!-- 网格：行×列 -->
      <div v-for="line in rows" :key="line" class="flex items-center gap-0.5">
        <div class="w-6 text-[10px] text-gray-600 text-right shrink-0">{{ line }}</div>
        <button
          v-for="col in COLS" :key="col"
          @click="toggleCell(line, col)"
          :disabled="!isConnected || !selectedZombie"
          :class="[
            'w-8 h-8 rounded text-[9px] font-mono transition-colors leading-tight',
            isCellSelected(line, col)
              ? 'bg-red-600 text-white ring-1 ring-red-400'
              : 'bg-gray-900 text-gray-500 hover:bg-gray-700 hover:text-gray-300',
            'disabled:opacity-30 disabled:cursor-not-allowed'
          ]"
        >{{ line }},{{ col }}</button>
      </div>

      <!-- 放置按钮 -->
      <div class="flex items-center gap-3 pt-1">
        <span class="text-xs text-gray-500">已选 {{ selectedCells.length }} 个位置</span>
        <button @click="doPlace()" :disabled="!isConnected || !selectedZombie || selectedCells.length === 0"
          class="rounded-lg px-5 py-2 text-sm font-medium bg-red-700 hover:bg-red-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed ml-auto">
          放置到选中位置
        </button>
      </div>
    </section>

  </div>
</template>
