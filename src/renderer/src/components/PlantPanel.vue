<script setup lang="ts">
import { persistRef } from '../composables/usePersist'
import FieldPlants from './FieldPlants.vue'
import ConfigPlants from './ConfigPlants.vue'

const subTab = persistRef<'field' | 'config'>('plantPanel.subTab', 'field')
</script>

<template>
  <div class="flex flex-col h-full overflow-hidden rounded-xl bg-gray-800">
    <!-- 子标签栏 -->
    <div class="flex items-center gap-1 px-3 pt-2 pb-0 shrink-0 border-b border-gray-700">
      <button
        @click="subTab = 'field'"
        class="px-4 py-1.5 text-sm font-medium rounded-t transition-colors -mb-px border border-transparent"
        :class="subTab === 'field'
          ? 'bg-gray-800 text-white border-gray-700 border-b-gray-800'
          : 'text-gray-500 hover:text-gray-300'"
      >场地监控 <span class="text-[11px] text-amber-300">修改无效</span></button>
      <button
        @click="subTab = 'config'"
        class="px-4 py-1.5 text-sm font-medium rounded-t transition-colors -mb-px border border-transparent"
        :class="subTab === 'config'
          ? 'bg-gray-800 text-white border-gray-700 border-b-gray-800'
          : 'text-gray-500 hover:text-gray-300'"
      >基础属性</button>
    </div>
    <!-- 内容区 -->
    <FieldPlants  v-show="subTab === 'field'"  class="flex-1 min-h-0" />
    <ConfigPlants v-show="subTab === 'config'" class="flex-1 min-h-0" />
  </div>
</template>
