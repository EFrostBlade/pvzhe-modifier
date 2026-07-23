<script setup lang="ts">
import type { Component } from 'vue'
import {
  Activity,
  Coins,
  Flame,
  Layers3,
  LockKeyhole,
  ScanSearch,
  Settings2,
  SlidersHorizontal,
  Swords,
  Terminal
} from 'lucide-vue-next'
import type { WorkspaceRouteDefinition, WorkspaceRouteId } from './useOverlayNavigation'

defineProps<{
  routes: WorkspaceRouteDefinition[]
}>()

const emit = defineEmits<{
  open: [id: WorkspaceRouteId]
}>()

const icons: Record<string, Component> = {
  resources: Coins,
  battle: Swords,
  cards: Layers3,
  unlock: LockKeyhole,
  attributes: SlidersHorizontal,
  fire: Flame,
  field: ScanSearch,
  console: Terminal,
  diagnostics: Activity,
  settings: Settings2
}
</script>

<template>
  <div class="workspace-home-grid">
    <button
      v-for="route in routes"
      :key="route.id"
      type="button"
      class="workspace-home-item"
      :class="`tone-${route.tone}`"
      @click="emit('open', route.id)"
    >
      <span class="workspace-home-icon">
        <component :is="icons[route.icon]" :size="22" :stroke-width="1.8" />
      </span>
      <span class="min-w-0 truncate text-sm font-semibold">{{ route.title }}</span>
    </button>
  </div>
</template>

<style scoped>
.workspace-home-grid {
  @apply grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 lg:grid-cols-5;
}

.workspace-home-item {
  @apply flex min-h-20 items-center gap-3 rounded-lg border border-slate-800 bg-slate-900 px-3 text-left text-slate-100 active:bg-slate-800;
}

.workspace-home-icon {
  @apply flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-slate-800;
}

.tone-blue .workspace-home-icon { @apply bg-blue-950 text-blue-300; }
.tone-green .workspace-home-icon { @apply bg-emerald-950 text-emerald-300; }
.tone-amber .workspace-home-icon { @apply bg-amber-950 text-amber-300; }
.tone-red .workspace-home-icon { @apply bg-red-950 text-red-300; }
.tone-cyan .workspace-home-icon { @apply bg-cyan-950 text-cyan-300; }
.tone-slate .workspace-home-icon { @apply bg-slate-800 text-slate-300; }
</style>
