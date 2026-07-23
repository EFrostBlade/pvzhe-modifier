<script setup lang="ts">
/**
 * 射速编辑器 (共享组件)
 * 用于 FieldFireComponent 和 BaseFireOverride
 */
import { ref, watch } from 'vue'
import SectionCard from './SectionCard.vue'
import PropertyHint from './PropertyHint.vue'

const props = withDefaults(defineProps<{
  fireInterval?: number
  fireIntervalBase?: number
  disabled?: boolean
  applyLabel?: string
  resetLabel?: string
}>(), { disabled: false, applyLabel: '应用', resetLabel: '重置为基准值' })

const emit = defineEmits<{
  apply: [params: { interval?: number; scale?: number }]
  reset: []
}>()

const mode       = ref<'interval' | 'scale'>('interval')
const intervalVal = ref(props.fireInterval != null ? props.fireInterval.toFixed(3) : '')
const scaleVal    = ref('1')

watch(() => props.fireInterval, v => {
  if (v != null) intervalVal.value = v.toFixed(3)
})

function doApply() {
  if (mode.value === 'interval') {
    const v = Number(intervalVal.value)
    if (!isNaN(v) && v > 0) emit('apply', { interval: v })
  } else {
    const v = Number(scaleVal.value)
    if (!isNaN(v) && v > 0) emit('apply', { scale: v })
  }
}
</script>

<template>
  <SectionCard badge="射速" title="修改射击间隔" color="orange">
    <template v-if="fireInterval != null || fireIntervalBase != null" #header-extra>
      <span class="text-xs text-gray-400 font-mono">
        <template v-if="fireInterval != null">当前: {{ fireInterval.toFixed(3) }}s</template>
        <template v-if="fireInterval != null && fireIntervalBase != null"> · </template>
        <template v-if="fireIntervalBase != null">基准: {{ fireIntervalBase.toFixed(3) }}s</template>
      </span>
    </template>

    <div class="flex flex-col gap-3">
      <div class="flex items-center gap-3">
        <label class="flex items-center gap-1.5 text-xs cursor-pointer">
          <input type="radio" v-model="mode" value="interval" class="accent-orange-500" />
          直接设置间隔(s)
        </label>
        <PropertyHint prop-key="interval" label="说明" label-class="text-xs text-gray-400 shrink-0" side="right" />
        <input
          v-if="mode === 'interval'"
          v-model="intervalVal" type="number" step="0.05" min="0.01"
          class="w-24 px-2 py-1 bg-gray-600 rounded text-sm font-mono text-right outline-none focus:ring-1 focus:ring-orange-500"
        />
      </div>
      <div class="flex items-center gap-3">
        <label class="flex items-center gap-1.5 text-xs cursor-pointer">
          <input type="radio" v-model="mode" value="scale" class="accent-orange-500" />
          按倍率缩放（0.5 = 2倍速）
        </label>
        <PropertyHint prop-key="fireRateScale" label="说明" label-class="text-xs text-gray-400 shrink-0" side="right" />
        <input
          v-if="mode === 'scale'"
          v-model="scaleVal" type="number" step="0.1" min="0.01"
          class="w-24 px-2 py-1 bg-gray-600 rounded text-sm font-mono text-right outline-none focus:ring-1 focus:ring-orange-500"
        />
      </div>
      <div class="flex gap-2">
        <button @click="doApply" :disabled="disabled" class="px-4 py-1.5 text-sm bg-orange-600 hover:bg-orange-500 rounded-lg disabled:opacity-40">{{ applyLabel }}</button>
        <button @click="emit('reset')" :disabled="disabled" class="px-4 py-1.5 text-sm bg-gray-600 hover:bg-gray-500 rounded-lg disabled:opacity-40">{{ resetLabel }}</button>
      </div>
    </div>
  </SectionCard>
</template>
