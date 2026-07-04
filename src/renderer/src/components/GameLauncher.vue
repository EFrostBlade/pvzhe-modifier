<script setup lang="ts">
/**
 * 游戏启动组件
 * 功能：
 *   1. 启动前自动检查并修复 bootstrap / 安装 Mod
 *   2. 启动后 3s 延迟自动连接 WebSocket
 *   3. 多种渲染驱动启动方式 + 打开存档目录
 */
import { onMounted, onUnmounted, ref } from 'vue'
import { useGameDir } from '../composables/useGameDir'
import { useBootstrapPatch } from '../composables/useBootstrapPatch'
import { useWebSocket } from '../composables/useWebSocket'

const { exePath, gameDir } = useGameDir()
const {
  ensureBootstrap,
  isEnsuring,
  progressPercent,
  progressMessage,
  message: bootstrapMessage,
  registerProgressListener
} = useBootstrapPatch()
const { connect } = useWebSocket()

const msg = ref('')
const msgType = ref<'success' | 'error' | 'info'>('info')
const isLaunching = ref(false)
let cleanupBootstrapProgress: (() => void) | null = null

onMounted(() => {
  cleanupBootstrapProgress = registerProgressListener()
})

onUnmounted(() => {
  cleanupBootstrapProgress?.()
})

// ─── 渲染驱动选项 ─────────────────────────────────────────────────────────────
const DRIVERS = [
  { label: '直接启动',     driver: '',             color: 'bg-blue-600 hover:bg-blue-500 active:bg-blue-700', full: true },
  { label: 'OpenGL',       driver: 'opengl3',       color: 'bg-teal-700 hover:bg-teal-600 active:bg-teal-800', full: false },
  { label: 'OpenGL-Angle', driver: 'opengl3_angle', color: 'bg-teal-700 hover:bg-teal-600 active:bg-teal-800', full: false },
  { label: 'Vulkan',       driver: 'vulkan',         color: 'bg-violet-700 hover:bg-violet-600 active:bg-violet-800', full: false },
  { label: 'DX12',         driver: 'd3d12',          color: 'bg-violet-700 hover:bg-violet-600 active:bg-violet-800', full: false },
]

function showMsg(text: string, type: 'success' | 'error' | 'info', autoHide = false) {
  msg.value = text
  msgType.value = type
  if (autoHide) setTimeout(() => { msg.value = '' }, 3000)
}

async function launch(driver: string) {
  if (!exePath.value) {
    showMsg('请先选择游戏 EXE 文件', 'error')
    return
  }
  isLaunching.value = true
  msg.value = ''

  // ── 第一步：自动安装/修复 bootstrap 与 Mod ──────────────────────────────────
  showMsg('正在检查启动补丁和 Mod…', 'info')
  const bootstrap = await ensureBootstrap(gameDir.value)
  if (!bootstrap?.success) {
    showMsg(bootstrap?.message || bootstrapMessage.value || '启动补丁安装失败', 'error')
    isLaunching.value = false
    return
  }
  showMsg('正在启动游戏…', 'info')

  // ── 第二步：启动游戏 ────────────────────────────────────────────────────────
  const result = await window.api.launchGame(exePath.value, driver)
  if (!result.success) {
    showMsg(result.message, 'error')
    isLaunching.value = false
    return
  }

  // ── 第三步：3 秒后自动连接 WebSocket ────────────────────────────────────────
  showMsg('游戏已启动，3 秒后自动连接中控台…', 'info')
  setTimeout(() => {
    connect()
    showMsg('', 'info')
  }, 3000)

  isLaunching.value = false
}

async function openSaveDir() {
  const result = await window.api.openSaveDir()
  if (!result.success) showMsg(result.message, 'error')
}
</script>

<template>
  <div class="rounded-xl bg-gray-800 p-4 space-y-3">
    <h2 class="text-sm font-semibold text-gray-300 flex items-center gap-2">
      <svg class="w-4 h-4 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>
      启动游戏
    </h2>

    <div class="space-y-1.5">
      <!-- 直接启动（占满行宽） -->
      <button
        @click="launch('')"
        :disabled="!exePath || isLaunching || isEnsuring"
        class="w-full rounded-lg py-2 px-4 text-sm font-semibold text-white transition-colors
               bg-blue-600 hover:bg-blue-500 active:bg-blue-700
               disabled:opacity-40 disabled:cursor-not-allowed"
      >
        <span v-if="isEnsuring">正在准备启动补丁 {{ progressPercent }}%…</span>
        <span v-else-if="isLaunching">启动中…</span>
        <span v-else>直接启动</span>
      </button>

      <!-- 2×2 网格：OpenGL / Angle / Vulkan / DX12 -->
      <div class="grid grid-cols-2 gap-1.5">
        <button
          v-for="drv in DRIVERS.slice(1)"
          :key="drv.driver"
          @click="launch(drv.driver)"
          :disabled="!exePath || isLaunching || isEnsuring"
          :class="['rounded-lg py-1.5 px-3 text-xs font-medium text-white transition-colors', drv.color,
                   'disabled:opacity-40 disabled:cursor-not-allowed']"
        >
          {{ drv.label }}
        </button>
      </div>

      <!-- 打开存档目录 -->
      <button
        @click="openSaveDir"
        class="w-full rounded-lg py-2 px-4 text-sm font-medium text-white transition-colors
               bg-amber-700 hover:bg-amber-600 active:bg-amber-800"
      >
        打开存档目录
      </button>
    </div>

    <!-- 启动补丁进度条 -->
    <div v-if="isEnsuring" class="space-y-1">
      <div class="h-1.5 rounded-full bg-gray-700 overflow-hidden">
        <div
          class="h-full rounded-full bg-orange-500 transition-all duration-200"
          :style="{ width: `${progressPercent}%` }"
        />
      </div>
      <p v-if="progressMessage" class="text-[11px] text-gray-400 truncate">{{ progressMessage }}</p>
    </div>

    <!-- 反馈消息 -->
    <p
      v-if="msg"
      class="text-xs rounded-lg px-3 py-2 whitespace-pre-wrap"
      :class="{
        'bg-green-900/50 text-green-300': msgType === 'success',
        'bg-red-900/50 text-red-300':     msgType === 'error',
        'bg-gray-700/80 text-gray-300':   msgType === 'info'
      }"
    >{{ msg }}</p>
  </div>
</template>
