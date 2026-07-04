<script setup lang="ts">
/**
 * 场地修改页
 * 功能：阳光/金币增减、战斗开关（无冷却/免费种等）、解锁全部、直接胜利
 * 所有开关与输入值持久化；连接游戏时自动应用保存的开关状态
 */
import { watch } from 'vue'
import { useGameState } from '../composables/useGameState'
import { persistRef } from '../composables/usePersist'

const {
  gameStatus, isConnected,
  addSun, setSun, addCoin, addCrystal, setCrystal,
  setNoFail, setNoCost, setNoCooldown, setFreePlace,
  setConveyorFull, setSeedRainFast,
  setCannonNoCooldown, setNoThunderFlash,
  pauseSpawn,
  setFogVision, setPlantColumn, setFreeSeedbank,
  instantWin, unlockAllCards, unlockAllCostumes, unlockAllLevels, completeAllDailyChallenges,
  getStatus
} = useGameState()

// ── 持久化开关状态 ───────────────────────────────────────────────────────────
const noFail      = persistRef('field.noFail',      false)
const noCost      = persistRef('field.noCost',      false)
const noCooldown  = persistRef('field.noCooldown',  false)
const freePlace   = persistRef('field.freePlace',   false)
const conveyorFull = persistRef('field.conveyorFull', false)
const seedRainFast = persistRef('field.seedRainFast', false)
const keepDisposablePlants = persistRef('field.keepDisposablePlants', false)
const cannonNoCooldown = persistRef('field.cannonNoCooldown', false)
const noCraters = persistRef('field.noCraters', false)
const noThunderFlash = persistRef('field.noThunderFlash', false)
const plantInvincible = persistRef('field.plantInvincible', false)
const zombieInvincible = persistRef('field.zombieInvincible', false)
const paused      = persistRef('field.paused',      false)
const timeStopped = persistRef('field.timeStopped', false)
const fogVision   = persistRef('field.fogVision',   false)
const vaseVision  = persistRef('field.vaseVision',  false)
const plantColumn = persistRef('field.plantColumn', false)
const freeSeedbank = persistRef('field.freeSeedbank', false)

// ── 持久化输入值 ─────────────────────────────────────────────────────────────
const sunInput  = persistRef('field.sunInput',  1000)
const coinInput = persistRef('field.coinInput', 1000)
const crystalInput = persistRef('field.crystalInput', 10)

// 0.23.5 C# 首轮迁移已确认无效/暂不适配的功能不再自动下发。
keepDisposablePlants.value = false
noCraters.value = false
plantInvincible.value = false
zombieInvincible.value = false
timeStopped.value = false
vaseVision.value = false

// ── 从服务端 get_status 同步开关 → 本地（server 为准） ──────────────────────
watch(() => gameStatus.no_fail,      v => { noFail.value      = v })
watch(() => gameStatus.no_cost,      v => { noCost.value      = v })
watch(() => gameStatus.no_cooldown,  v => { noCooldown.value  = v })
watch(() => gameStatus.free_place,   v => { freePlace.value   = v })
watch(() => gameStatus.conveyor_full, v => { conveyorFull.value = v })
watch(() => gameStatus.seed_rain_fast, v => { seedRainFast.value = v })
watch(() => gameStatus.cannon_no_cooldown, v => { cannonNoCooldown.value = v })
watch(() => gameStatus.no_thunder_flash, v => { noThunderFlash.value = v })
watch(() => gameStatus.pause_spawn,  v => { paused.value      = v })
watch(() => gameStatus.fog_vision,   v => { fogVision.value   = v })
watch(() => gameStatus.plant_column, v => { plantColumn.value = v })
watch(() => gameStatus.free_seedbank, v => { freeSeedbank.value = v })

// ── 连接时自动应用持久化的开关状态 ─────────────────────────────────────────────
watch(isConnected, (connected) => {
  if (!connected) return
  setTimeout(() => {
    setNoFail(noFail.value)
    setNoCost(noCost.value)
    setNoCooldown(noCooldown.value)
    setFreePlace(freePlace.value)
    setConveyorFull(conveyorFull.value)
    setSeedRainFast(seedRainFast.value)
    setCannonNoCooldown(cannonNoCooldown.value)
    setNoThunderFlash(noThunderFlash.value)
    pauseSpawn(paused.value)
    setFogVision(fogVision.value)
    setPlantColumn(plantColumn.value)
    setFreeSeedbank(freeSeedbank.value)
  }, 300)
})
</script>

<template>
  <div class="flex-1 overflow-y-auto rounded-xl bg-gray-800 p-5 space-y-6">

    <!-- 提示：未连接 -->
    <p v-if="!isConnected" class="text-gray-500 text-sm text-center py-4">
      请先连接游戏（中控台 → 连接游戏）
    </p>

    <!-- ── 阳光控制 ────────────────────────────────────────────────────────── -->
    <section class="space-y-2">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">阳光</h3>
      <div class="flex items-center gap-2">
        <input v-model.number="sunInput" type="number" step="500"
          class="w-28 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm font-mono text-gray-100
                 outline-none focus:border-yellow-500" />
        <button @click="addSun(sunInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-yellow-600 hover:bg-yellow-500 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">增加</button>
        <button @click="addSun(-sunInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-yellow-800 hover:bg-yellow-700 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">减少</button>
        <button @click="setSun(sunInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-yellow-700 hover:bg-yellow-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">设为</button>
      </div>
      <div class="flex gap-1">
        <button v-for="v in [1000, 5000, 9999]" :key="v"
          @click="sunInput = v"
          class="rounded px-2 py-0.5 text-xs bg-gray-700 text-gray-300 hover:bg-gray-600">
          {{ v }}
        </button>
      </div>
    </section>

    <!-- ── 金币控制 ────────────────────────────────────────────────────────── -->
    <section class="space-y-2">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">金币</h3>
      <div class="flex items-center gap-2">
        <input v-model.number="coinInput" type="number" step="500"
          class="w-28 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm font-mono text-gray-100
                 outline-none focus:border-amber-500" />
        <button @click="addCoin(coinInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-amber-700 hover:bg-amber-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">增加</button>
      </div>
      <div class="flex gap-1">
        <button v-for="v in [1000, 5000, 50000]" :key="v"
          @click="coinInput = v"
          class="rounded px-2 py-0.5 text-xs bg-gray-700 text-gray-300 hover:bg-gray-600">
          {{ v }}
        </button>
      </div>
    </section>

    <!-- ── 水晶控制 ────────────────────────────────────────────────────────── -->
    <section class="space-y-2">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">水晶</h3>
      <div class="flex items-center gap-2 flex-wrap">
        <input v-model.number="crystalInput" type="number" step="1" min="0"
          class="w-28 rounded-lg bg-gray-900 border border-gray-700 px-3 py-1.5 text-sm font-mono text-gray-100
                 outline-none focus:border-sky-500" />
        <button @click="addCrystal(crystalInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-sky-700 hover:bg-sky-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">增加</button>
        <button @click="addCrystal(-crystalInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-sky-900 hover:bg-sky-800 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">减少</button>
        <button @click="setCrystal(crystalInput)" :disabled="!isConnected"
          class="rounded-lg px-3 py-1.5 text-xs font-medium bg-sky-800 hover:bg-sky-700 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">设为</button>
      </div>
      <div class="flex gap-1">
        <button v-for="v in [1, 10, 100]" :key="v"
          @click="crystalInput = v"
          class="rounded px-2 py-0.5 text-xs bg-gray-700 text-gray-300 hover:bg-gray-600">
          {{ v }}
        </button>
      </div>
    </section>

    <!-- ── 战斗开关 ────────────────────────────────────────────────────────── -->
    <section class="space-y-3">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">战斗修改</h3>
      <div class="grid grid-cols-2 gap-2">

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">不会失败</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="noFail ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="noFail" @change="setNoFail(noFail)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="noFail ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">免费种植</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="noCost ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="noCost" @change="setNoCost(noCost)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="noCost ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">无冷却</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="noCooldown ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="noCooldown" @change="setNoCooldown(noCooldown)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="noCooldown ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">自由放置</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="freePlace ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="freePlace" @change="setFreePlace(freePlace)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="freePlace ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

           <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
            :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">传送带填满</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="conveyorFull ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="conveyorFull" @change="setConveyorFull(conveyorFull)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="conveyorFull ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

           <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
            :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">种子雨极速</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="seedRainFast ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="seedRainFast" @change="setSeedRainFast(seedRainFast)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="seedRainFast ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

           <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
            title="0.23.5 C# 暂不适配场上植物实时批量修改">
          <span class="text-sm text-gray-400">一次性植物保留 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="keepDisposablePlants ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="keepDisposablePlants" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="keepDisposablePlants ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

           <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
            :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">炮类无冷却</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="cannonNoCooldown ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="cannonNoCooldown" @change="setCannonNoCooldown(cannonNoCooldown)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="cannonNoCooldown ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

           <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
            title="0.23.5 C# 当前无效，暂时搁置">
          <span class="text-sm text-gray-400">无弹坑 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="noCraters ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="noCraters" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="noCraters ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

        <button disabled
          class="col-span-2 rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 text-sm font-medium text-gray-400
                 disabled:opacity-40 disabled:cursor-not-allowed">
          清除场上弹坑（无效）
        </button>

           <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
            title="0.23.5 C# 暂不适配场上植物实时批量修改">
          <span class="text-sm text-gray-400">植物无敌 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="plantInvincible ? 'bg-emerald-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="plantInvincible" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="plantInvincible ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

           <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
            title="0.23.5 C# 暂不适配场上僵尸实时批量修改">
          <span class="text-sm text-gray-400">僵尸无敌 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
            :class="zombieInvincible ? 'bg-rose-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="zombieInvincible" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
               :class="zombieInvincible ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
           </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">暂停刷怪</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="paused ? 'bg-green-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="paused" @change="pauseSpawn(paused)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="paused ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
               title="0.23.5 C# 当前无效，暂时搁置">
          <span class="text-sm text-gray-400">时停 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="timeStopped ? 'bg-indigo-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="timeStopped" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="timeStopped ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <button @click="instantWin()" :disabled="!isConnected"
          class="col-span-2 rounded-lg bg-red-700 hover:bg-red-600 px-3 py-2 text-sm font-medium text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">
          直接胜利
        </button>
      </div>
    </section>

    <!-- ── 特殊功能 ────────────────────────────────────────────────────────── -->
    <section class="space-y-3">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">特殊功能</h3>
      <div class="grid grid-cols-2 gap-2">

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">浓雾透视</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="fogVision ? 'bg-cyan-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="fogVision" @change="setFogVision(fogVision)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="fogVision ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg border border-amber-800/60 bg-gray-950 px-3 py-2 opacity-60 cursor-not-allowed"
               title="0.23.5 C# 实机会显示空白卡片并导致卡顿，暂时搁置">
          <span class="text-sm text-gray-400">罐子透视 <span class="text-[11px] text-amber-300">无效</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="vaseVision ? 'bg-cyan-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="vaseVision" disabled class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="vaseVision ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">排山倒海(竖排种植)</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="plantColumn ? 'bg-orange-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="plantColumn" @change="setPlantColumn(plantColumn)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="plantColumn ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">所有关卡自由选卡 <span class="text-[11px] text-gray-500">进关前启用</span></span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="freeSeedbank ? 'bg-orange-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="freeSeedbank" @change="setFreeSeedbank(freeSeedbank)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="freeSeedbank ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

        <label class="flex items-center justify-between rounded-lg bg-gray-900 px-3 py-2 cursor-pointer"
               :class="{ 'opacity-40 pointer-events-none': !isConnected }">
          <span class="text-sm text-gray-200">屏蔽雷电</span>
          <div class="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200"
               :class="noThunderFlash ? 'bg-cyan-500' : 'bg-gray-600'">
            <input type="checkbox" v-model="noThunderFlash" @change="setNoThunderFlash(noThunderFlash)" class="sr-only" />
            <span class="inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                  :class="noThunderFlash ? 'translate-x-[18px]' : 'translate-x-0.5'"></span>
          </div>
        </label>

      </div>
    </section>

    <!-- ── 解锁 ────────────────────────────────────────────────────────────── -->
    <section class="space-y-2">
      <h3 class="text-xs font-semibold text-gray-400 uppercase tracking-wide">一键解锁</h3>
      <div class="flex gap-2 flex-wrap">
        <button @click="unlockAllCards()" :disabled="!isConnected"
          class="rounded-lg px-4 py-2 text-sm font-medium bg-purple-700 hover:bg-purple-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">解锁全部卡牌</button>
        <button @click="unlockAllCostumes()" :disabled="!isConnected"
          class="rounded-lg px-4 py-2 text-sm font-medium bg-purple-700 hover:bg-purple-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">解锁全部装扮</button>
        <button @click="unlockAllLevels()" :disabled="!isConnected"
          class="rounded-lg px-4 py-2 text-sm font-medium bg-purple-700 hover:bg-purple-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">解锁全部关卡</button>
        <button @click="completeAllDailyChallenges()" :disabled="!isConnected"
          class="rounded-lg px-4 py-2 text-sm font-medium bg-purple-700 hover:bg-purple-600 text-white
                 disabled:opacity-40 disabled:cursor-not-allowed">完成已加载每日挑战</button>
      </div>
      <p class="text-xs text-amber-300">每日挑战当前只处理游戏已加载月份，历史月份不会自动补齐。</p>
    </section>

    <!-- ── 刷新状态 ────────────────────────────────────────────────────────── -->
    <button @click="getStatus()" :disabled="!isConnected"
      class="w-full rounded-lg py-2 text-sm font-medium bg-gray-700 hover:bg-gray-600 text-gray-300
             disabled:opacity-40 disabled:cursor-not-allowed">
      刷新游戏状态
    </button>

    <!-- ── 当前状态概览 ────────────────────────────────────────────────────── -->
    <div v-if="gameStatus.in_battle" class="rounded-lg bg-gray-900 border border-gray-700 px-4 py-3 space-y-1 text-xs font-mono text-gray-400">
      <p>阳光: <span class="text-yellow-300">{{ gameStatus.sun }}</span>　金币: <span class="text-amber-300">{{ gameStatus.coins }}</span>　水晶: <span class="text-sky-300">{{ gameStatus.crystal }}</span></p>
      <p>卡槽数: {{ gameStatus.slots.length }}　战斗中: <span class="text-green-300">是</span></p>
    </div>

  </div>
</template>

