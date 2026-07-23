<script setup lang="ts">
/**
 * 发射规则(fireProjectileList)编辑器 (共享组件)
 * 用于 FieldFireComponent 和 BaseFireOverride
 */
import { ref, watch } from 'vue'
import SectionCard from './SectionCard.vue'
import type { FCProjectileItem } from '../composables/useGameState'
import PropertyHint from './PropertyHint.vue'

interface PropDef { key: string; label: string; type: 'float' | 'int' | 'bool' | 'string' }

const FP_PROP_DEFS: PropDef[] = [
  { key: 'checkProjectileId', label: '关联Check',          type: 'int'   },
  { key: 'firePosId',         label: '发射点ID',           type: 'int'   },
  { key: 'speed',          label: '速度(px/s)',          type: 'float' },
  { key: 'dir',            label: '方向角度(°)',          type: 'float' },
  { key: 'offsetLine',     label: '行偏移',              type: 'int'   },
  { key: 'fireNumSkip',    label: '跳过连射次(-1=不跳)', type: 'int'   },
  { key: 'fireEventNeed',   label: '需要动画事件',        type: 'string' },
  { key: 'projectileFlip', label: '贴图X翻转',           type: 'bool'  },
]

const props = withDefaults(defineProps<{
  fireProjectileList?: FCProjectileItem[]
  disabled?: boolean
  applyLabel?: string
}>(), { disabled: false, applyLabel: '应用发射规则' })

const emit = defineEmits<{
  apply: [params: { fp_id: number; props: Record<string, unknown> }]
}>()

const selectedFpId = ref(-1)  // -1 = 应用到全部
const fpValues = ref<Record<string, string>>({})

function syncFP(fpId: number) {
  const fp = (props.fireProjectileList ?? []).find(f => f.fp_id === fpId)
  if (!fp) { fpValues.value = {}; return }
  const v: Record<string, string> = {}
  for (const d of FP_PROP_DEFS) {
    const val = fp[d.key as keyof FCProjectileItem]
    v[d.key] = val !== undefined ? String(val) : ''
  }
  fpValues.value = v
}

watch(selectedFpId, syncFP, { immediate: false })

watch(() => props.fireProjectileList, list => {
  if (selectedFpId.value >= 0) syncFP(selectedFpId.value)
  // 若当前选中的fp已不存在，重置
  if (selectedFpId.value >= 0 && !(list ?? []).some(f => f.fp_id === selectedFpId.value)) {
    selectedFpId.value = -1
  }
}, { deep: true })

function doApply() {
  const out: Record<string, unknown> = {}
  for (const d of FP_PROP_DEFS) {
    const raw = fpValues.value[d.key]
    if (raw === '' || raw === undefined) continue
    if (d.type === 'bool')      out[d.key] = raw === 'true'
    else if (d.type === 'string') out[d.key] = raw
    else if (d.type === 'int')  { const n = parseInt(raw);  if (!isNaN(n)) out[d.key] = n }
    else                        { const n = parseFloat(raw); if (!isNaN(n)) out[d.key] = n }
  }
  if (Object.keys(out).length) emit('apply', { fp_id: selectedFpId.value, props: out })
}
</script>

<template>
  <SectionCard badge="发射规则" title="fireProjectileList" color="purple">
    <div class="flex flex-col gap-3">
      <!-- fp_id 选择 -->
      <div class="flex items-center gap-2 flex-wrap">
        <span class="text-xs text-gray-400">规则条目：</span>
        <button
          @click="selectedFpId = -1; fpValues = {}"
          class="px-3 py-1 text-xs rounded transition-colors"
          :class="selectedFpId === -1 ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
        >全部</button>
        <button
          v-for="fp in (fireProjectileList ?? [])"
          :key="fp.fp_id"
          @click="selectedFpId = fp.fp_id"
          class="px-3 py-1 text-xs rounded font-mono transition-colors"
          :class="selectedFpId === fp.fp_id ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-400 hover:bg-gray-600'"
        >#{{ fp.fp_id }}</button>
        <span v-if="!(fireProjectileList ?? []).length" class="text-xs text-gray-500">无条目</span>
      </div>

      <!-- 当前选中 fp 状态速览 -->
      <div
        v-if="selectedFpId >= 0 && (fireProjectileList ?? []).find(f => f.fp_id === selectedFpId)"
        class="text-xs font-mono text-gray-400 bg-gray-700/40 rounded px-3 py-1.5"
      >
        <template v-for="fp in [(fireProjectileList ?? []).find(f => f.fp_id === selectedFpId)!]" :key="fp.fp_id">
          Check: {{ fp.checkProjectileId }} · 发射点: {{ fp.firePosId }} · 速度: {{ fp.speed }} · 方向: {{ fp.dir }}° · 行偏移: {{ fp.offsetLine }} · 跳过: {{ fp.fireNumSkip }} · 事件: {{ fp.fireEventNeed || '任意' }} · 翻转: {{ fp.projectileFlip }}
        </template>
      </div>

      <!-- 输入表格 -->
      <div class="grid grid-cols-2 gap-x-6 gap-y-2">
        <div v-for="d in FP_PROP_DEFS" :key="d.key" class="flex items-center gap-2 min-w-0">
          <PropertyHint :prop-key="d.key" :label="d.label" label-class="text-xs text-gray-400 shrink-0 w-32" />
          <select
            v-if="d.type === 'bool'"
            v-model="fpValues[d.key]"
            class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs outline-none"
          >
            <option value="">—</option>
            <option value="true">true</option>
            <option value="false">false</option>
          </select>
          <input
            v-else
            v-model="fpValues[d.key]"
            :type="d.type === 'string' ? 'text' : 'number'"
            step="1"
            class="flex-1 min-w-0 px-2 py-0.5 bg-gray-600 rounded text-xs text-right font-mono outline-none focus:ring-1 focus:ring-purple-500"
          />
        </div>
      </div>

      <button @click="doApply" :disabled="disabled" class="self-start px-4 py-1.5 text-sm bg-purple-600 hover:bg-purple-500 rounded-lg disabled:opacity-40">
        {{ applyLabel }}
      </button>
    </div>
  </SectionCard>
</template>
