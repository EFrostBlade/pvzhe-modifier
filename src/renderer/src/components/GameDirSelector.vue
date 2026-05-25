<script setup lang="ts">
/**
 * 游戏 EXE 选择组件
 * 功能：展示当前 EXE 路径及游戏目录、触发原生文件对话框选择、清除选择
 */
import { useGameDir } from '../composables/useGameDir'

const { exePath, gameDir, gameExeName, isSelecting, selectDir, clearDir } = useGameDir()
</script>

<template>
  <div class="rounded-xl bg-gray-800 p-4 space-y-3">
    <h2 class="text-sm font-semibold text-gray-300 flex items-center gap-2">
      <!-- 游戏手柄图标 -->
      <svg class="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
          d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" />
      </svg>
      游戏路径
    </h2>

    <!-- EXE 文件名展示 -->
    <div class="flex items-center gap-2">
      <div
        class="flex-1 rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm font-mono truncate"
        :class="exePath ? 'text-gray-100' : 'text-gray-500'"
        :title="exePath || '尚未选择'"
      >
        {{ gameExeName || '尚未选择游戏 EXE' }}
      </div>

      <!-- 清除按钮（仅在有路径时显示） -->
      <button
        v-if="exePath"
        @click="clearDir"
        class="rounded-lg p-2 text-gray-500 hover:text-red-400 hover:bg-gray-700 transition-colors"
        title="清除路径"
      >
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>

    <!-- 游戏目录（次要信息） -->
    <div v-if="gameDir" class="text-xs text-gray-500 font-mono truncate px-1" :title="gameDir">
      {{ gameDir }}
    </div>

    <!-- 选择 EXE 按钮 -->
    <button
      @click="selectDir"
      :disabled="isSelecting"
      class="w-full rounded-lg py-2 px-4 text-sm font-medium transition-colors
             bg-blue-600 hover:bg-blue-500 active:bg-blue-700 text-white
             disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span v-if="isSelecting">打开中…</span>
      <span v-else>{{ exePath ? '更换游戏 EXE' : '选择游戏 EXE' }}</span>
    </button>
  </div>
</template>
