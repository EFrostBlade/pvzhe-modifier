<script setup lang="ts">
/**
 * Mod 管理组件
 * 功能：安装本地 Mod、检查更新、下载更新（含进度条）、展示启动器自更新通知
 */
import { onMounted, onUnmounted, ref } from 'vue'
import { useGameDir } from '../composables/useGameDir'
import { useModUpdate } from '../composables/useModUpdate'
import { useDllPatch } from '../composables/useDllPatch'
import type { UpdaterEvent } from '../types/api'

const { gameDir } = useGameDir()
const {
  isChecking, isDownloading, isBusy,
  downloadPercent, downloadProgress,
  message, messageType,
  hasUpdate, latestVersion, localVersion,
  registerProgressListener,
  checkUpdate, downloadUpdate
} = useModUpdate()
const {
  isBusy: isDllPatchBusy,
  isProbing: isDllPatchProbing,
  isEnsuring: isDllPatchEnsuring,
  isRestoring: isDllPatchRestoring,
  progressPercent: dllPatchPercent,
  progressMessage: dllPatchProgressMessage,
  message: dllPatchMessage,
  messageType: dllPatchMessageType,
  status: dllPatchStatus,
  lastProbe: dllPatchProbe,
  registerProgressListener: registerDllPatchProgressListener,
  probeDllPatch,
  ensureDllPatch,
  restoreDllPatch
} = useDllPatch()

// ─── 启动器自更新状态 ────────────────────────────────────────────────────────
const updaterMessage = ref('')
const updaterType = ref<'info' | 'success' | 'warning' | 'error'>('info')
const showInstallBtn = ref(false)    // 显示"立即重启安装"按钮
const appUpdaterProgress = ref(0)   // 启动器下载进度

// ─── 生命周期：注册进度监听器与更新器事件监听 ────────────────────────────────
let cleanupProgress: (() => void) | null = null
let cleanupDllPatchProgress: (() => void) | null = null
let cleanupUpdater: (() => void) | null = null

onMounted(() => {
  // 注册 Mod 下载进度监听
  cleanupProgress = registerProgressListener()
  cleanupDllPatchProgress = registerDllPatchProgressListener()

  if (gameDir.value) void probeDllPatch(gameDir.value)

  // 注册启动器更新事件监听
  cleanupUpdater = window.api.onUpdaterEvent((event: UpdaterEvent) => {
    switch (event.event) {
      case 'checking':
        updaterMessage.value = '正在检查启动器更新…'
        updaterType.value = 'info'
        break
      case 'available':
        updaterMessage.value = `发现启动器新版本 v${event.version}，正在下载…`
        updaterType.value = 'info'
        break
      case 'notAvailable':
        updaterMessage.value = `启动器已是最新版本 v${event.version}`
        updaterType.value = 'success'
        // 3 秒后清除提示，避免一直占据视觉
        setTimeout(() => { updaterMessage.value = '' }, 3000)
        break
      case 'progress':
        appUpdaterProgress.value = Math.round(event.percent)
        updaterMessage.value = `下载更新中 ${Math.round(event.percent)}%`
        updaterType.value = 'info'
        break
      case 'downloaded':
        appUpdaterProgress.value = 100
        updaterMessage.value = `启动器 v${event.version} 已下载完成，重启后生效`
        updaterType.value = 'success'
        showInstallBtn.value = true
        break
      case 'error':
        updaterMessage.value = `更新检查失败: ${event.message}`
        updaterType.value = 'error'
        break
    }
  })
})

onUnmounted(() => {
  cleanupProgress?.()
  cleanupDllPatchProgress?.()
  cleanupUpdater?.()
})

// ─── 立即安装启动器更新 ──────────────────────────────────────────────────────
async function installAppUpdate() {
  await window.api.installAppUpdate()
}

async function checkDllPatch() {
  await probeDllPatch(gameDir.value)
}

async function repairDllPatch() {
  await ensureDllPatch(gameDir.value)
}

async function restoreDllPatchBackup() {
  if (!window.confirm('恢复最近一次 DLL patch 前的原始逻辑 DLL？WsCheat.pck 不会被删除。')) return
  await restoreDllPatch(gameDir.value)
}
</script>

<template>
  <div class="rounded-xl bg-gray-800 p-4 space-y-4">
    <h2 class="text-sm font-semibold text-gray-300 flex items-center gap-2">
      <!-- 拼图图标 -->
      <svg class="w-4 h-4 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" />
      </svg>
      Mod 管理
    </h2>

    <!-- PC C# DLL patch -->
    <div class="space-y-2 border-t border-gray-700 pt-3">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-medium text-gray-300">DLL 补丁</span>
        <span
          v-if="dllPatchStatus"
          class="rounded px-2 py-0.5 text-[11px] font-mono"
          :class="{
            'bg-emerald-900/60 text-emerald-300': dllPatchStatus === 'ready',
            'bg-amber-900/60 text-amber-300': dllPatchStatus === 'needs_patch' || dllPatchStatus === 'repairable',
            'bg-red-900/60 text-red-300': dllPatchStatus === 'unsupported' || dllPatchStatus === 'missing' || dllPatchStatus === 'error'
          }"
        >
          {{ dllPatchStatus }}
        </span>
      </div>

      <div class="grid grid-cols-3 gap-1.5">
        <button
          @click="checkDllPatch"
          :disabled="isDllPatchBusy || !gameDir"
          class="rounded bg-gray-700 px-2 py-1.5 text-xs text-gray-100 hover:bg-gray-600 disabled:opacity-40"
        >
          <span v-if="isDllPatchProbing">检查中…</span>
          <span v-else>检查</span>
        </button>
        <button
          @click="repairDllPatch"
          :disabled="isDllPatchBusy || !gameDir"
          class="rounded bg-blue-700 px-2 py-1.5 text-xs text-white hover:bg-blue-600 disabled:opacity-40"
        >
          <span v-if="isDllPatchEnsuring">安装中…</span>
          <span v-else>安装/修复</span>
        </button>
        <button
          @click="restoreDllPatchBackup"
          :disabled="isDllPatchBusy || !gameDir || !dllPatchProbe?.canRestore"
          class="rounded bg-amber-800 px-2 py-1.5 text-xs text-white hover:bg-amber-700 disabled:opacity-40"
        >
          <span v-if="isDllPatchRestoring">恢复中…</span>
          <span v-else>恢复</span>
        </button>
      </div>

      <div v-if="isDllPatchEnsuring" class="space-y-1">
        <div class="h-1.5 overflow-hidden rounded-full bg-gray-700">
          <div
            class="h-full rounded-full bg-blue-500 transition-all duration-200"
            :style="{ width: `${dllPatchPercent}%` }"
          />
        </div>
        <p class="truncate text-[11px] text-gray-400">{{ dllPatchProgressMessage }}</p>
      </div>

      <p
        v-if="dllPatchMessage"
        class="select-text whitespace-pre-wrap break-all rounded px-2 py-1.5 text-[11px]"
        :class="{
          'bg-green-900/50 text-green-300': dllPatchMessageType === 'success',
          'bg-red-900/50 text-red-300': dllPatchMessageType === 'error',
          'bg-gray-700 text-gray-300': dllPatchMessageType === 'info'
        }"
      >{{ dllPatchMessage }}</p>
    </div>

    <!-- 版本信息行 -->
    <div v-if="localVersion" class="text-xs text-gray-500 font-mono">
      本地版本：v{{ localVersion }}
      <span v-if="latestVersion && latestVersion !== localVersion">
        → 最新：v{{ latestVersion }}
      </span>
    </div>

    <!-- 操作按钮区 -->
    <div class="grid grid-cols-1 gap-2">
      <!-- 检查 Mod 更新 -->
      <button
        @click="checkUpdate(gameDir)"
        :disabled="isBusy || !gameDir"
        class="rounded-lg py-2 px-3 text-sm font-medium transition-colors
               bg-teal-600 hover:bg-teal-500 active:bg-teal-700 text-white
               disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span v-if="isChecking">检查中…</span>
        <span v-else>检查 Mod 更新</span>
      </button>
    </div>

    <!-- 下载更新按钮（有新版本才显示） -->
    <button
      v-if="hasUpdate"
      @click="downloadUpdate(gameDir)"
      :disabled="isDownloading"
      class="w-full rounded-lg py-2 px-4 text-sm font-medium transition-colors
             bg-orange-600 hover:bg-orange-500 active:bg-orange-700 text-white
             disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span v-if="isDownloading">下载中 {{ downloadPercent }}%</span>
      <span v-else>下载并安装 v{{ latestVersion }}</span>
    </button>

    <!-- Mod 下载进度条 -->
    <div v-if="isDownloading" class="space-y-1">
      <div class="flex justify-between text-xs text-gray-400">
        <span>下载进度</span>
        <span>{{ downloadProgress }}</span>
      </div>
      <div class="h-2 rounded-full bg-gray-700 overflow-hidden">
        <div
          class="h-full rounded-full bg-orange-500 transition-all duration-200"
          :style="{ width: `${downloadPercent}%` }"
        />
      </div>
    </div>

    <!-- Mod 操作结果消息（可选中文字 + 复制按钮） -->
    <div
      v-if="message"
      class="flex items-start gap-2 text-xs rounded-lg px-3 py-2 select-text"
      :class="{
        'bg-green-900/50 text-green-300': messageType === 'success',
        'bg-red-900/50 text-red-300':     messageType === 'error',
        'bg-gray-700 text-gray-300':      messageType === 'info'
      }"
    >
      <span class="flex-1 break-all">{{ message }}</span>
      <button
        @click="navigator.clipboard.writeText(message)"
        class="shrink-0 opacity-60 hover:opacity-100 transition-opacity mt-px"
        title="复制"
      >
        <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
        </svg>
      </button>
    </div>

    <!-- 启动器自更新通知区 -->
    <template v-if="updaterMessage">
      <div class="border-t border-gray-700 pt-3 space-y-2">
        <p
          class="text-xs rounded-lg px-3 py-2"
          :class="{
            'bg-green-900/50 text-green-300':  updaterType === 'success',
            'bg-red-900/50 text-red-300':      updaterType === 'error',
            'bg-blue-900/50 text-blue-300':    updaterType === 'info',
            'bg-yellow-900/50 text-yellow-300': updaterType === 'warning'
          }"
        >
          {{ updaterMessage }}
        </p>

        <!-- 启动器下载进度条 -->
        <div v-if="appUpdaterProgress > 0 && appUpdaterProgress < 100" class="h-1.5 rounded-full bg-gray-700 overflow-hidden">
          <div
            class="h-full rounded-full bg-blue-500 transition-all duration-200"
            :style="{ width: `${appUpdaterProgress}%` }"
          />
        </div>

        <!-- 重启安装按钮 -->
        <button
          v-if="showInstallBtn"
          @click="installAppUpdate"
          class="w-full rounded-lg py-2 px-4 text-sm font-semibold
                 bg-green-600 hover:bg-green-500 active:bg-green-700 text-white transition-colors"
        >
          重启并安装新版本
        </button>
      </div>
    </template>
  </div>
</template>
