<script setup lang="ts">
import { persistRef } from '../composables/usePersist'
import PlantPanel from './PlantPanel.vue'
import ZombiePanel from './ZombiePanel.vue'
import ProjectilePanel from './ProjectilePanel.vue'

const entityTab = persistRef<'plant' | 'zombie' | 'projectile'>('attributeEditor.entityTab', 'plant')
</script>

<template>
  <div class="flex h-full flex-col overflow-hidden rounded-xl bg-gray-800">
    <div class="flex shrink-0 items-center gap-1 border-b border-gray-700 px-3 pt-2">
      <button
        @click="entityTab = 'plant'"
        class="-mb-px rounded-t border border-transparent px-4 py-1.5 text-sm font-medium transition-colors"
        :class="entityTab === 'plant'
          ? 'border-gray-700 border-b-gray-800 bg-gray-800 text-white'
          : 'text-gray-500 hover:text-gray-300'"
      >植物</button>
      <button
        @click="entityTab = 'zombie'"
        class="-mb-px rounded-t border border-transparent px-4 py-1.5 text-sm font-medium transition-colors"
        :class="entityTab === 'zombie'
          ? 'border-gray-700 border-b-gray-800 bg-gray-800 text-white'
          : 'text-gray-500 hover:text-gray-300'"
      >僵尸</button>
      <button
        @click="entityTab = 'projectile'"
        class="-mb-px rounded-t border border-transparent px-4 py-1.5 text-sm font-medium transition-colors"
        :class="entityTab === 'projectile'
          ? 'border-gray-700 border-b-gray-800 bg-gray-800 text-white'
          : 'text-gray-500 hover:text-gray-300'"
      >射弹</button>
    </div>

    <PlantPanel      v-show="entityTab === 'plant'"      class="min-h-0 flex-1" />
    <ZombiePanel     v-show="entityTab === 'zombie'"     class="min-h-0 flex-1" />
    <ProjectilePanel v-show="entityTab === 'projectile'" class="min-h-0 flex-1" />
  </div>
</template>