<script setup lang="ts">
import { computed, onMounted, ref, watch, type Component } from 'vue'
import { useGameState } from '@/composables/useGameState'
import ConfigFireComponent from '@/components/ConfigFireComponent.vue'
import FieldFireComponent from '@/components/FieldFireComponent.vue'
import BaseFireOverride from '@/components/BaseFireOverride.vue'

type FireTab = 'config' | 'field' | 'base'

const emit = defineEmits<{
  'dirty-change': [dirty: boolean]
}>()

const activeTab = ref<FireTab>('field')
const activeComponent = computed<Component>(() => ({
  config: ConfigFireComponent,
  field: FieldFireComponent,
  base: BaseFireOverride
})[activeTab.value])
const {
  isConnected,
  configFireComponents,
  configProjectiles,
  queryConfigFireComponents,
  queryConfigProjectiles
} = useGameState()

function ensureCatalogs() {
  if (!isConnected.value) return
  if (activeTab.value !== 'field' && configFireComponents.value.length === 0) queryConfigFireComponents()
  if (activeTab.value !== 'config' && configProjectiles.value.length === 0) queryConfigProjectiles()
}

watch(activeTab, ensureCatalogs)
watch(isConnected, connected => { if (connected) ensureCatalogs() })
onMounted(ensureCatalogs)
</script>

<template>
  <div class="fire-workspace">
    <nav>
      <button :class="activeTab === 'config' ? 'active' : ''" @click="activeTab = 'config'">默认配置</button>
      <button :class="activeTab === 'field' ? 'active' : ''" @click="activeTab = 'field'">当前场上</button>
      <button :class="activeTab === 'base' ? 'active' : ''" @click="activeTab = 'base'">基础覆盖</button>
    </nav>
    <div class="fire-content">
      <KeepAlive>
        <component :is="activeComponent" class="h-full min-h-0" @dirty-change="emit('dirty-change', $event)" />
      </KeepAlive>
    </div>
  </div>
</template>

<style scoped>
.fire-workspace { @apply flex h-full min-h-[32rem] flex-col overflow-hidden border-y border-slate-800; }
.fire-workspace > nav { @apply grid shrink-0 grid-cols-3 gap-1 border-b border-slate-800 bg-slate-900 p-2; }
.fire-workspace > nav button { @apply min-h-10 rounded-md text-xs text-slate-400; }
.fire-workspace > nav button.active { @apply bg-amber-700 text-white; }
.fire-content { @apply min-h-0 flex-1 overflow-hidden bg-slate-950; }

@media (max-width: 600px) {
  .fire-content { @apply overflow-auto; }
  .fire-content > * { min-width: 0; min-height: 520px; }
}
</style>
