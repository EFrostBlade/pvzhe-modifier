<script setup lang="ts">
/**
 * 检测规则(checks)属性编辑器 (共享组件)
 * 用于 FieldFireComponent 和 BaseFireOverride
 * 对应 API: set_check_props / set_base_check_props
 */
import { ref, watch } from 'vue'
import SectionCard from './SectionCard.vue'
import type { FCCheckItem, FCProjectileRef } from '../composables/useGameState'
import { propertyTitle } from '../utils/propertyTooltips'

const props = withDefaults(defineProps<{
  checks?: FCCheckItem[]
  disabled?: boolean
}>(), { disabled: false })

const emit = defineEmits<{
  apply: [params: { check_id: number; props: Record<string, unknown> }]
}>()

const selectedCheckId = ref(-1)  // -1 = 全部
const checkValues     = ref<{ useParentCollision: string; collisionFlags: string }>({
  useParentCollision: '',
  collisionFlags: '',
})

function syncCheck(checkId: number) {
  const c = (props.checks ?? []).find(c => c.check_id === checkId)
  if (!c) { checkValues.value = { useParentCollision: '', collisionFlags: '' }; return }
  checkValues.value = {
    useParentCollision: String(c.useParentCollision),
    collisionFlags:     String(c.collisionFlags),
  }
}

watch(selectedCheckId, syncCheck)

watch(() => props.checks, list => {
  if (selectedCheckId.value >= 0) syncCheck(selectedCheckId.value)
  if (selectedCheckId.value >= 0 && !(list ?? []).some(c => c.check_id === selectedCheckId.value)) {
    selectedCheckId.value = -1
  }
}, { deep: true })

function bulletLabel(p: FCProjectileRef | undefined): string {
  if (!p) return '—'
  if (p.type === 'single') return p.bullet ?? '—'
  if (p.type === 'weight') return `随机池(${p.bullets?.length ?? 0}种)`
  return '随机'
}

function doApply() {
  const out: Record<string, unknown> = {}
  if (checkValues.value.useParentCollision !== '') out.useParentCollision = checkValues.value.useParentCollision === 'true'
  if (checkValues.value.collisionFlags !== '') {
    const n = parseInt(checkValues.value.collisionFlags)
    if (!isNaN(n)) out.collisionFlags = n
  }
  if (Object.keys(out).length) emit('apply', { check_id: selectedCheckId.value, props: out })
}
</script>

<template>
  <SectionCard badge="检测规则" title="checks 属性" color="teal">
    <div class="flex flex-col gap-3">
      <!-- check_id 选择 -->
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-xs text-gray-400">规则条目：</span>
        <button
          @click="selectedCheckId = -1"
          class="px-3 py-1 text-xs rounded transition-colors"
          :class="selectedCheckId === -1 ? 'bg-teal-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
        >全部</button>
        <button
          v-for="c in (checks ?? [])"
          :key="c.check_id"
          @click="selectedCheckId = c.check_id"
          class="px-3 py-1 text-xs rounded font-mono transition-colors"
          :class="selectedCheckId === c.check_id ? 'bg-teal-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
        >#{{ c.check_id }}</button>
        <span v-if="!(checks ?? []).length" class="text-xs text-gray-500">无条目</span>
      </div>

      <!-- 当前选中 check 状态速览 -->
      <div
        v-if="selectedCheckId >= 0 && (checks ?? []).find(c => c.check_id === selectedCheckId)"
        class="text-xs font-mono text-gray-400 bg-gray-700/40 rounded px-3 py-1.5"
      >
        <template v-for="c in [(checks ?? []).find(cc => cc.check_id === selectedCheckId)!]" :key="c.check_id">
          子弹: {{ bulletLabel(c.projectile) }} · 继承碰撞: {{ c.useParentCollision }} · 碰撞标志: {{ c.collisionFlags }}
        </template>
      </div>

      <!-- 编辑表单 -->
      <div class="grid grid-cols-2 gap-x-6 gap-y-2">
        <div class="flex items-center gap-2">
          <span class="text-xs text-gray-400 shrink-0 w-32" :title="propertyTitle('useParentCollision', '继承父碰撞')">继承父碰撞</span>
          <select v-model="checkValues.useParentCollision" class="flex-1 px-2 py-0.5 bg-gray-600 rounded text-xs outline-none">
            <option value="">—</option>
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-xs text-gray-400 shrink-0 w-32" :title="propertyTitle('collisionFlags', '碰撞标志(flags)')">碰撞标志(flags)</span>
          <input
            v-model="checkValues.collisionFlags"
            type="number" step="1"
            class="flex-1 px-2 py-0.5 bg-gray-600 rounded text-xs text-right font-mono outline-none focus:ring-1 focus:ring-teal-500"
          />
        </div>
      </div>

      <button @click="doApply" :disabled="disabled" class="self-start px-4 py-1.5 text-sm bg-teal-600 hover:bg-teal-500 rounded-lg disabled:opacity-40">
        应用检测规则
      </button>
    </div>
  </SectionCard>
</template>
