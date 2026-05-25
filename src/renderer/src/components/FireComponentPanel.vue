<script setup lang="ts">
import { watch, onMounted } from 'vue'
import { persistRef } from '../composables/usePersist'
import { useGameState } from '../composables/useGameState'
import ConfigFireComponent from './ConfigFireComponent.vue'
import FieldFireComponent  from './FieldFireComponent.vue'
import BaseFireOverride    from './BaseFireOverride.vue'

type SubTab = 'config' | 'field' | 'base'

const SUB_TABS: { id: SubTab; label: string }[] = [
  { id: 'config', label: '默认配置' },
  { id: 'field',  label: '场上修改' },
  { id: 'base',   label: '基础覆盖' },
]

const activeTab = persistRef<SubTab>('fcPanel.subTab', 'field')

const { isConnected, configFireComponents, configProjectiles,
        queryConfigFireComponents, queryConfigProjectiles } = useGameState()

function autoFetchIfEmpty() {
  if (!isConnected.value) return
  if (configFireComponents.value.length === 0) queryConfigFireComponents()
  if (configProjectiles.value.length === 0)    queryConfigProjectiles()
}

watch(activeTab, () => autoFetchIfEmpty())
watch(isConnected, val => { if (val) autoFetchIfEmpty() })
onMounted(() => autoFetchIfEmpty())
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden">
    <!-- 子标签栏 -->
    <div class="flex gap-1 px-3 pt-2 pb-0 shrink-0 border-b border-gray-700">
      <button
        v-for="t in SUB_TABS"
        :key="t.id"
        @click="activeTab = t.id"
        class="px-4 py-1.5 text-sm rounded-t transition-colors"
        :class="activeTab === t.id
          ? 'bg-gray-700 text-white'
          : 'text-gray-500 hover:text-gray-300 hover:bg-gray-700/50'"
      >{{ t.label }}</button>
    </div>

    <!-- 内容 -->
    <ConfigFireComponent v-show="activeTab === 'config'" class="flex-1 min-h-0" />
    <FieldFireComponent  v-show="activeTab === 'field'"  class="flex-1 min-h-0" />
    <BaseFireOverride    v-show="activeTab === 'base'"   class="flex-1 min-h-0" />
  </div>
</template>
