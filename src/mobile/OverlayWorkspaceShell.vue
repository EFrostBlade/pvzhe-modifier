<script setup lang="ts">
import { ArrowLeft, Home, Minimize2, RefreshCw, X } from 'lucide-vue-next'
import type { WorkspaceRouteId } from './useOverlayNavigation'

defineProps<{
  routeId: WorkspaceRouteId
  breadcrumbs: Array<{ id: WorkspaceRouteId; title: string }>
  dirtyCount: number
  connected: boolean
  connecting: boolean
  probing: boolean
  connectionLabel: string
  sun: number
  coins: number
  feedback: string
  feedbackTone: 'normal' | 'ok' | 'error'
}>()

const emit = defineEmits<{
  back: []
  home: []
  compact: []
  reconnect: []
}>()
</script>

<template>
  <main class="flex h-screen flex-col overflow-hidden bg-slate-950 text-slate-100">
    <header class="flex min-h-11 items-center gap-2 border-b border-slate-800 bg-slate-900 px-3">
      <button
        type="button"
        class="flex min-w-0 items-center gap-2 text-left"
        :title="connecting ? '取消连接' : '刷新连接状态'"
        @click="emit('reconnect')"
      >
        <span
          class="h-2.5 w-2.5 shrink-0 rounded-full"
          :class="connected ? 'bg-emerald-400' : probing ? 'bg-amber-400' : 'bg-red-500'"
        />
        <span class="truncate text-xs font-medium">{{ connectionLabel }}</span>
        <X v-if="connecting" :size="14" class="shrink-0 text-slate-400" />
        <RefreshCw v-else :size="14" class="shrink-0 text-slate-500" />
      </button>
      <div class="ml-auto flex shrink-0 gap-3 text-xs">
        <span class="text-yellow-200">☀ {{ sun }}</span>
        <span class="text-amber-200">● {{ coins }}</span>
      </div>
    </header>

    <nav class="flex min-h-11 items-center gap-1 border-b border-slate-800 bg-slate-900 px-2">
      <button
        v-if="routeId !== 'home'"
        type="button"
        class="workspace-icon-button"
        title="返回"
        @click="emit('back')"
      ><ArrowLeft :size="19" /></button>
      <button
        type="button"
        class="workspace-icon-button"
        title="工作台首页"
        @click="emit('home')"
      ><Home :size="18" /></button>
      <div class="flex min-w-0 flex-1 items-center text-xs text-slate-500">
        <template v-for="(crumb, index) in breadcrumbs" :key="crumb.id">
          <span v-if="index" class="mx-1 text-slate-700">/</span>
          <span class="truncate" :class="index === breadcrumbs.length - 1 ? 'font-medium text-slate-200' : ''">{{ crumb.title }}</span>
        </template>
      </div>
      <span v-if="dirtyCount > 0" class="shrink-0 rounded bg-amber-950 px-2 py-1 text-[10px] text-amber-200">
        {{ dirtyCount }} 项未提交
      </span>
      <button
        type="button"
        class="workspace-icon-button"
        title="返回紧凑模式"
        @click="emit('compact')"
      ><Minimize2 :size="18" /></button>
    </nav>

    <section class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <slot />
    </section>

    <footer
      class="min-h-8 truncate border-t border-slate-800 px-3 py-2 text-[11px]"
      :class="feedbackTone === 'ok' ? 'bg-emerald-950 text-emerald-200' : feedbackTone === 'error' ? 'bg-red-950 text-red-200' : 'bg-slate-900 text-slate-400'"
    >{{ feedback }}</footer>
  </main>
</template>

<style scoped>
.workspace-icon-button {
  @apply flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-400 active:bg-slate-800 active:text-white;
}
</style>
