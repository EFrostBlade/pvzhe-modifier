<script setup lang="ts">
/**
 * 场地修改页 — 植物/僵尸放置
 * 在网格上选择位置，批量放置植物或生成僵尸
 */
import { ref, computed } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const { plants, zombies, isConnected, placePlant, placeZombie, queryPlants, queryZombies } = useGameState()

const mode       = persistRef<'plant' | 'zombie'>('placement.mode', 'plant')
const search     = ref('')
const rows       = persistRef('placement.rows', 5)
const selPlant   = persistRef('placement.plant', '')
const selZombie  = persistRef('placement.zombie', '')
const plantCells = persistRef<string[]>('placement.plantCells', [])
const zombieCells = persistRef<string[]>('placement.zombieCells', [])

const COLS = 9

function offsetForCol(col: number): number {
  return Math.round(-850 + (col - 1) * (650 / 8))
}

// ── 来自 mode 的派生量 ──────────────────────────────────────────────────────
const rawList = computed(() => mode.value === 'plant' ? plants.value : zombies.value)

const filteredList = computed(() => {
  const q = search.value.trim().toLowerCase()
  if (!q) return rawList.value
  return rawList.value.filter(i =>
    i.display.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
  )
})

const selectedName = computed(() =>
  mode.value === 'plant' ? selPlant.value : selZombie.value
)

const selectedDisplay = computed(() => {
  const item = rawList.value.find(i => i.name === selectedName.value)
  return item ? item.display : ''
})

function getCells(): string[] {
  return mode.value === 'plant' ? plantCells.value : zombieCells.value
}
function setCells(val: string[]) {
  if (mode.value === 'plant') plantCells.value = val
  else zombieCells.value = val
}

const cellCount = computed(() => getCells().length)

// ── 操作 ────────────────────────────────────────────────────────────────────
function selectItem(name: string) {
  if (mode.value === 'plant') selPlant.value = name
  else selZombie.value = name
}

function toggleCell(row: number, col: number) {
  const key = `${row},${col}`
  const cells = getCells()
  const idx = cells.indexOf(key)
  if (idx >= 0) { const c = [...cells]; c.splice(idx, 1); setCells(c) }
  else setCells([...cells, key])
}

function isCellSelected(row: number, col: number) {
  return getCells().includes(`${row},${col}`)
}

function clearCells() { setCells([]) }

function selectAll() {
  const all: string[] = []
  for (let r = 1; r <= rows.value; r++)
    for (let c = 1; c <= COLS; c++)
      all.push(`${r},${c}`)
  setCells(all)
}

function refreshList() {
  if (mode.value === 'plant') queryPlants()
  else queryZombies()
  search.value = ''
}

function switchMode(m: 'plant' | 'zombie') {
  mode.value = m
  search.value = ''
}

function doPlace() {
  const name = selectedName.value
  const cells = getCells()
  if (!name || cells.length === 0 || !isConnected.value) return
  if (mode.value === 'plant') {
    for (const key of cells) {
      const [row, col] = key.split(',').map(Number)
      placePlant(name, col, row)
    }
  } else {
    for (const key of cells) {
      const [line, col] = key.split(',').map(Number)
      placeZombie(name, line, offsetForCol(col))
    }
  }
}
</script>

<template>
  <div class="flex flex-col h-full overflow-y-auto p-4 gap-4">

    <p v-if="!isConnected" class="text-gray-500 text-sm text-center py-2">
      请先连接游戏
    </p>

    <!-- ── 模式切换 ──────────────────────────────────────────────────────── -->
    <div class="flex items-center gap-3 shrink-0">
      <div class="flex rounded-lg overflow-hidden border border-gray-700">
        <button
          @click="switchMode('plant')"
          class="px-5 py-1.5 text-sm font-medium transition-colors"
          :class="mode === 'plant'
            ? 'bg-green-700 text-white'
            : 'bg-gray-800 text-gray-400 hover:bg-gray-700'"
        >植物放置</button>
        <button
          @click="switchMode('zombie')"
          class="px-5 py-1.5 text-sm font-medium transition-colors"
          :class="mode === 'zombie'
            ? 'bg-red-700 text-white'
            : 'bg-gray-800 text-gray-400 hover:bg-gray-700'"
        >僵尸放置</button>
      </div>
      <span v-if="selectedDisplay"
        class="text-sm font-medium"
        :class="mode === 'plant' ? 'text-green-400' : 'text-red-400'">
        已选：{{ selectedDisplay }}
      </span>
    </div>

    <!-- ── 主体区域 ─────────────────────────────────────────────────────── -->
    <div class="flex gap-4 flex-1">

      <!-- 左：实体列表 -->
      <div class="w-64 shrink-0 flex flex-col gap-2">
        <!-- 搜索 + 刷新 -->
        <div class="flex items-center gap-2">
          <input
            v-model="search"
            :placeholder="mode === 'plant' ? '搜索植物...' : '搜索僵尸...'"
            class="flex-1 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm
                   outline-none focus:border-blue-500"
          />
          <button @click="refreshList()" :disabled="!isConnected"
            class="rounded-lg px-3 py-1.5 text-xs bg-gray-700 hover:bg-gray-600
                   disabled:opacity-40 disabled:cursor-not-allowed">
            刷新
          </button>
        </div>

        <!-- 实体列表 -->
        <div class="flex-1 max-h-[420px] overflow-y-auto rounded-lg bg-gray-900 border border-gray-700">
          <div v-if="filteredList.length === 0" class="text-sm text-gray-500 text-center py-6">
            {{ rawList.length === 0 ? '连接后自动获取列表' : '无匹配结果' }}
          </div>
          <button
            v-for="item in filteredList"
            :key="item.name"
            @click="selectItem(item.name)"
            class="w-full text-left px-3 py-1.5 text-sm border-b border-gray-800 transition-colors"
            :class="item.name === selectedName
              ? mode === 'plant'
                ? 'bg-green-900/40 text-green-300'
                : 'bg-red-900/40 text-red-300'
              : 'text-gray-300 hover:bg-gray-800'"
          >
            <span class="font-medium">{{ item.display }}</span>
            <span class="text-gray-500 text-xs ml-2">{{ item.name }}</span>
            <span v-if="'cost' in item && (item as any).cost >= 0 && mode === 'plant'"
              class="text-yellow-500 text-xs float-right">☀{{ (item as any).cost }}</span>
          </button>
        </div>
      </div>

      <!-- 右：网格区域 -->
      <div class="flex-1 flex flex-col gap-3">
        <!-- 网格控制栏 -->
        <div class="flex items-center justify-between flex-wrap gap-2">
          <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">
            {{ mode === 'plant' ? '选择格子放置植物' : '选择位置生成僵尸' }}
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
          <div v-for="c in COLS" :key="c" class="w-9 text-center leading-tight">
            <div class="text-[10px] text-gray-500">{{ c }}</div>
            <div v-if="mode === 'zombie'" class="text-[8px] text-gray-600">{{ offsetForCol(c) }}</div>
          </div>
        </div>

        <!-- 网格行 -->
        <div v-for="r in rows" :key="r" class="flex items-center gap-0.5">
          <div class="w-6 text-[10px] text-gray-600 text-right shrink-0">{{ r }}</div>
          <button
            v-for="c in COLS" :key="c"
            @click="toggleCell(r, c)"
            :disabled="!isConnected || !selectedName"
            class="w-9 h-9 rounded text-[9px] font-mono transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
            :class="isCellSelected(r, c)
              ? mode === 'plant'
                ? 'bg-green-600 text-white ring-1 ring-green-400'
                : 'bg-red-600 text-white ring-1 ring-red-400'
              : 'bg-gray-900 text-gray-500 hover:bg-gray-700 hover:text-gray-300'"
          >{{ r }},{{ c }}</button>
        </div>

        <!-- 放置按钮 -->
        <div class="flex items-center gap-3 pt-1">
          <span class="text-xs text-gray-500">已选 {{ cellCount }} 个位置</span>
          <button
            @click="doPlace()"
            :disabled="!isConnected || !selectedName || cellCount === 0"
            class="rounded-lg px-5 py-2 text-sm font-medium text-white
                   disabled:opacity-40 disabled:cursor-not-allowed ml-auto"
            :class="mode === 'plant'
              ? 'bg-green-700 hover:bg-green-600'
              : 'bg-red-700 hover:bg-red-600'"
          >
            放置到选中位置
          </button>
        </div>
      </div>

    </div>
  </div>
</template>
